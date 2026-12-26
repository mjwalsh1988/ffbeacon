/**
 * The "which version do you want to keep" question: it takes focus, says what
 * differs, and each choice is described by what it does.
 */
import "../trade-calculator/characterization-dom";
import { byRole, click, mount, unmount } from "../trade-calculator/characterization-harness";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BoardChangedChoice } from "./board-changed-choice";

vi.mock("next/link", async () => {
  const react = await import("react");
  return {
    default: ({ href, children }: { href: string; children: unknown }) =>
      react.createElement("a", { href }, children as never),
  };
});

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

describe("BoardChangedChoice", () => {
  it("focuses the question, says what differs and describes both choices", async () => {
    const onKeepBoard = vi.fn();
    const onKeepRanker = vi.fn();
    await mount(
      createElement(BoardChangedChoice, {
        change: { boardMark: "m", counts: { added: 2, removed: 1, reordered: true } },
        notice: "new-run",
        finishing: false,
        drewTiers: false,
        boardHref: "/my-beacon/rankings/x",
        busy: false,
        error: null,
        takeFocus: true,
        onKeepBoard,
        onKeepRanker,
      }),
    );
    expect(document.activeElement?.textContent).toBe(
      "Which version of this board do you want to keep?",
    );
    const reason = document.getElementById(document.activeElement!.getAttribute("aria-describedby")!);
    expect(reason?.textContent).toBe(
      "This board was changed by hand after Beacon Ranker last saved it. Since then you added 2 players, removed 1 player and changed the order. Your earlier run on this board has answers that are not saved yet.",
    );
    const ranker = byRole("button", "Use Beacon Ranker's list")!;
    expect(document.getElementById(ranker.getAttribute("aria-describedby")!)?.textContent).toContain(
      "2 players you added will be removed",
    );
    await click(ranker);
    await click(byRole("button", "Keep my edited board")!);
    expect(onKeepRanker).toHaveBeenCalledOnce();
    expect(onKeepBoard).toHaveBeenCalledOnce();
  });
});
