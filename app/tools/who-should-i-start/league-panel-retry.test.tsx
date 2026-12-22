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
import { connectBreakdownLeagues } from "./actions";

vi.mock("./actions", () => ({
  connectBreakdownLeagues: vi.fn(),
  syncBreakdownLeague: vi.fn(),
}));
vi.mock("@/app/actions/sleeper-handle", () => ({
  saveSleeperHandle: vi.fn(),
  clearSleeperHandle: vi.fn(),
}));
vi.mock("next/navigation", () => {
  const router = { push: vi.fn(), refresh: vi.fn() };
  return { useRouter: () => router };
});

const SENTENCE =
  "Sleeper did not answer, so we could not load those leagues. Try again in a moment.";

describe("Who Should I Start panel, unanswered league lookup", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("self", globalThis);
    vi.mocked(connectBreakdownLeagues).mockReset();
  });
  afterEach(async () => {
    await unmount();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("says the sentence once, offers Retry, and keeps the form closed", async () => {
    vi.mocked(connectBreakdownLeagues).mockResolvedValue({
      ok: false,
      reason: "lookup-failed",
      error: SENTENCE,
    } as never);
    await mount(
      createElement(LeaguePanel, {
        active: null,
        handleGate: {
          kind: "member-saved",
          handle: { username: "sleeperfan", sleeperUserId: "1" } as never,
        },
        defaultSeason: "2026",
        applyHrefBase: "/tools/who-should-i-start",
        clearHref: "/tools/who-should-i-start",
      }),
    );
    await tick();
    expect(pageText().split(SENTENCE)).toHaveLength(2);
    expect(queryRole("button", "Close")).toBeNull();
    await click(byRole("button", "Retry"));
    expect(connectBreakdownLeagues).toHaveBeenCalledTimes(2);
  });
});
