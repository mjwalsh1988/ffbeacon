import { describe, expect, it } from "vitest";
import { deadlineCountdown, lastKickoffByWeek, resolveTradeDeadline } from "./trade-deadline";

/** Real 2026 last kickoffs, all Monday 8:15 PM Eastern. Week 8 spans the clock change. */
const KICKOFFS = new Map([
  [7, "2026-10-27T00:15:00Z"],
  [8, "2026-11-03T01:15:00Z"],
  [11, "2026-11-24T01:15:00Z"],
  [14, "2026-12-15T01:15:00Z"],
]);

function resolve(now: string, settings: Record<string, unknown> = {}, over = {}) {
  return resolveTradeDeadline({
    phase: "in_season",
    chopped: false,
    settings: { trade_deadline: 11, playoff_week_start: 15, disable_trades: 0, ...settings },
    kickoffs: KICKOFFS,
    nowMs: Date.parse(now),
    ...over,
  });
}

describe("resolveTradeDeadline", () => {
  it("appears exactly three weeks out, on the Eastern date", () => {
    // Sunday Nov 1, 11:59 PM Eastern is 22 days before Monday Nov 23.
    expect(resolve("2026-11-02T04:59:00Z")).toBeNull();
    expect(resolve("2026-11-02T05:00:00Z")).toMatchObject({ kind: "upcoming", week: 11, daysAway: 21 });
  });

  it("stays on the deadline day until Eastern midnight, then passes", () => {
    expect(resolve("2026-11-24T04:59:00Z")).toMatchObject({ kind: "upcoming", daysAway: 0 });
    expect(resolve("2026-11-24T05:00:00Z")).toMatchObject({
      kind: "passed",
      playoffStartWeek: 15,
      playoffsStarted: false,
    });
  });

  it("counts whole days across the clock change", () => {
    expect(resolve("2026-10-30T16:00:00Z", { trade_deadline: 8 })).toMatchObject({ daysAway: 3 });
  });

  it("knows when the playoffs have started", () => {
    expect(resolve("2026-12-15T04:59:00Z")).toMatchObject({ playoffsStarted: false });
    expect(resolve("2026-12-15T05:00:00Z")).toMatchObject({ playoffsStarted: true });
  });

  it("names no playoffs where there are none", () => {
    const none = { playoffStartWeek: null, playoffsStarted: false };
    expect(resolve("2026-12-16T05:00:00Z", { playoff_week_start: 0 })).toMatchObject(none);
    expect(resolve("2026-12-16T05:00:00Z", {}, { chopped: true })).toMatchObject(none);
  });

  it("says nothing without a live deadline", () => {
    const now = "2026-11-20T12:00:00Z";
    expect(resolve(now, { trade_deadline: 99 })).toBeNull();
    expect(resolve(now, { trade_deadline: 0 })).toBeNull();
    expect(resolve(now, { trade_deadline: null })).toBeNull();
    expect(resolve(now, { disable_trades: 1 })).toBeNull();
    expect(resolve(now, { trade_deadline: 12 })).toBeNull(); // no kickoffs held
    expect(resolve(now, {}, { settings: null })).toBeNull();
    expect(resolve(now, {}, { phase: "pre_draft" })).toBeNull();
    expect(resolve(now, {}, { phase: "complete" })).toBeNull();
  });
});

describe("deadlineCountdown", () => {
  it.each([
    [0, "today"],
    [1, "tomorrow"],
    [6, "in 6 days"],
    [7, "in 1 week"],
    [8, "in 1 week, 1 day"],
    [17, "in 2 weeks, 3 days"],
    [21, "in 3 weeks"],
  ])("%i days reads %s", (days, text) => {
    expect(deadlineCountdown(days)).toBe(text);
  });
});

describe("lastKickoffByWeek", () => {
  it("keeps the latest kickoff of each week", () => {
    const map = lastKickoffByWeek({
      "11|NYG": "2026-11-20T01:15:00Z",
      "11|DAL": "2026-11-24T01:15:00Z",
      "11|SEA": "2026-11-22T18:00:00Z",
    });
    expect([...map]).toEqual([[11, "2026-11-24T01:15:00Z"]]);
  });
});
