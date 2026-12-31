// First: installs the in-memory DOM that react-dom reads when it loads.
import "@/app/tools/trade-calculator/characterization-dom";
import { byRole, click, liveTexts, mount, pageText, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WyrErrorCode, WyrReview, WyrRound } from "@/lib/would-you-rather/types";

const h = vi.hoisted(() => ({ vote: vi.fn(), next: vi.fn() }));
vi.mock("@/lib/would-you-rather/client", () => ({ submitVote: h.vote, fetchNextRound: h.next }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }));
vi.mock("./trade-board", async () => {
  const { createElement: el } = await import("react");
  return {
    SIDE_LABEL: { a: "Team A", b: "Team B" },
    TradeBoard: ({ onVote }: { onVote: (side: "a") => void }) =>
      el("button", { type: "button", onClick: () => onVote("a") }, "Vote A"),
  };
});
vi.mock("./vote-results", () => ({ VoteResults: () => "crowd split" }));
vi.mock("./verdict-panel", () => ({ VerdictPanel: () => null }));
vi.mock("./deep-read", () => ({ DeepRead: () => null }));
vi.mock("next/link", async () => {
  const { createElement: el } = await import("react");
  return { default: ({ href, children }: { href: string; children: unknown }) => el("a", { href }, children as string) };
});
vi.mock("./sign-in-gate", () => ({ SignInGate: () => null }));

import { WouldYouRatherClient } from "./would-you-rather-client";

const round = { tradeId: "t1", kind: "trade", sides: [] } as unknown as WyrRound;
const review = {
  yourSide: "a",
  alreadyVoted: false,
  tally: { total: 1, pctA: 100, pctB: 0 },
  verdict: null,
} as unknown as WyrReview;

const start = (initialError: WyrErrorCode | null = null) =>
  mount(
    createElement(WouldYouRatherClient, {
      initialRound: initialError ? null : round,
      initialError,
      initialGuestVotesRemaining: null,
      guestVotesUsed: 0,
      isAuthenticated: true,
    }),
  );

describe("Would You Rather failures", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    h.vote.mockReset().mockResolvedValue({ ok: true, review, guestVotesRemaining: null });
    h.next.mockReset().mockResolvedValue({ ok: false, error: "server_error" });
  });
  afterEach(async () => {
    await unmount();
    vi.useRealTimers();
  });

  it("keeps the result on screen when the next trade does not load", async () => {
    await start();
    await click(byRole("button", "Vote A"));
    await click(byRole("button", "Next trade"));
    expect(pageText()).toContain("crowd split");
    expect(pageText()).toContain("The next trade did not load. Try again.");
  });

  it("does not claim a vote with no reply was not recorded", async () => {
    h.vote.mockResolvedValue({ ok: false, error: "server_error" });
    await start();
    await click(byRole("button", "Vote A"));
    expect(pageText()).toContain("We could not confirm your vote. Press the same side again to check.");
    expect(pageText()).not.toContain("nothing was recorded");
  });

  it("says nothing about a next trade while a vote is being sent again", async () => {
    h.vote.mockResolvedValueOnce({ ok: false, error: "server_error" }).mockReturnValue(new Promise(() => {}));
    await start();
    await click(byRole("button", "Vote A"));
    await click(byRole("button", "Vote A"));
    expect(h.vote).toHaveBeenCalledTimes(2);
    expect(pageText()).not.toContain("The next trade did not load.");
  });

  it("speaks a second identical failure", async () => {
    await start();
    await click(byRole("button", "Vote A"));
    await click(byRole("button", "Next trade"));
    expect(liveTexts()).toEqual(["The next trade did not load. Try again."]);
    let answer!: (value: unknown) => void;
    h.next.mockReturnValue(new Promise((r) => (answer = r)));
    await click(byRole("button", "Next trade"));
    expect(liveTexts()).toEqual([]);
    await act(async () => answer({ ok: false, error: "server_error" }));
    expect(liveTexts()).toEqual(["The next trade did not load. Try again."]);
  });

  it("offers a button that loads a trade when the page was over its limit", async () => {
    h.next.mockResolvedValue({ ok: true, round, guestVotesRemaining: null });
    await start("rate_limited");
    expect(pageText()).toContain("That was too quick. Wait a moment and try again.");
    await click(byRole("button", "Try another trade"));
    expect(byRole("button", "Vote A")).toBeTruthy();
  });

  it("offers to sign in again when the sign-in could not be checked", async () => {
    await start("session_unchecked");
    expect(pageText()).toContain("We could not check your sign-in.");
    expect(pageText()).toContain("Sign in again");
  });

  it("says a trade that has gone is gone", async () => {
    h.vote.mockResolvedValue({ ok: false, error: "not_found" });
    await start();
    await click(byRole("button", "Vote A"));
    expect(pageText()).toContain("This trade is no longer available. Try another trade.");
  });

  it("shows the too quick sentence on screen", async () => {
    h.vote.mockResolvedValue({ ok: false, error: "rate_limited" });
    await start();
    await click(byRole("button", "Vote A"));
    expect(pageText()).toContain("That was too quick. Wait a moment and try again.");
  });
});
