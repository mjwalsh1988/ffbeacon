/**
 * Trade History keeps the reader's place through a refresh, and the picks panel
 * praises only picks it could compare.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { mount, unmount, all, click, pageText } from "../trade-calculator/characterization-harness";
import type { HistoryTransaction, TradeHistoryContext } from "@/lib/on-the-clock/trade-history";
import { TradeHistory } from "./trade-history";
import { PassedOnPanel } from "./draft-extras";
import { DraftRadar } from "./draft-radar";

const trades = (n: number): HistoryTransaction[] =>
  Array.from({ length: n }, (_, i) => ({
    transactionId: `t${i}`,
    status: "complete",
    week: 1,
    createdAt: null,
    rosterIds: [1, 2],
    adds: {},
    drops: {},
    picks: [],
    faab: [],
  }));

const CONTEXT: TradeHistoryContext = {
  valueBoard: [],
  available: [],
  poolBoard: [],
  futurePickValues: [],
  currentPicks: [],
  teamNameByRosterId: {},
  myRosterId: null,
  teams: 12,
  currentSeason: 2026,
  simulated: new Map(),
};

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

describe("TradeHistory", () => {
  it("stays on the longer list when a refresh supplies a new array", async () => {
    let refresh!: (next: HistoryTransaction[]) => void;
    function Room() {
      const [list, setList] = useState(() => trades(25));
      refresh = setList;
      return createElement(TradeHistory, {
        transactions: list,
        context: CONTEXT,
        loading: false,
        error: null,
        boardReady: true,
        formatLabel: "Dynasty",
        onRefresh: () => {},
      });
    }
    await mount(createElement(Room));
    expect(pageText()).toContain("Showing 10 of 25 trades");
    await click(all().find((el) => el.textContent === "Show more trades")!);
    expect(pageText()).toContain("Showing 20 of 25 trades");
    await act(async () => refresh(trades(26)));
    expect(pageText()).toContain("Showing 20 of 26 trades");
  });
});

describe("PassedOnPanel", () => {
  const html = (status: Parameters<typeof PassedOnPanel>[0]["status"]) =>
    renderToStaticMarkup(createElement(PassedOnPanel, { entries: [], status }));

  it("praises only when the picks were compared", () => {
    expect(html("ready")).toContain("picks with an FF Beacon value, you took the most valuable player");
    expect(html("no-picks")).toContain("You have not made a pick yet");
    for (const status of ["loading", "no-values", "no-picks", "unpriced"] as const) {
      expect(html(status)).not.toContain("most valuable player");
    }
  });
});

describe("DraftRadar", () => {
  const html = (turnPhase: "live" | "auction") =>
    renderToStaticMarkup(
      createElement(DraftRadar, {
        alerts: [],
        picksUntilNext: 0,
        turnPhase,
        nextPickLabel: "R1.01, pick 1 overall",
        goneBefore: [],
        boardReady: true,
      }),
    );

  it("says nothing about who goes before your pick in an auction", () => {
    expect(html("live")).toContain("Likely gone before your pick");
    expect(html("auction")).not.toContain("Likely gone before your pick");
    expect(html("auction")).not.toContain("You are up next");
  });
});
