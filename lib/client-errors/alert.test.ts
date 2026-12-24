import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  claims: new Map<string, number>(),
  send: vi.fn(async (alert: unknown) => ({ ok: true as const, id: String(alert && "1") })),
  limit: vi.fn(async (_notice: unknown) => ({ ok: true as const, id: "l" })),
}));

// The real limiter's promise, without its database: `max` per bucket and key.
vi.mock("../rate-limit-claim", () => ({
  claimRateLimitSlot: async (p: { bucket: string; sharedKey: string; max: number }) => {
    const key = `${p.bucket}:${p.sharedKey}`;
    const used = (h.claims.get(key) ?? 0) + 1;
    h.claims.set(key, used);
    return used <= p.max;
  },
}));
vi.mock("../email/client-error-emails", () => ({
  sendClientErrorEmail: h.send,
  sendClientErrorLimitEmail: h.limit,
}));

import {
  CLIENT_ERROR_DAILY_CAP,
  cooldownElapsed,
  maybeEmailClientError,
  sendDailyLimitNotice,
} from "./alert";

type Row = {
  id: string;
  path: string;
  message: string;
  noise: string | null;
  created_at: string;
  emailed_at: string | null;
  ip_hash: string;
};

let rows: Row[] = [];
const START = Date.parse("2026-12-24T12:00:00Z");
const HOUR = 3_600_000;

/** Enough of the query builder for the three statements the throttle runs. */
function fakeAdmin() {
  return {
    from: () => {
      const filters: Array<(r: Row) => boolean> = [];
      let head = false;
      let patch: Partial<Row> | null = null;
      let newestFirst = false;
      const q: Record<string, unknown> = {};
      const col = (r: Row, c: string) => r[c as keyof Row];
      Object.assign(q, {
        select: (_: string, opts?: { head?: boolean }) => ((head = !!opts?.head), q),
        update: (p: Partial<Row>) => ((patch = p), q),
        eq: (c: string, v: string) => (filters.push((r) => col(r, c) === v), q),
        neq: (c: string, v: string) => (filters.push((r) => col(r, c) !== v), q),
        gt: (c: string, v: string) => (filters.push((r) => String(col(r, c)) > v), q),
        gte: (c: string, v: string) =>
          (filters.push((r) => col(r, c) !== null && String(col(r, c)) >= v), q),
        is: (c: string) => (filters.push((r) => col(r, c) === null), q),
        not: (c: string) => (filters.push((r) => col(r, c) !== null), q),
        order: () => ((newestFirst = true), q),
        limit: () => q,
        then: (resolve: (v: unknown) => void) => {
          const found = rows.filter((r) => filters.every((f) => f(r)));
          if (patch) found.forEach((r) => Object.assign(r, patch));
          if (newestFirst) found.sort((a, b) => String(b.emailed_at).localeCompare(String(a.emailed_at)));
          resolve({ data: head ? null : found, count: found.length, error: null });
        },
      });
      return q;
    },
  } as never;
}

function report(nowMs: number, path = "/a", message = "Boom", ipHash = `ip${rows.length}`) {
  const id = String(rows.length + 1);
  const created = new Date(nowMs).toISOString();
  rows.push({ id, path, message, noise: null, created_at: created, emailed_at: null, ip_hash: ipHash });
  return {
    id,
    path,
    message,
    ipHash,
    kind: "error" as const,
    occurredAt: created,
    extensionDetected: false,
    extensionIds: [],
    unexpectedTags: [],
    userAgent: "",
    outsideScript: false,
    rebuilt: null,
    translated: false,
  };
}

/** The limiter's short windows end; the once-a-day notice does not. */
function later(hours: number) {
  for (const key of [...h.claims.keys()]) {
    if (key.startsWith("client-error-email-limit:")) continue;
    if (hours >= 1 || !key.startsWith("client-error-email-attempt:")) h.claims.delete(key);
  }
}

async function arrive(nowMs: number, path?: string, message?: string, ipHash?: string) {
  later(1);
  return maybeEmailClientError(fakeAdmin(), report(nowMs, path, message, ipHash), nowMs);
}

beforeEach(() => {
  rows = [];
  h.claims.clear();
  h.send.mockClear();
  h.limit.mockClear();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("client error email throttle", () => {
  it("waits six hours", () => {
    expect(cooldownElapsed(null, START)).toBe(true);
    expect(cooldownElapsed(new Date(START - 5 * HOUR).toISOString(), START)).toBe(false);
    expect(cooldownElapsed(new Date(START - 6 * HOUR).toISOString(), START)).toBe(true);
  });

  it("emails the first, holds repeats, then counts them", async () => {
    expect(await arrive(START)).toBe(true);
    expect(rows[0].emailed_at).not.toBeNull();
    expect(await arrive(START + HOUR)).toBe(false);
    expect(await arrive(START + 2 * HOUR)).toBe(false);
    expect(await arrive(START + 7 * HOUR)).toBe(true);
    expect(h.send).toHaveBeenCalledTimes(2);
    expect(h.send.mock.calls[1][0]).toMatchObject({ suppressed: 2 });
  });

  it("treats another page as its own error", async () => {
    await arrive(START, "/a");
    expect(await arrive(START + HOUR, "/b")).toBe(true);
  });

  it("stops at the daily cap and says so once", async () => {
    for (let i = 0; i < CLIENT_ERROR_DAILY_CAP + 5; i += 1) await arrive(START + i, `/p${i}`);
    expect(h.send).toHaveBeenCalledTimes(CLIENT_ERROR_DAILY_CAP);
    expect(h.limit).toHaveBeenCalledTimes(1);
    expect(h.limit.mock.calls[0][0]).toMatchObject({ unsent: 1 });
    await sendDailyLimitNotice(fakeAdmin(), START);
    expect(h.limit).toHaveBeenCalledTimes(1);
  });

  it("lets one network cause two emails a day, leaving the rest for others", async () => {
    for (let i = 0; i < 6; i += 1) await arrive(START + i, `/p${i}`, "Boom", "one");
    expect(h.send).toHaveBeenCalledTimes(2);
    expect(await arrive(START + HOUR, "/other", "Boom", "two")).toBe(true);
    expect(await arrive(START + 25 * HOUR, "/next-day", "Boom", "one")).toBe(true);
  });

  it("holds a burst of different errors to the cap", async () => {
    const burst = Array.from({ length: 30 }, (_, i) => report(START, `/p${i}`));
    await Promise.all(burst.map((b) => maybeEmailClientError(fakeAdmin(), b, START)));
    expect(h.send).toHaveBeenCalledTimes(CLIENT_ERROR_DAILY_CAP);
  });

  it("counts every unsent report of the last day", async () => {
    report(START, "/x", "Other");
    report(START, "/y", "Another");
    await arrive(START);
    expect(h.send.mock.calls[0][0]).toMatchObject({ suppressed: 0, unsentLastDay: 2 });
  });

  it("sends one for two arriving together", async () => {
    const a = report(START);
    const b = report(START);
    await Promise.all([
      maybeEmailClientError(fakeAdmin(), a, START),
      maybeEmailClientError(fakeAdmin(), b, START),
    ]);
    expect(h.send).toHaveBeenCalledTimes(1);
  });

  it("waits an hour after a failed send, and starts no six hour cooldown", async () => {
    h.send.mockResolvedValueOnce({ ok: false } as never);
    expect(await arrive(START)).toBe(false);
    expect(rows[0].emailed_at).toBeNull();
    later(0);
    expect(await maybeEmailClientError(fakeAdmin(), report(START + 1), START + 1)).toBe(false);
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(await arrive(START + HOUR)).toBe(true);
  });

  it("uses up no daily slot on a failed send, and does not throw", async () => {
    for (let i = 0; i < CLIENT_ERROR_DAILY_CAP; i += 1) {
      h.send.mockRejectedValueOnce(new Error("down"));
      expect(await arrive(START + i, `/f${i}`)).toBe(false);
    }
    expect(await arrive(START + HOUR, "/after")).toBe(true);
    expect(h.limit).not.toHaveBeenCalled();
  });
});
