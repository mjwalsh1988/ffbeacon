// First: installs the in-memory DOM that react-dom reads when it loads.
import "@/app/tools/trade-calculator/characterization-dom";
import { active, allByRole, byRole, click, liveTexts, mount, pageText, queryRole, tick, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActiveRoundDto } from "@/lib/signal-scout/round-engine";

const h = vi.hoisted(() => ({ hint: vi.fn(), guess: vi.fn(), skip: vi.fn(), fetch: vi.fn() }));
vi.mock("@/lib/signal-scout/client", () => ({
  startRound: vi.fn(),
  purchaseHint: h.hint,
  submitGuess: h.guess,
  skipRound: h.skip,
  fetchRound: h.fetch,
}));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }));
vi.mock("./status-bar", () => ({
  SignalScoutStatusBar: ({ score, dailyStreak }: { score: number; dailyStreak: number }) =>
    `score ${score} daily ${dailyStreak}`,
}));
vi.mock("./hint-controls", async () => {
  const { createElement: el } = await import("react");
  return {
    HintControls: ({ onBuy, disabled }: { onBuy: (t: "weak") => void; disabled?: boolean }) =>
      el("button", { type: "button", disabled, onClick: () => onBuy("weak") }, "Buy"),
  };
});
vi.mock("./guess-combobox", async () => {
  const { createElement: el } = await import("react");
  return {
    GuessCombobox: ({ onSelect, disabled }: { onSelect: (p: unknown) => void; disabled: boolean }) =>
      el("button", { type: "button", disabled, onClick: () => onSelect({ id: "p1", name: "Al Smith" }) }, "Guess"),
  };
});
vi.mock("./mystery-profile-card", () => ({ MysteryProfileCard: () => null }));
vi.mock("./mission-header", () => ({ MissionHeader: () => null }));
vi.mock("./bad-reads", () => ({ BadReads: () => null }));
vi.mock("./burn-confirm-dialog", () => ({ BurnConfirmDialog: () => null }));
vi.mock("./skip-confirm-dialog", () => ({ SkipConfirmDialog: () => null }));
vi.mock("./score-meter", () => ({ ScoreMeter: () => null }));
vi.mock("./result-card", () => ({ ResultCard: () => "the result" }));

import { SignalScoutClient } from "./signal-scout-client";

const clue = (clueKey: string, revealOrder: number) => ({ clueKey, tier: "weak", label: clueKey, displayValue: `${clueKey} value`, revealOrder });
const tiers = { weak: 100, clear: 200, ping: 350, scan: 500 };
const round = (over: Record<string, unknown> = {}) =>
  ({
    roundId: "r1",
    score: 1000,
    wrongGuesses: 0,
    maxWrongGuesses: 3,
    burned: false,
    revealedClues: [clue("age", 1)],
    lockedCounts: tiers,
    purchasesRemaining: tiers,
    tierCosts: tiers,
    badReads: [],
    guest: true,
    ...over,
  }) as unknown as ActiveRoundDto;

const lost = { ok: false, status: 0, code: "network", message: "Network error. Check your connection and try again." };
const answer = (r: unknown) => ({ ok: true, data: { round: r } });

const start = () =>
  mount(
    createElement(SignalScoutClient, {
      masthead: null,
      initialRound: round(),
      isAuthenticated: false,
      initialStreaks: null,
      guestRoundsRemaining: 2,
      guestPlayEnabled: true,
      guestDailyLimit: 3,
      maxWrongGuesses: 3,
      startingScore: 1000,
      wrongGuessPenalty: 100,
      showPlayerImages: false,
    }),
  );

describe("Signal Scout when a reply is lost", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    for (const fn of Object.values(h)) fn.mockReset().mockResolvedValue(lost);
  });
  afterEach(async () => {
    await unmount();
    vi.useRealTimers();
  });

  it("shows the clue the server opened, with the new score and no error", async () => {
    h.fetch.mockResolvedValue(answer(round({ score: 900, revealedClues: [clue("age", 1), clue("weight", 2)] })));
    await start();
    await click(byRole("button", "Buy"));
    await tick(200);
    expect(pageText()).toContain("weight value");
    expect(pageText()).toContain("score 900");
    expect(queryRole("alert")).toBeNull();
    expect(liveTexts()).toEqual(["Score 900 of 1000."]);
    expect(active().id).toBe("clue-cell-weight");
  });

  it("keeps an error and a way to refresh when the round cannot be read", async () => {
    await start();
    await click(byRole("button", "Buy"));
    expect(pageText()).toContain("We could not confirm that hint. It may have taken points.");
    h.fetch.mockResolvedValue(answer(round({ score: 900, revealedClues: [clue("age", 1), clue("weight", 2)] })));
    await click(byRole("button", "Refresh the round"));
    await tick(200);
    expect(pageText()).toContain("weight value");
    expect(queryRole("button", "Refresh the round")).toBeNull();
    expect(active().id).toBe("clue-cell-weight");
  });

  it("moves focus to the clue heading when a refresh finds nothing new", async () => {
    await start();
    await click(byRole("button", "Buy"));
    h.fetch.mockResolvedValue(answer(round()));
    await click(byRole("button", "Refresh the round"));
    expect(active().id).toBe("clue-grid-heading");
    expect(queryRole("alert")).toBeNull();
  });

  it("shows why a refresh failed, without speaking it twice", async () => {
    await start();
    await click(byRole("button", "Buy"));
    h.fetch.mockResolvedValue({ ok: false, status: 503, code: "session_unchecked", message: "Sign in again." });
    await click(byRole("button", "Refresh the round"));
    expect(byRole("alert").textContent).toBe("Sign in again.");
    expect(liveTexts()).toEqual([]);
    expect(active()).toBe(byRole("button", "Refresh the round"));
  });

  it("drops the refresh button when the round is gone, and keeps focus on the page", async () => {
    await start();
    await click(byRole("button", "Buy"));
    h.fetch.mockResolvedValue({ ok: false, status: 404, code: "not_found", message: "Round not found." });
    await click(byRole("button", "Refresh the round"));
    expect(byRole("alert").textContent).toBe("Round not found.");
    expect(queryRole("button", "Refresh the round")).toBeNull();
    expect(active().id).toBe("clue-grid-heading");
  });

  it("turns the round's controls off while a refresh is reading", async () => {
    await start();
    await click(byRole("button", "Buy"));
    let reply!: (value: unknown) => void;
    h.fetch.mockReturnValue(new Promise((resolve) => (reply = resolve)));
    await click(byRole("button", "Refresh the round"));
    for (const name of ["Buy", "Guess", "Skip round"]) expect(byRole("button", name).disabled).toBe(true);
    expect(active()).toBe(byRole("button", "Refreshing..."));
    reply(answer(round()));
    await tick();
    for (const name of ["Buy", "Guess", "Skip round"]) expect(byRole("button", name).disabled).toBe(false);
  });

  it("turns every real tier button off when told to", async () => {
    const { HintControls } = await vi.importActual<typeof import("./hint-controls")>("./hint-controls");
    await unmount();
    await mount(
      createElement(HintControls, {
        score: 1000,
        burned: false,
        lockedCounts: tiers,
        purchasesRemaining: tiers,
        tierCosts: tiers,
        pendingTier: null,
        disabled: true,
        onBuy: vi.fn(),
      }),
    );
    const buttons = allByRole("button");
    expect(buttons).toHaveLength(4);
    for (const button of buttons) expect(button.disabled).toBe(true);
  });

  it("shows the result and moves the guest's streak when the guess ended the round", async () => {
    h.fetch.mockResolvedValue(answer({ ...round(), status: "won", scoreAwarded: 1000, allClues: [], target: {} }));
    await start();
    expect(pageText()).toContain("daily 0");
    await click(byRole("button", "Guess"));
    expect(pageText()).toContain("the result");
    expect(pageText()).toContain("daily 1");
  });

  it("updates the strikes on a duplicate guess and keeps its sentence", async () => {
    h.guess.mockResolvedValue({ ok: false, status: 409, code: "guess_duplicate", message: "You already guessed that player." });
    h.fetch.mockResolvedValue(answer(round({ score: 900, wrongGuesses: 1 })));
    await start();
    await click(byRole("button", "Guess"));
    expect(pageText()).toContain("You already guessed that player.");
    expect(pageText()).toContain("score 900");
  });

  it("does not read the round again after a plain refusal", async () => {
    h.hint.mockResolvedValue({ ok: false, status: 429, code: "rate_limited", message: "Too many requests." });
    await start();
    await click(byRole("button", "Buy"));
    expect(h.fetch).not.toHaveBeenCalled();
    expect(pageText()).toContain("Too many requests.");
  });
});
