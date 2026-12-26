/**
 * Starting over from the run screen: dropping a run that cannot be saved
 * (audit 348), and leaving a finished board whose run is already gone.
 */
import "../trade-calculator/characterization-dom";
import {
  byRole,
  click,
  mount,
  queryRole,
  tick,
  unmount,
} from "../trade-calculator/characterization-harness";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RunPayload } from "@/lib/ranking-boards/run-payload";
import { Runner } from "./runner";
import { discardRunAction, finishAction } from "./actions";

vi.mock("./actions", () => ({
  answerAction: vi.fn(),
  discardRunAction: vi.fn(),
  finishAction: vi.fn(),
  resolveBoardChangeAction: vi.fn(),
  stopAction: vi.fn(),
  undoAction: vi.fn(),
}));
vi.mock("next/link", async () => {
  const react = await import("react");
  return {
    default: ({ href, children }: { href: string; children: unknown }) =>
      react.createElement("a", { href }, children as never),
  };
});
vi.mock("./comparison-card", () => ({ ComparisonCard: () => null }));
vi.mock("./board-so-far", () => ({ BoardSoFar: () => null }));
vi.mock("./streak-prompt", () => ({ StreakPrompt: () => null }));
vi.mock("./finished-summary", () => ({ FinishedSummary: () => null, TierPass: () => null }));
vi.mock("@/components/manager-pulse/progress-bar", () => ({ ProgressBar: () => null }));

const payload = (over: object) =>
  ({
    ref: { kind: "board", boardId: "b" },
    setup: {
      seed: [],
      secondPass: [],
      initialBoard: ["a", "b", "c", "d"],
      startRank: 1,
      depth: 4,
      winsBeforePrompt: 3,
      cap: null,
      initialBreaks: [],
      meta: { seedNote: "", defenderNote: null, tiersAllowed: true },
    },
    answers: [],
    cards: {},
    comparison: null,
    comparisonNote: "",
    settings: { keepGoingStep: 10, checkpointEvery: 25, maxDepth: 100, agreementWindow: 5 },
    communityPublished: false,
    guest: null,
    ...over,
  }) as unknown as RunPayload;

const show = (over: object, onRestart: () => void) =>
  mount(
    createElement(Runner, {
      payload: payload(over),
      onRestart,
      onKeptEditedBoard: () => {},
      communityHref: null,
    }),
  );

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(discardRunAction).mockReset();
});

afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

describe("Runner starting over", () => {
  it("offers to drop a run that could not be saved", async () => {
    vi.mocked(discardRunAction)
      .mockResolvedValueOnce({ ok: false, error: "Could not save.", canDiscard: true })
      .mockResolvedValueOnce({ ok: true });
    const onRestart = vi.fn();
    await show({}, onRestart);
    expect(queryRole("button", "Start a different run without saving")).toBeNull();
    await click(byRole("button", "Start a different run"));
    await tick();
    await click(byRole("button", "Start a different run without saving"));
    await tick();
    expect(discardRunAction).toHaveBeenLastCalledWith(expect.anything(), true);
    expect(onRestart).toHaveBeenCalled();
  });

  it("leaves a finished, saved board without asking the server for its run", async () => {
    vi.mocked(finishAction).mockResolvedValue({ ok: true, boardId: "b" });
    const onRestart = vi.fn();
    await show(
      { answers: [{ a: "keep" }, { a: "keep" }, { a: "keep" }, { a: "tiers_done" }] },
      onRestart,
    );
    await tick();
    await click(byRole("button", "Start a different run"));
    expect(onRestart).toHaveBeenCalled();
    expect(discardRunAction).not.toHaveBeenCalled();
  });
});
