import { describe, it, expect, vi, beforeEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

vi.mock("@/lib/discord", () => ({ postWebhookMessage: vi.fn() }));
vi.mock("./render", () => ({
  renderWriteup: vi.fn(() => ({ message: { content: "hi" }, pollMessage: null, dropped: [] })),
  renderPlainText: vi.fn(() => "hi"),
}));

import { postWebhookMessage } from "@/lib/discord";
import { claimAndSend, readRetryAllowed, releaseStaleClaims, STALE_CLAIM_MS } from "./post";
import { SignalCheckError } from "@/lib/signal-check/errors";
import { renderWriteup } from "./render";
import { mayHaveArrived, UNCONFIRMED_SEND } from "./delivery";

type Op = { op: string; payload?: unknown; filters: Array<[string, unknown[]]> };

/** A chain-recording fake for league_relay_posts and discord_webhooks. */
function fakeAdmin(respond: (op: Op) => { data: unknown; error: { message: string; code?: string } | null }) {
  const ops: Op[] = [];
  const make = (op: Op) => {
    const target: Record<string, unknown> = {};
    const proxy: unknown = new Proxy(target, {
      get(_t, prop: string) {
        if (prop === "then") {
          return (ok: (v: unknown) => unknown, err: (e: unknown) => unknown) =>
            Promise.resolve(respond(op)).then(ok, err);
        }
        if (prop === "maybeSingle" || prop === "single") return () => Promise.resolve(respond(op));
        return (...args: unknown[]) => {
          op.filters.push([prop, args]);
          return proxy;
        };
      },
    });
    return proxy;
  };
  const admin = {
    from(table: string) {
      const start = (op: string, payload?: unknown) => {
        const rec: Op = { op: `${table}.${op}`, payload, filters: [] };
        ops.push(rec);
        return make(rec);
      };
      return {
        insert: (p: unknown) => start("insert", p),
        update: (p: unknown) => start("update", p),
        delete: () => start("delete"),
        select: () => start("select"),
      };
    },
  };
  return { admin: admin as unknown as SupabaseClient<Database>, ops };
}

const CHANNEL = { webhook_id: "wh", mention_role_ids: [], poll: false, poll_hours: 24 } as never;
const params = {
  leagueId: "league",
  messageType: "trade" as const,
  dedupeKey: "trade:league:1",
  season: 2026,
  week: 3,
  channel: CHANNEL,
  build: async () => ({ title: "A trade" }) as never,
};

beforeEach(() => {
  vi.mocked(postWebhookMessage).mockReset();
  vi.mocked(postWebhookMessage).mockResolvedValue({ ok: true, id: "msg", channelId: "ch" } as never);
});

function baseRespond(leaseRows: number) {
  return (op: Op) => {
    if (op.op === "league_relay_posts.insert") return { data: { id: "row-1" }, error: null };
    if (op.op === "discord_webhooks.select") {
      return { data: { url: "https://discord.com/api/webhooks/1/x", is_active: true }, error: null };
    }
    if (op.op === "league_relay_posts.update" && (op.payload as { send_started_at?: string }).send_started_at) {
      return { data: Array.from({ length: leaseRows }, () => ({ id: "row-1" })), error: null };
    }
    return { data: null, error: null };
  };
}

describe("claimAndSend send lease", () => {
  it("stamps the lease with the payload and sends once it holds it", async () => {
    const { admin, ops } = fakeAdmin(baseRespond(1));
    const out = await claimAndSend(admin, params);
    expect(out.status).toBe("posted");
    const lease = ops.find(
      (o) => o.op === "league_relay_posts.update" && (o.payload as { send_started_at?: string }).send_started_at,
    );
    expect(lease).toBeDefined();
    expect(lease!.filters.some(([k, a]) => k === "is" && a[0] === "send_started_at")).toBe(true);
    expect(postWebhookMessage).toHaveBeenCalledTimes(1);
  });

  it("does not send when the claim was released or taken over while building", async () => {
    const { admin } = fakeAdmin(baseRespond(0));
    const out = await claimAndSend(admin, params);
    expect(out.status).toBe("duplicate");
    expect(postWebhookMessage).not.toHaveBeenCalled();
  });

  it("falls back to the old payload write before migration 0327 exists", async () => {
    const { admin } = fakeAdmin((op) => {
      if (op.op === "league_relay_posts.update" && (op.payload as { send_started_at?: string }).send_started_at) {
        return { data: null, error: { message: "column does not exist", code: "42703" } };
      }
      return baseRespond(1)(op);
    });
    const out = await claimAndSend(admin, params);
    expect(out.status).toBe("posted");
    expect(postWebhookMessage).toHaveBeenCalledTimes(1);
  });
});

describe("claimAndSend poll order", () => {
  const poll = { content: "", poll: { question: "Who won?", answers: ["A", "B"], durationHours: 24 } };

  it("sends the writeup first and the poll after it", async () => {
    vi.mocked(renderWriteup).mockReturnValueOnce({
      message: { content: "story" },
      pollMessage: poll,
      dropped: [],
    } as never);
    const { admin } = fakeAdmin(baseRespond(1));
    const out = await claimAndSend(admin, params);
    expect(out.status).toBe("posted");
    const calls = vi.mocked(postWebhookMessage).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0][1]).toEqual({ content: "story" });
    expect(calls[0][1].poll).toBeUndefined();
    expect(calls[1][1]).toBe(poll);
  });

  it("keeps the post as posted, with a note, when only the poll fails", async () => {
    vi.mocked(renderWriteup).mockReturnValueOnce({
      message: { content: "story" },
      pollMessage: poll,
      dropped: [],
    } as never);
    vi.mocked(postWebhookMessage)
      .mockResolvedValueOnce({ ok: true, id: "msg", channelId: "ch" } as never)
      .mockResolvedValueOnce({ ok: false, status: 400, retryAfterMs: null, error: "Discord post 400" });
    const { admin, ops } = fakeAdmin(baseRespond(1));
    const out = await claimAndSend(admin, params);
    expect(out.status).toBe("posted");
    const record = ops.find(
      (o) => o.op === "league_relay_posts.update" && (o.payload as { status?: string }).status === "posted",
    )!;
    expect((record.payload as { error?: string }).error).toContain("poll did not");
  });
});

describe("claimAndSend after a failed read", () => {
  /** A ledger that holds the dedupe key until the row is deleted. */
  function ledger() {
    let row: { status: string } | null = null;
    const fake = fakeAdmin((op) => {
      if (op.op === "league_relay_posts.insert") {
        if (row) return { data: null, error: { message: "dup", code: "23505" } };
        row = { status: "claimed" };
        return { data: { id: "row-1" }, error: null };
      }
      if (op.op === "league_relay_posts.delete") row = null;
      const status = (op.payload as { status?: string } | undefined)?.status;
      if (op.op === "league_relay_posts.update" && status && row) row.status = status;
      return baseRespond(1)(op);
    });
    return { ...fake, row: () => row };
  }
  const failing = async () => {
    throw new Error("players read: timeout");
  };

  it("gives the claim back, then posts once on the next run and never twice", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { admin, row } = ledger();
    const first = await claimAndSend(admin, { ...params, retryReadFailure: true, build: failing });
    expect(first.status).toBe("retry");
    expect(row()).toBeNull();
    expect((await claimAndSend(admin, { ...params, retryReadFailure: true })).status).toBe("posted");
    expect((await claimAndSend(admin, { ...params, retryReadFailure: true })).status).toBe("duplicate");
    expect(postWebhookMessage).toHaveBeenCalledTimes(1);
  });

  it("marks it error once past the cap", async () => {
    const { admin, row } = ledger();
    const out = await claimAndSend(admin, { ...params, retryReadFailure: false, build: failing });
    expect(out.status).toBe("error");
    expect(row()).toEqual({ status: "error" });
  });

  it("does not retry a Signal Check guardrail or a Discord rejection", async () => {
    const a = ledger();
    const guard = await claimAndSend(a.admin, {
      ...params,
      retryReadFailure: true,
      build: async () => {
        throw new SignalCheckError("empty_trade", "Empty.");
      },
    });
    expect(guard.status).toBe("error");
    vi.mocked(postWebhookMessage).mockResolvedValueOnce({ ok: false, error: "Discord post 400" } as never);
    const b = ledger();
    const rejected = await claimAndSend(b.admin, { ...params, retryReadFailure: true });
    expect(rejected.status).toBe("error");
    expect(b.row()).toEqual({ status: "error" });
  });

  it("caps retries by the trade age, inside the relay window", () => {
    const now = new Date("2026-09-29T12:00:00Z");
    const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();
    expect(readRetryAllowed(ago(22), 24, now)).toBe(true);
    expect(readRetryAllowed(ago(23.5), 24, now)).toBe(false);
    expect(readRetryAllowed(ago(30), 168, now)).toBe(false);
    expect(readRetryAllowed(ago(4), 4, now)).toBe(false);
    expect(readRetryAllowed(null, 24, now)).toBe(false);
  });
});

describe("releaseStaleClaims", () => {
  it("releases never-started claims and closes started ones without a retry", async () => {
    const { admin, ops } = fakeAdmin((op) => {
      if (op.op === "league_relay_posts.delete") return { data: [{ id: "a" }, { id: "b" }], error: null };
      if (op.op === "league_relay_posts.update") return { data: [{ id: "c" }], error: null };
      return { data: null, error: null };
    });
    const now = new Date("2026-09-29T12:00:00Z");
    const out = await releaseStaleClaims(admin, now);
    expect(out).toEqual({ released: 2, closed: 1 });

    const del = ops.find((o) => o.op === "league_relay_posts.delete")!;
    expect(del.filters).toContainEqual(["is", ["send_started_at", null]]);
    expect(del.filters).toContainEqual(["is", ["payload", null]]);
    expect(del.filters).toContainEqual(["lt", ["created_at", new Date(now.getTime() - STALE_CLAIM_MS).toISOString()]]);

    const close = ops.find((o) => o.op === "league_relay_posts.update")!;
    expect((close.payload as { status: string }).status).toBe("error");
  });

  it("never throws", async () => {
    const { admin } = fakeAdmin(() => {
      throw new Error("down");
    });
    await expect(releaseStaleClaims(admin)).resolves.toEqual({ released: 0, closed: 0 });
  });
});

describe("claimAndSend when Discord says to slow down", () => {
  const tooMany = (retryAfterMs: number) =>
    ({ ok: false, status: 429, retryAfterMs, error: "Discord post 429" }) as const;
  const updates = (ops: Op[], status: string) =>
    ops.filter(
      (o) => o.op === "league_relay_posts.update" && (o.payload as { status?: string }).status === status,
    );

  it("waits a short time once and posts", async () => {
    vi.mocked(postWebhookMessage)
      .mockResolvedValueOnce(tooMany(5))
      .mockResolvedValueOnce({ ok: true, id: "msg", channelId: "ch" } as never);
    const { admin } = fakeAdmin(baseRespond(1));
    expect((await claimAndSend(admin, params)).status).toBe("posted");
    expect(postWebhookMessage).toHaveBeenCalledTimes(2);
  });

  it("gives the claim back on a long wait, payload and lease included", async () => {
    vi.mocked(postWebhookMessage).mockResolvedValueOnce(tooMany(60_000));
    const { admin, ops } = fakeAdmin(baseRespond(1));
    const out = await claimAndSend(admin, { ...params, retryReadFailure: true });
    expect(out.status).toBe("retry");
    const del = ops.find((o) => o.op === "league_relay_posts.delete")!;
    expect(del.filters).toContainEqual(["eq", ["status", "claimed"]]);
    expect(del.filters.some(([k]) => k === "is")).toBe(false);
    expect(updates(ops, "error")).toHaveLength(0);
  });

  it("closes it as error when no later run could send it", async () => {
    vi.mocked(postWebhookMessage).mockResolvedValueOnce(tooMany(60_000));
    const { admin, ops } = fakeAdmin(baseRespond(1));
    expect((await claimAndSend(admin, params)).status).toBe("error");
    expect(ops.some((o) => o.op === "league_relay_posts.delete")).toBe(false);
  });

  it("never gives the claim back for the poll, since the writeup is already posted", async () => {
    vi.mocked(renderWriteup).mockReturnValueOnce({
      message: { content: "story" },
      pollMessage: { content: "" },
      dropped: [],
    } as never);
    vi.mocked(postWebhookMessage)
      .mockResolvedValueOnce({ ok: true, id: "msg", channelId: "ch" } as never)
      .mockResolvedValueOnce(tooMany(60_000));
    const { admin, ops } = fakeAdmin(baseRespond(1));
    const out = await claimAndSend(admin, { ...params, retryReadFailure: true });
    expect(out.status).toBe("posted");
    expect(ops.some((o) => o.op === "league_relay_posts.delete")).toBe(false);
  });

  it("says a send with no answer may have arrived, and does not retry it", async () => {
    vi.mocked(postWebhookMessage).mockResolvedValueOnce({
      ok: false,
      status: 0,
      retryAfterMs: null,
      error: "timeout",
    });
    const { admin, ops } = fakeAdmin(baseRespond(1));
    const out = await claimAndSend(admin, { ...params, retryReadFailure: true });
    expect(out.status).toBe("error");
    const error = (updates(ops, "error")[0].payload as { error: string }).error;
    expect(mayHaveArrived(error)).toBe(true);
    expect(mayHaveArrived("Discord post 400")).toBe(false);
    expect(mayHaveArrived(UNCONFIRMED_SEND)).toBe(true);
  });
});
