/** A saved member whose automatic league load Sleeper did not answer. */
import "../trade-calculator/characterization-dom";
import {
  byRole,
  click,
  mount,
  pageText,
  queryRole,
  tick,
  unmount,
} from "../trade-calculator/characterization-harness";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LeaguePanel } from "./league-panel";
import { connectSleeperLeagues } from "./actions";

vi.mock("./actions", () => ({
  connectSleeperLeagues: vi.fn(),
  fetchLeagueFreeAgents: vi.fn(),
  runAllLeagueBids: vi.fn(),
  runLeagueBid: vi.fn(),
  syncConnectedLeague: vi.fn(),
}));
vi.mock("@/app/actions/sleeper-handle", () => ({
  saveSleeperHandle: vi.fn(),
  clearSleeperHandle: vi.fn(),
}));
vi.mock("@/app/actions/current-league", () => ({ rememberCurrentLeague: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn(), currentSection: () => "faab" }));
vi.mock("next/navigation", () => {
  const router = { push: vi.fn(), refresh: vi.fn() };
  return { useRouter: () => router };
});

const SENTENCE =
  "Sleeper did not answer, so we could not load those leagues. Try again in a moment.";

describe("FAAB panel, unanswered league lookup", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("self", globalThis);
    vi.mocked(connectSleeperLeagues).mockReset();
  });
  afterEach(async () => {
    await unmount();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("says the sentence once, offers Retry, and keeps the form closed", async () => {
    vi.mocked(connectSleeperLeagues).mockResolvedValue({
      ok: false,
      reason: "lookup-failed",
      error: SENTENCE,
    } as never);
    await mount(
      createElement(LeaguePanel, {
        formatName: "Redraft PPR",
        needLevel: "medium" as never,
        fallbackBudget: 100,
        leagueModeNotice: "",
        seasons: ["2026"],
        gate: {
          kind: "member-saved",
          handle: { username: "sleeperfan", sleeperUserId: "1" } as never,
        },
        urlViewer: null,
        formatSlug: "redraft-ppr",
        sourceSlug: null,
      }),
    );
    await tick();
    expect(pageText().split(SENTENCE)).toHaveLength(2);
    expect(queryRole("button", "Close")).toBeNull();
    await click(byRole("button", "Retry"));
    expect(connectSleeperLeagues).toHaveBeenCalledTimes(2);
  });
});
