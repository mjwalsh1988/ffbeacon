/**
 * Trades that could not be loaded are never drawn as "no trades", and figures
 * made from only some leagues say so.
 */

import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { computeFootprint } from "@/lib/manager-pulse/engine";
import { DEFAULT_MANAGER_PULSE_SETTINGS } from "@/lib/manager-pulse/default-settings";
import type { ManagerReport } from "@/lib/manager-pulse/types";
import { TradingSection } from "./trading-section";
import { ReportRail } from "./report-rail";

// An empty account run through the real engine, then given the counts needed.
const empty = computeFootprint(
  {
    sleeperUserId: "u1",
    handle: "someone",
    avatarUrl: null,
    window: { seasonFrom: 2023, seasonTo: 2026 },
    settings: DEFAULT_MANAGER_PULSE_SETTINGS,
    leagueSeasons: [],
    players: {},
    handles: {},
    drafts: [],
    picks: [],
    pickObservations: [],
    moves: [],
    trades: [],
    ledgers: [],
    weeklyMoves: [],
    leagueSeasonsSkipped: 0,
  },
  "2026-12-01T00:00:00.000Z",
);
const total = 12;
const counts = { leagueSeasons: total, dynasty: 8, redraft: 4 };
const base: ManagerReport = { ...empty, counts };

function withTrades(all: number, failed: number): ManagerReport {
  return {
    ...base,
    trading: { ...base.trading, tradeCount: { all, dynasty: all, redraft: 0 } },
    limits: { ...base.limits, leagueSeasonsTradesFailed: failed },
  };
}

const section = (report: ManagerReport): ReactElement =>
  createElement(TradingSection, {
    trading: report.trading,
    counts,
    lens: "all",
    tradesFailed: report.limits.leagueSeasonsTradesFailed,
  });

const rail = (report: ManagerReport): ReactElement =>
  createElement(ReportRail, { report, lens: "all", generatedAt: report.generatedAt });

describe("when every league's trades failed", () => {
  const report = withTrades(0, total);

  it("says so in the section instead of a count", () => {
    const html = renderToStaticMarkup(section(report));
    expect(html).toContain(">Trades could not load this time.</p>");
    expect(html).not.toContain("No trades in this window");
    expect(html).not.toContain(">0<");
  });

  it("says so in the rail and lists it under what the report covers", () => {
    const html = renderToStaticMarkup(rail(report));
    expect(html).toContain(">Trades could not load this time.</dd>");
    expect(html).not.toContain("No trades in this window");
    expect(html).toContain(`Trades for ${total} league-season`);
  });
});

describe("when some leagues' trades failed", () => {
  const report = withTrades(9, 2);
  const line = `From ${total - 2} of ${total} league-seasons.`;

  it("labels the figures in the section and the rail", () => {
    expect(renderToStaticMarkup(section(report))).toContain(line);
    expect(renderToStaticMarkup(rail(report))).toContain(line);
  });

  it("does not show a zero for the type with nothing loaded", () => {
    expect(renderToStaticMarkup(section(report))).toContain("Trades could not load this time.");
  });
});

describe("when nothing failed", () => {
  it("adds no coverage wording", () => {
    const html = renderToStaticMarkup(section(withTrades(9, 0)));
    expect(html).not.toContain("could not load");
    expect(html).not.toContain("league-seasons.");
  });
});
