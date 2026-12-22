/** A copy message gives way to whatever the result says next. */
import "../trade-calculator/characterization-dom";
import {
  byRole,
  click,
  liveTexts,
  mount,
  tick,
  unmount,
} from "../trade-calculator/characterization-harness";
import { createElement, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_FAAB_SETTINGS } from "@/lib/faab/default-settings";
import { ManualResult } from "./manual-result";
import { fetchMarketCell, fetchPlayerOutlook } from "./actions";

vi.mock("./actions", () => ({ fetchMarketCell: vi.fn(), fetchPlayerOutlook: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }));
vi.mock("@/components/faab/bid-result", async () => {
  const react = await import("react");
  return {
    BidResult: ({ onAnnounce }: { onAnnounce: (message: string) => void }) =>
      react.createElement(
        "button",
        { type: "button", onClick: () => onAnnounce("Copied the bid to your clipboard.") },
        "Copy bid",
      ),
  };
});

const COPIED = "Copied the bid to your clipboard.";
const FAILED = "We could not read that player just now.";

const OUTLOOK = {
  playerId: "p1",
  sleeperId: "99",
  name: "Some Runner",
  position: "RB",
  team: "BUF",
  projectedPointsPerWeek: 18,
  positionCurve: Array.from({ length: 80 }, (_, i) => 20 - i * 0.25),
  currentWeek: 5,
  lastRegularWeek: 14,
  weeksRemaining: 10,
  weeks: [],
  signals: [],
  confidence: "medium",
  notices: [],
  refusal: null,
};

const PLAYER = {
  slug: "some-runner",
  player_id: "p1",
  name: "Some Runner",
  position: "RB",
  team: "BUF",
  sleeper_id: "99",
  overall_rank: 40,
  position_rank: 12,
  value: 3000,
  injury_status: null,
};

function Harness() {
  const [budget, setBudget] = useState(100);
  const [formatSlug, setFormatSlug] = useState("redraft-1qb-ppr");
  return createElement(
    "div",
    null,
    createElement("button", { type: "button", onClick: () => setBudget(40) }, "Change budget"),
    createElement(
      "button",
      { type: "button", onClick: () => setFormatSlug("redraft-1qb-half") },
      "Change format",
    ),
    createElement(ManualResult, {
      player: PLAYER,
      formatSlug,
      formatName: "Redraft PPR",
      setup: {
        leagueType: "redraft",
        superflex: false,
        teams: 12,
        starters: 9,
        remainingBudget: budget,
        leagueBudget: 100,
        style: "typical",
        competition: "auto",
        need: "medium",
        startCount: 12,
        aliveCount: 12,
        danger: "midPack",
        platform: "sleeper",
      },
      budgetValid: true,
      settings: DEFAULT_FAAB_SETTINGS,
      fallbackResult: null,
    }),
  );
}

describe("manual FAAB result, the one status region", () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.stubGlobal("self", globalThis);
    vi.mocked(fetchPlayerOutlook).mockReset();
    vi.mocked(fetchPlayerOutlook).mockResolvedValue({ ok: true, outlook: OUTLOOK } as never);
    vi.mocked(fetchMarketCell).mockResolvedValue({ ok: false, error: "No market yet." } as never);
    await mount(createElement(Harness));
    await tick();
  });
  afterEach(async () => {
    await unmount();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("keeps the copy message while the answer stands", async () => {
    await click(byRole("button", "Copy bid"));
    await tick();
    expect(liveTexts()).toEqual([COPIED]);
  });

  it("says the new bid after a budget change", async () => {
    const [before] = liveTexts();
    await click(byRole("button", "Copy bid"));
    await click(byRole("button", "Change budget"));
    await tick();
    const [after] = liveTexts();
    expect(after).not.toBe(COPIED);
    expect(after).not.toBe(before);
    expect(after).toMatch(/FAAB|bid/i);
  });

  it("says the failure after a format change that fails", async () => {
    await click(byRole("button", "Copy bid"));
    vi.mocked(fetchPlayerOutlook).mockResolvedValue({ ok: false, error: FAILED } as never);
    await click(byRole("button", "Change format"));
    await tick();
    expect(liveTexts()).toEqual([FAILED]);
  });
});
