/** After week 18 the card says the season is over, not that this player is unprojected. */
import "../trade-calculator/characterization-dom";
import { liveTexts, mount, pageText, tick, unmount } from "../trade-calculator/characterization-harness";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_FAAB_SETTINGS } from "@/lib/faab/default-settings";
import { ManualResult } from "./manual-result";
import { fetchMarketCell, fetchPlayerOutlook } from "./actions";

vi.mock("./actions", () => ({ fetchMarketCell: vi.fn(), fetchPlayerOutlook: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn(), currentSection: () => "faab" }));

const OVER =
  "The NFL regular season is over, so there are no weeks left to project. This is priced on ranking and market value, and there is no chance-to-win figure.";
const OVER_DEFENDER =
  "The NFL regular season is over, so there are no weeks left to project. No value source ranks defenders, so there is no bid to show.";
const UNPROJECTED =
  "No weekly projections for this player right now, so this is priced on ranking and market value, and there is no chance-to-win figure.";
const UNPROJECTED_DEFENDER =
  "No weekly projections are published for this defender right now, and no value source ranks defenders, so there is no bid to show.";

const FALLBACK = {
  lowBid: 3,
  highBid: 6,
  lowPct: 3,
  highPct: 6,
  tierLabel: "Bench depth",
  explanation: "Depth for this league.",
};

async function show(position: string, weeksRemaining: number) {
  vi.mocked(fetchPlayerOutlook).mockResolvedValue({
    ok: true,
    outlook: {
      playerId: "p1",
      sleeperId: "99",
      name: "Sam Test",
      position,
      team: "BUF",
      projectedPointsPerWeek: null,
      positionCurve: [],
      currentWeek: weeksRemaining === 0 ? 19 : 17,
      lastRegularWeek: 14,
      weeksRemaining,
      weeks: [],
      signals: [],
      confidence: "low",
      notices: [],
      refusal: null,
    },
  } as never);
  await mount(
    createElement(ManualResult, {
      player: {
        slug: "sam-test",
        player_id: "p1",
        name: "Sam Test",
        position,
        team: "BUF",
        sleeper_id: "99",
        overall_rank: 40,
        position_rank: 12,
        value: 3000,
        injury_status: null,
      },
      formatSlug: "redraft-ppr-std",
      formatName: "Redraft PPR",
      setup: {
        leagueType: "redraft",
        superflex: false,
        teams: 12,
        starters: 9,
        remainingBudget: 100,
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
      fallbackResult: FALLBACK,
    } as never),
  );
  await tick();
  const live = liveTexts();
  // The region's own words, taken off the front, leave what is on screen.
  return { live, screen: pageText().replace(live.join(""), "") };
}

describe("a manual bid with no weeks left", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("self", globalThis);
    vi.mocked(fetchMarketCell).mockResolvedValue({ ok: false, error: "No market yet." } as never);
  });
  afterEach(async () => {
    await unmount();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("says the season is over beside the ranking estimate, on screen and aloud", async () => {
    const { live, screen } = await show("RB", 0);
    expect(live).toEqual([`Recommended bid 3 to 6 FAAB. ${OVER}`]);
    expect(screen).toContain(OVER);
    expect(screen).toContain("3 to 6 FAAB");
    expect(screen).not.toContain("No weekly projections");
  });

  it("gives a defender the sentence and no bid, on screen and aloud", async () => {
    const { live, screen } = await show("LB", 0);
    expect(live).toEqual([OVER_DEFENDER]);
    expect(screen).toContain(OVER_DEFENDER);
    expect(screen).not.toMatch(/No weekly projections|3 to 6 FAAB/);
  });

  it("keeps the old sentences for a player nobody projects while weeks are left", async () => {
    const player = await show("RB", 1);
    expect(player.screen).toContain(UNPROJECTED);
    expect(player.live).toEqual(["Recommended bid 3 to 6 FAAB."]);
    await unmount();
    const defender = await show("LB", 1);
    expect(defender.live).toEqual([UNPROJECTED_DEFENDER]);
    expect(defender.screen).toContain(UNPROJECTED_DEFENDER);
  });
});
