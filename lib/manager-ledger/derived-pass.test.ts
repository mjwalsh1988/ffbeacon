import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ pulse: vi.fn(), record: vi.fn() }));
vi.mock("@/lib/league-pulse", async (load) => ({
  captureIsOwed: (await load<typeof import("@/lib/league-pulse")>()).captureIsOwed,
  pulseLeagueDerived: m.pulse,
  readCaptureState: m.record,
}));

import { CAPTURE_WAIT_MS, newestMovesAreStored, startLedgerDerivedPass } from "./derived-pass";

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
/** A league synced a minute ago whose capture landed after it. */
const record = (over: Record<string, unknown> = {}) => ({
  last_pulsed_at: ago(60_000),
  capture_attempted_at: ago(50_000),
  capture_completed_at: ago(40_000),
  frozen_at: null,
  capture_error: null,
  ...over,
});
const flush = () => vi.advanceTimersByTimeAsync(0);

const WARM = { capture_error: null, frozen_at: null };

/** A fresh view, or a warm one when given the league row the page read. */
function begin(warm?: { capture_error: string | null; frozen_at: string | null }) {
  let finish!: () => void;
  let fail!: (err: Error) => void;
  m.pulse.mockReturnValue(
    new Promise<void>((resolve, reject) => {
      finish = resolve;
      fail = reject;
    }),
  );
  const pass = startLedgerDerivedPass({} as never, "league-1", {
    resynced: !warm,
    capture: warm ?? WARM,
  });
  const state: { stored: boolean | null } = { stored: null };
  void pass.movesStored.then((stored) => {
    state.stored = stored;
  });
  return { pass, state, finish, fail, options: m.pulse.mock.calls[0][2] };
}

beforeEach(() => {
  vi.useFakeTimers();
  m.pulse.mockReset();
  m.record.mockReset();
  m.record.mockResolvedValue(record());
});
afterEach(() => {
  vi.useRealTimers();
});

describe("startLedgerDerivedPass", () => {
  it("leaves the ledger to the page", () => {
    expect(begin().options).toMatchObject({ resynced: true, includeManagerLedger: false });
  });

  it.each([
    ["ok", true],
    ["failed", false],
  ])("answers a capture that is %s before the pass ends", async (moves, stored) => {
    const { state, options } = begin();
    await flush();
    expect(state.stored).toBeNull();
    options.onCaptured(moves);
    await flush();
    expect(state.stored).toBe(stored);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ["landed", {}, true],
    ["failed", { capture_error: "incomplete: transactions" }, false],
  ])("reads the record when nothing was pulled and the last capture %s", async (_label, over, stored) => {
    m.record.mockResolvedValue(record(over));
    const { state, options } = begin();
    options.onCaptured("not_pulled");
    await flush();
    expect(state.stored).toBe(stored);
  });

  it("reads the record when a joined pass ends without the callback", async () => {
    m.record.mockResolvedValue(record({ capture_error: "incomplete: draftSelections" }));
    const { state, finish } = begin();
    finish();
    await flush();
    expect(state.stored).toBe(false);
  });

  it("does not grade when the pass fails first", async () => {
    const { pass, state, fail } = begin();
    pass.done.catch(() => undefined);
    fail(new Error("boom"));
    await flush();
    expect(state.stored).toBe(false);
  });

  it("stops waiting for a slow capture, and a late answer does not change that", async () => {
    m.record.mockResolvedValue(record({ capture_completed_at: null }));
    const { state, options } = begin();
    await vi.advanceTimersByTimeAsync(CAPTURE_WAIT_MS - 1);
    expect(state.stored).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(state.stored).toBe(false);
    options.onCaptured("ok");
    await flush();
    expect(state.stored).toBe(false);
  });

  it.each([
    ["landed after the sync", {}, true],
    ["is still running over an older one", { capture_completed_at: ago(3_600_000) }, false],
  ])("out of time on a joined pass whose capture %s, goes by the record", async (_label, over, stored) => {
    m.record.mockResolvedValue(record(over));
    const { state } = begin();
    await vi.advanceTimersByTimeAsync(CAPTURE_WAIT_MS);
    expect(state.stored).toBe(stored);
  });

  // The pass never settles in any of these.
  it.each([
    ["landed", WARM, true],
    ["failed on the transactions", { ...WARM, capture_error: "incomplete: transactions, brackets" }, false],
    ["failed on the draft picks", { ...WARM, capture_error: "incomplete: draftSelections" }, false],
    ["missed only scores and a bracket", { ...WARM, capture_error: "incomplete: brackets, matchups" }, true],
    ["failed before the league froze", { capture_error: "incomplete: transactions", frozen_at: ago(0) }, true],
  ])("answers a warm view at once with no read when the last capture %s", async (_label, row, stored) => {
    const { state, options } = begin(row);
    await flush();
    expect(state.stored).toBe(stored);
    expect(m.record).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    expect(options).toMatchObject({ resynced: false, includeManagerLedger: false });
    expect(options.onCaptured).toBeUndefined();
  });
});

describe("newestMovesAreStored", () => {
  it.each([
    ["the capture landed", {}, true],
    ["the transactions failed", { capture_error: "incomplete: transactions, brackets" }, false],
    ["the draft picks failed", { capture_error: "incomplete: draftSelections" }, false],
    ["only the scores, schedule or bracket are missing", { capture_error: "incomplete: brackets, matchups" }, true],
    ["the capture was never tried", { capture_attempted_at: null, capture_completed_at: null }, false],
    ["the league is frozen", { frozen_at: ago(0), capture_error: "incomplete: transactions" }, true],
  ])("when %s", async (_label, over, stored) => {
    m.record.mockResolvedValue(record(over));
    expect(await newestMovesAreStored({} as never, "league-1")).toBe(stored);
  });

  it("does not stop the grading when the record cannot be read", async () => {
    m.record.mockResolvedValue(null);
    expect(await newestMovesAreStored({} as never, "league-1")).toBe(true);
  });
});
