import { beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.hoisted(() => vi.fn());
vi.mock("./email/cron-health-emails", () => ({ sendCronHealthEmail: send }));

import { WATCH_BUDGET_MS, watchHealthCheck } from "./cron-health-watch";

const NOW = Date.parse("2026-12-26T10:45:00Z");

type Answer = { data: unknown[] | null; error: { message: string } | null };
const ok = (data: unknown[]): Answer => ({ data, error: null });

/**
 * The three ledger lookups: cron-health's last runs, its last finished run, and
 * the caller's marked rows since then.
 */
function client(recent: Answer, finished: Answer = ok([]), marked: Answer = ok([])) {
  const since: string[] = [];
  const from = () => {
    let job = "";
    let neq = false;
    let not = false;
    const chain = {
      select: () => chain,
      eq: (_column: string, value: string) => {
        job = value;
        return chain;
      },
      neq: () => {
        neq = true;
        return chain;
      },
      gt: (_column: string, value: string) => {
        since.push(value);
        return chain;
      },
      not: () => {
        not = true;
        return chain;
      },
      order: () => chain,
      limit: () => Promise.resolve(not && job === "community-rankings" ? marked : neq ? finished : recent),
    };
    return chain;
  };
  return { db: { from } as unknown as Parameters<typeof watchHealthCheck>[0], since };
}

const row = (at: string, status = "success") => ({ started_at: at, status, error: null });
const STALE = row("2026-12-25T16:00:00Z", "running");
const NOTHING = { alertedAt: null, error: null };

beforeEach(() => {
  send.mockReset();
  send.mockResolvedValue({ ok: true, id: "e1" });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("watchHealthCheck", () => {
  it("says nothing when yesterday's health check finished", async () => {
    const { db } = client(ok([row("2026-12-25T16:00:00Z")]));
    expect(await watchHealthCheck(db, NOW)).toEqual(NOTHING);
    expect(send).not.toHaveBeenCalled();
  });

  it("emails when yesterday's health check never started", async () => {
    const { db } = client(ok([row("2026-12-24T16:00:00Z")]));
    expect(await watchHealthCheck(db, NOW)).toEqual({
      alertedAt: new Date(NOW).toISOString(),
      error: null,
    });
    expect(send).toHaveBeenCalledWith({
      missed: [expect.objectContaining({ name: "cron-health" })],
      stalled: [],
    });
  });

  it("emails when yesterday's run is still marked running", async () => {
    const { db } = client(ok([STALE]));
    await watchHealthCheck(db, NOW);
    expect(send).toHaveBeenCalledWith({
      missed: [],
      stalled: [{ name: "cron-health", startedAt: STALE.started_at, count: 1 }],
    });
  });

  it("leaves a run that has only just started alone", async () => {
    const { db } = client(ok([row("2026-12-26T10:40:00Z", "running")]));
    expect(await watchHealthCheck(db, NOW)).toEqual(NOTHING);
    expect(send).not.toHaveBeenCalled();
  });

  it("stays quiet when an alert already went out since the last finished run", async () => {
    const { db, since } = client(
      ok([STALE]),
      ok([{ started_at: "2026-12-20T16:00:00Z" }]),
      ok([{ id: "earlier" }]),
    );
    expect(await watchHealthCheck(db, NOW)).toEqual(NOTHING);
    expect(since).toEqual(["2026-12-20T16:00:00Z"]);
    expect(send).not.toHaveBeenCalled();
  });

  it("sends when the lookup for an earlier alert fails", async () => {
    const down = { data: null, error: { message: "down" } };
    const { db } = client(ok([STALE]), ok([]), down);
    await watchHealthCheck(db, NOW);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("reports a ledger it could not read", async () => {
    const { db } = client({ data: null, error: { message: "down" } });
    expect(await watchHealthCheck(db, NOW)).toEqual({ alertedAt: null, error: "down" });
    expect(send).not.toHaveBeenCalled();
  });

  it("reports a refused send", async () => {
    send.mockResolvedValue({ ok: false, skipped: false, error: "Resend error 500" });
    const { db } = client(ok([STALE]));
    expect(await watchHealthCheck(db, NOW)).toEqual({
      alertedAt: null,
      error: "the email was not sent",
    });
  });

  it("gives up on a request that never answers", async () => {
    vi.useFakeTimers();
    send.mockReturnValue(new Promise(() => {}));
    const { db } = client(ok([STALE]));
    const watching = watchHealthCheck(db, NOW);
    await vi.advanceTimersByTimeAsync(WATCH_BUDGET_MS);
    expect(await watching).toEqual({ alertedAt: null, error: "no answer in 15 seconds" });
    vi.useRealTimers();
  });
});
