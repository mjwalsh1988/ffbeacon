/** A copy message gives way to whatever the result says next. */
import "../trade-calculator/characterization-dom";
import {
  byRole,
  click,
  liveTexts,
  mount,
  pageText,
  queryRole,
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
const noticesSeen = vi.hoisted(() => [] as string[][]);
vi.mock("@/components/faab/bid-result", async () => {
  const react = await import("react");
  return {
    BidResult: ({
      view,
      onAnnounce,
    }: {
      view: { notices: string[] };
      onAnnounce: (message: string) => void;
    }) => {
      noticesSeen.push(view.notices);
      return react.createElement(
        "button",
        { type: "button", onClick: () => onAnnounce("Copied the bid to your clipboard.") },
        "Copy bid",
      );
    },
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

const CELL = {
  cellKey: "c",
  leagueKind: "redraft",
  superflex: "yes",
  position: "RB",
  phase: "any",
  bidders: "any",
  sampleSize: 500,
  zeroShare: 0.1,
  p05: 0,
  p10: 1,
  p25: 3,
  p50: 8,
  p75: 15,
  p90: 25,
  p95: 35,
};

function Harness() {
  const [budget, setBudget] = useState(100);
  const [formatSlug, setFormatSlug] = useState("redraft-1qb-ppr");
  const [superflex, setSuperflex] = useState(false);
  const [broke, setBroke] = useState(false);
  return createElement(
    "div",
    null,
    createElement("button", { type: "button", onClick: () => setBudget(40) }, "Change budget"),
    createElement(
      "button",
      { type: "button", onClick: () => setFormatSlug("redraft-1qb-half") },
      "Change format",
    ),
    createElement("button", { type: "button", onClick: () => setSuperflex((v) => !v) }, "Superflex"),
    createElement("button", { type: "button", onClick: () => setBroke(true) }, "Chopped, no money"),
    createElement(ManualResult, {
      player: PLAYER,
      formatSlug,
      formatName: "Redraft PPR",
      setup: {
        leagueType: broke ? "chopped" : "redraft",
        superflex,
        teams: 12,
        starters: 9,
        remainingBudget: broke ? 0 : budget,
        leagueBudget: 100,
        style: "typical",
        competition: "auto",
        need: "medium",
        startCount: 12,
        aliveCount: 12,
        danger: "midPack",
        platform: broke ? "ffpc" : "sleeper",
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

  const NO_PRICE = "We could not read a market price";
  const reading = "Reading the market price for this situation.";

  it("prices nothing on the last market while the new one is read", async () => {
    vi.mocked(fetchMarketCell).mockReturnValueOnce(new Promise(() => {}) as never);
    await click(byRole("button", "Superflex"));
    await tick();
    expect(liveTexts()).toEqual([reading]);
    expect(queryRole("button", "Copy bid")).toBeNull();
    expect(pageText()).not.toContain(NO_PRICE);
  });

  const DROPPED = "We could not reach the server. Check your connection and try again.";

  it("shows and says the warning when the connection drops, and reads again on Try again", async () => {
    vi.mocked(fetchMarketCell).mockRejectedValueOnce(new Error("offline"));
    await click(byRole("button", "Superflex"));
    await tick();
    expect(byRole("button", "Copy bid")).toBeTruthy();
    expect(pageText()).toContain(NO_PRICE);
    expect(liveTexts()[0]).toContain(DROPPED);
    expect(noticesSeen.at(-1)).not.toContain(DROPPED);

    let land!: (value: unknown) => void;
    vi.mocked(fetchMarketCell).mockReturnValueOnce(
      new Promise((resolve) => {
        land = resolve;
      }) as never,
    );
    const button = byRole("button", "Try again");
    button.focus();
    await click(button);
    await tick();
    expect(liveTexts()).toEqual([reading]);
    expect(byRole("button", "Try again")).toBe(button);
    expect(button.getAttribute("aria-disabled")).toBe("true");

    land({ ok: true, cell: CELL, fellBackTo: null });
    await tick();
    expect(queryRole("button", "Try again")).toBeNull();
    expect(pageText()).not.toContain(NO_PRICE);
    expect(liveTexts()[0]).not.toContain(DROPPED);
  });

  it("says Not enough FAAB left without waiting for the market", async () => {
    vi.mocked(fetchMarketCell).mockReturnValue(new Promise(() => {}) as never);
    await click(byRole("button", "Chopped, no money"));
    await tick();
    expect(liveTexts()[0]).not.toBe(reading);
    expect(byRole("button", "Copy bid")).toBeTruthy();
  });

  it("drops an old market error once a price has been read", async () => {
    vi.mocked(fetchMarketCell).mockResolvedValue({ ok: true, cell: CELL, fellBackTo: null } as never);
    await click(byRole("button", "Superflex"));
    await tick();
    await click(byRole("button", "Superflex"));
    await tick();
    expect(noticesSeen.at(-1)).not.toContain("No market yet.");
    // Back to the first situation, now from the cache.
    await click(byRole("button", "Superflex"));
    await tick();
    expect(noticesSeen.at(-1)).not.toContain("No market yet.");
  });

  it("says the failure after a format change that fails", async () => {
    await click(byRole("button", "Copy bid"));
    vi.mocked(fetchPlayerOutlook).mockResolvedValue({ ok: false, error: FAILED } as never);
    await click(byRole("button", "Change format"));
    await tick();
    expect(liveTexts()).toEqual([FAILED]);
  });
});
