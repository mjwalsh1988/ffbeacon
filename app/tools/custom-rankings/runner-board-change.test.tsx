/**
 * The runner while the board question is open: no cards and no number keys, and
 * focus lands on the question that replaces it once answered.
 */
import "../trade-calculator/characterization-dom";
import {
  active,
  byRole,
  click,
  mount,
  queryRole,
  tick,
  unmount,
} from "../trade-calculator/characterization-harness";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeWindow } from "../trade-calculator/characterization-dom";
import type { RunPayload } from "@/lib/ranking-boards/run-payload";
import { Runner } from "./runner";
import { resolveBoardChangeAction } from "./actions";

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
    ComparisonCard: ({ digit }: { digit: number }) =>
      react.createElement("button", { type: "button" }, `Card ${digit}`),
  };
});
vi.mock("./board-so-far", () => ({ BoardSoFar: () => null }));
vi.mock("./streak-prompt", () => ({ StreakPrompt: () => null }));
vi.mock("@/components/manager-pulse/progress-bar", () => ({ ProgressBar: () => null }));

const payload = {
  ref: { kind: "board", boardId: "b" },
  setup: {
    seed: ["a", "b", "c"],
    secondPass: [],
    initialBoard: [],
    startRank: 1,
    depth: 3,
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
  boardChange: { boardMark: "m", counts: null },
} as unknown as RunPayload;

const keydown = () =>
  vi.mocked(fakeWindow.addEventListener).mock.calls.filter((c) => (c as unknown[])[0] === "keydown");

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(fakeWindow, "addEventListener");
});

afterEach(async () => {
  await unmount();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("Runner with a board edited by hand", () => {
  it("lists everything that choosing the Ranker's list would write", async () => {
    const overBoard = {
      ...payload,
      setup: { ...payload.setup, seed: [], initialBoard: ["a", "b", "c", "d"], depth: 4 },
    };
    await mount(
      createElement(Runner, {
        payload: overBoard,
        onRestart: () => {},
        onKeptEditedBoard: () => {},
        communityHref: null,
      }),
    );
    expect(document.body.textContent).toContain("Beacon Ranker's list, 4 players");
  });

  it("asks first, then returns to the question with focus on its heading", async () => {
    vi.mocked(resolveBoardChangeAction).mockResolvedValue({ ok: true });
    await mount(
      createElement(Runner, {
        payload,
        onRestart: () => {},
        onKeptEditedBoard: () => {},
        communityHref: null,
      }),
    );
    expect(queryRole("button", "Card 1")).toBeNull();
    expect(keydown()).toHaveLength(0);

    await click(byRole("button", "Use Beacon Ranker's list"));
    await tick();

    expect(resolveBoardChangeAction).toHaveBeenCalledWith(payload.ref, "ranker", "m");
    expect(byRole("button", "Card 1")).toBeTruthy();
    expect(keydown().length).toBeGreaterThan(0);
    expect(active().textContent).toBe("Who would you rather have?");
  });
});

describe("Runner question text", () => {
  it.each([
    ["Jr.", "Al Jr.", "above Al Jr."],
    ["a plain name", "Al Smith", "above Al Smith."],
  ])("ends with one period for %s", async (_label, name, expected) => {
    const card = (id: string) => ({ id, name });
    const named = {
      ...payload,
      cards: { a: card("a"), b: card("b"), c: card("c") },
      boardChange: null,
    } as unknown as RunPayload;
    await mount(
      createElement(Runner, {
        payload: named,
        onRestart: () => {},
        onKeptEditedBoard: () => {},
        communityHref: null,
      }),
    );
    expect(document.body.textContent).toContain(`to move him ${expected}`);
    // "Put him at..." elsewhere on screen has its own dots, so look at the name.
    expect(document.body.textContent).not.toContain(`above ${name}..`);
  });
});
