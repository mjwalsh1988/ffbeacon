import { describe, expect, it } from "vitest";
import { scheduleTableIsEmpty, showNoProjectionsNotice } from "./notices";
import { matchupDescription } from "./matchup-description";

describe("Matchups notices", () => {
  it("does not say projections are calculating after the regular season", () => {
    const missing = { projectionsUnavailable: true };
    expect(showNoProjectionsNotice({ ...missing, sosState: "season-over" })).toBe(false);
    expect(showNoProjectionsNotice({ ...missing, sosState: "not-scored" })).toBe(true);
    expect(showNoProjectionsNotice({ projectionsUnavailable: false, sosState: "ready" })).toBe(false);
  });

  it("drops the schedule table only when it would hold nothing", () => {
    const none = [{ playedRank: null }, { playedRank: null }];
    expect(scheduleTableIsEmpty("not-scored", none)).toBe(true);
    expect(scheduleTableIsEmpty("no-schedule", none)).toBe(true);
    expect(scheduleTableIsEmpty("ready", none)).toBe(false);
    expect(scheduleTableIsEmpty("not-scored", [{ playedRank: 1 }])).toBe(false);
  });
});

describe("matchupDescription", () => {
  const base = { week: 16, leagueName: "Ned" };
  const alive = { name: "Alive", outWeek: null };
  const gone = { name: "Gone", outWeek: 12 };

  it("promises two lineups only when both teams are in", () => {
    expect(matchupDescription({ ...base, home: alive, away: { ...alive } })).toContain(
      "Both starting lineups",
    );
  });

  it.each([
    [gone, alive],
    [alive, gone],
  ])("says one lineup and names the chopped team", (home, away) => {
    const text = matchupDescription({ ...base, home, away });
    expect(text).toContain("One starting lineup, for Alive. Gone was chopped in week 12.");
    expect(text).not.toContain("projection");
  });

  it("claims no lineup when nobody has one", () => {
    expect(matchupDescription({ ...base, home: gone, away: { ...gone } })).toContain(
      "no lineup to compare",
    );
    expect(matchupDescription({ ...base, home: gone, away: null })).toContain(
      "there is no lineup",
    );
  });
});
