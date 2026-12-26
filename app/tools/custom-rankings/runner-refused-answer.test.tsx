/**
 * A refused answer puts the page back to what is saved, and the answers queued
 * behind it are not sent to be refused for a reason that is not the real one.
 */
import "../trade-calculator/characterization-dom";
import {
  byRole,
  click,
  mount,
  pageText,
  tick,
  unmount,
} from "../trade-calculator/characterization-harness";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RunPayload } from "@/lib/ranking-boards/run-payload";
import { Runner } from "./runner";
import { answerAction, finishAction, undoAction } from "./actions";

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
vi.mock("./comparison-card", async () => {
  const react = await import("react");
  return {
    ComparisonCard: ({ digit, onChoose }: { digit: number; onChoose: () => void }) =>
      react.createElement("button", { type: "button", onClick: onChoose }, `Choose ${digit}`),
  };
});
vi.mock("./board-so-far", () => ({ BoardSoFar: () => null }));
// The real dialog shell needs a browser; its contents are what matter here.
vi.mock("@/components/slide-up-dialog", () => ({
  SlideUpDialog: ({ open, children }: { open: boolean; children: unknown }) =>
    open ? children : null,
}));
vi.mock("@/components/player-headshot", () => ({ PlayerHeadshot: () => null }));
vi.mock("@/components/position-chip", () => ({ PositionChip: () => null }));
vi.mock("./place-at-rank", () => ({ PlaceAtRank: () => null }));
vi.mock("./finished-summary", async () => {
  const react = await import("react");
  return {
    FinishedSummary: ({ onDone }: { onDone: () => void }) =>
      react.createElement("button", { type: "button", onClick: onDone }, "Done"),
    TierPass: () => null,
  };
});
vi.mock("@/components/manager-pulse/progress-bar", () => ({ ProgressBar: () => null }));

const payload = {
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
} as unknown as RunPayload;

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(answerAction).mockReset();
  vi.mocked(undoAction).mockReset();
  vi.mocked(finishAction).mockReset();
  // The harness window has no timers; the chosen card is lit with one.
  Object.assign(window, { setTimeout: globalThis.setTimeout });
});

afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

describe("Runner with a refused answer", () => {
  it.each([
    ["is refused with no log", () => Promise.resolve({ ok: false as const, error: "Could not load your run. Try again." }), "Could not load your run. Try again."],
    ["never arrives", () => Promise.reject(new Error("offline")), "Could not reach the server. Your last answer may not be saved."],
  ])("drops what was queued and asks again when an answer %s", async (_name, reply, shown) => {
    let settle!: () => void;
    vi.mocked(answerAction)
      .mockImplementationOnce(() => new Promise<void>((r) => (settle = r)).then(reply))
      .mockResolvedValue({ ok: true, count: 1 });
    await mount(
      createElement(Runner, { payload, onRestart: () => {}, onKeptEditedBoard: () => {}, communityHref: null }),
    );
    await click(byRole("button", "Choose 1"));
    await click(byRole("button", "Choose 1"));
    settle();
    await tick();
    expect(answerAction).toHaveBeenCalledTimes(1);
    expect(pageText()).toContain(shown);
    expect(pageText()).not.toContain("already been answered");

    // The same question is open again, sent at the saved count.
    await click(byRole("button", "Choose 1"));
    await tick();
    expect(vi.mocked(answerAction).mock.calls[1][0].expected).toBe(0);
  });
});

const open = (overrides: Partial<RunPayload> = {}, setup: Partial<RunPayload["setup"]> = {}) =>
  mount(
    createElement(Runner, {
      payload: { ...payload, ...overrides, setup: { ...payload.setup, ...setup } },
      onRestart: () => {},
      onKeptEditedBoard: () => {},
      communityHref: null,
    }),
  );
const UNDO_FAILED = "Could not undo. Try again.";

describe("Runner errors after a refused answer", () => {
  it("clears the old message on each undo, so a repeat failure is spoken", async () => {
    vi.mocked(undoAction)
      .mockResolvedValueOnce({ ok: false, error: UNDO_FAILED })
      .mockImplementationOnce(() => new Promise(() => {}));
    await open({ answers: [{ a: "keep" }] });
    await click(byRole("button", "Undo"));
    await tick();
    expect(pageText()).toContain(UNDO_FAILED);
    await click(byRole("button", "Undo"));
    expect(pageText()).not.toContain(UNDO_FAILED);
  });

  it("speaks a second failed undo, and drops the message when one works", async () => {
    vi.mocked(undoAction)
      .mockResolvedValueOnce({ ok: false, error: UNDO_FAILED })
      .mockResolvedValueOnce({ ok: false, error: UNDO_FAILED })
      .mockResolvedValue({ ok: true, count: 0 });
    await open({ answers: [{ a: "keep" }] });
    for (let i = 0; i < 2; i += 1) {
      await click(byRole("button", "Undo"));
      await tick();
      expect(pageText()).toContain(UNDO_FAILED);
    }
    await click(byRole("button", "Undo"));
    await tick();
    expect(pageText()).not.toContain(UNDO_FAILED);
  });

  it("does not try to save the board behind a refused last answer", async () => {
    vi.mocked(answerAction).mockResolvedValue({
      ok: false,
      error: "Could not save that answer. Try again.",
    });
    await open({ answers: [{ a: "keep" }, { a: "keep" }, { a: "keep" }] });
    await click(byRole("button", "Done"));
    await tick();
    await tick();
    expect(finishAction).not.toHaveBeenCalled();
    expect(pageText()).toContain("Could not save that answer. Try again.");
    expect(pageText()).not.toContain("Try saving again");
  });

  it("shows why inside the three-win prompt when it opens again", async () => {
    vi.mocked(answerAction)
      .mockResolvedValueOnce({ ok: true, count: 1 })
      .mockResolvedValueOnce({ ok: false, error: "Could not save that answer. Try again." });
    await open({ answers: [{ a: "keep" }] }, { winsBeforePrompt: 1 });
    await click(byRole("button", "Choose 2"));
    await tick();
    await click(byRole("button", "Keep comparing one at a time"));
    await tick();
    const heading = [...document.body.querySelectorAll("h2")].find((h) =>
      h.textContent?.includes("won 1 in a row"),
    );
    expect((heading?.parentNode as Element | undefined)?.querySelector('[role="alert"]')?.textContent).toBe(
      "Could not save that answer. Try again.",
    );
  });
});
