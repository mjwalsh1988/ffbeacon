import "@/app/tools/trade-calculator/characterization-dom";
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, tick, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { useDraftSync, type DraftSyncClock, type SyncAttempt } from "./use-draft-sync";

const OK: SyncAttempt = {
  manualRemainingSeconds: 30,
  autoRemainingSeconds: 60,
  failed: false,
  autoDisabled: false,
};
const REFUSED: SyncAttempt = {
  manualRemainingSeconds: 0,
  autoRemainingSeconds: 0,
  failed: true,
  autoDisabled: true,
};
const FAILED: SyncAttempt = { ...REFUSED, autoDisabled: false };

const runSync = vi.fn<(trigger: "auto" | "manual") => Promise<SyncAttempt | null>>();
const onBlocked = vi.fn();
let clock!: DraftSyncClock;
function Probe() {
  clock = useDraftSync({ active: true, autoEnabled: true, autoRefreshSeconds: 60, runSync, onBlocked });
  return null;
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  runSync.mockResolvedValue(OK);
  await mount(createElement(Probe));
  await act(async () => clock.noteAttempt(REFUSED));
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

describe("useDraftSync after a refusal", () => {
  it("stops, and a later success starts it again", async () => {
    expect(clock.autoStopped).toBe(true);
    await tick(600_000);
    expect(runSync).not.toHaveBeenCalled();

    await act(async () => clock.syncNow());
    expect(clock.autoStopped).toBe(false);
    await tick(65_000);
    expect(runSync.mock.calls).toEqual([["manual"], ["auto"]]);
  });

  it("stays stopped through an ordinary failure unless told to resume", async () => {
    await act(async () => clock.noteAttempt(FAILED));
    expect(clock.autoStopped).toBe(true);
    await act(async () => clock.noteAttempt({ ...FAILED, resumeAuto: true }));
    expect(clock.autoStopped).toBe(false);
  });

  it("retries inside the cooldown, one at a time", async () => {
    await act(async () => clock.noteAttempt(OK));
    await act(async () => clock.syncNow());
    expect(onBlocked).toHaveBeenCalledWith({ kind: "cooldown", seconds: 30 });
    expect(runSync).not.toHaveBeenCalled();
    await act(async () => {
      clock.retryNow("manual");
      clock.retryNow("auto");
    });
    expect(runSync.mock.calls).toEqual([["manual"]]);
  });
});
