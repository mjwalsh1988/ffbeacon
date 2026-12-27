import { describe, it, expect } from "vitest";
import { easternDateKey, gameState, isGameDay, startedTeams, teamGameState, weekRowState } from "./game-day";

/** 2026-09-21 is a Sunday. 17:00Z is 1pm Eastern, a normal early kickoff. */
const SUNDAY_1PM_ET = "2026-09-21T17:00:00.000Z";
/** 00:15Z on the Monday is 8:15pm Eastern on the SUNDAY. */
const SUNDAY_NIGHT_ET = "2026-09-22T00:15:00.000Z";

describe("easternDateKey", () => {
  it("reads a UTC instant as its Eastern calendar day", () => {
    expect(easternDateKey(SUNDAY_1PM_ET)).toBe("2026-09-21");
  });

  it("keeps a Sunday night game on Sunday, where UTC has already rolled over", () => {
    expect(easternDateKey(SUNDAY_NIGHT_ET)).toBe("2026-09-21");
  });

  it("is null for junk rather than throwing inside a render", () => {
    expect(easternDateKey("not a date")).toBeNull();
  });
});

describe("isGameDay", () => {
  it("is true through the whole Eastern day, not just at kickoff", () => {
    // 9am Eastern, hours before a 1pm game.
    expect(isGameDay(SUNDAY_1PM_ET, new Date("2026-09-21T13:00:00.000Z"))).toBe(true);
    // 11pm Eastern, hours after it finished.
    expect(isGameDay(SUNDAY_1PM_ET, new Date("2026-09-22T03:00:00.000Z"))).toBe(true);
  });

  it("is false the next Eastern morning", () => {
    expect(isGameDay(SUNDAY_1PM_ET, new Date("2026-09-22T13:00:00.000Z"))).toBe(false);
  });

  it("is false the day before", () => {
    expect(isGameDay(SUNDAY_1PM_ET, new Date("2026-09-20T18:00:00.000Z"))).toBe(false);
  });

  it("agrees with the viewer's timezone being irrelevant", () => {
    // The same instant, expressed with an offset rather than as Z.
    expect(isGameDay("2026-09-21T13:00:00-04:00", new Date(SUNDAY_1PM_ET))).toBe(true);
  });

  it("is false without a kickoff, because an unknown time is not today", () => {
    expect(isGameDay(null, new Date(SUNDAY_1PM_ET))).toBe(false);
    expect(isGameDay(undefined, new Date(SUNDAY_1PM_ET))).toBe(false);
  });
});

describe("weekRowState", () => {
  const now = new Date(SUNDAY_1PM_ET);

  it("prefers real numbers over a spinner, even on game day", () => {
    expect(weekRowState({ hasStats: true, kickoffAt: SUNDAY_1PM_ET, now })).toBe("played");
  });

  it("marks a game being played today with nothing synced yet", () => {
    expect(weekRowState({ hasStats: false, kickoffAt: SUNDAY_1PM_ET, now })).toBe(
      "in-progress",
    );
  });

  it("leaves a future week as upcoming", () => {
    expect(
      weekRowState({ hasStats: false, kickoffAt: "2026-09-28T17:00:00.000Z", now }),
    ).toBe("upcoming");
  });

  it("treats an unknown kickoff as upcoming rather than as live", () => {
    expect(weekRowState({ hasStats: false, kickoffAt: null, now })).toBe("upcoming");
  });

  it("does not resurrect a past week we never got stats for", () => {
    expect(
      weekRowState({ hasStats: false, kickoffAt: "2026-09-14T17:00:00.000Z", now }),
    ).toBe("upcoming");
  });
});

describe("where a team's game stands", () => {
  const at = (iso: string) => Date.parse(iso);

  it("starts at kickoff and is over four hours later", () => {
    expect(gameState(SUNDAY_1PM_ET, at("2026-09-21T16:59:59.000Z"))).toBeNull();
    expect(gameState(SUNDAY_1PM_ET, at(SUNDAY_1PM_ET))).toBe("started");
    expect(gameState(SUNDAY_1PM_ET, at("2026-09-21T21:00:00.000Z"))).toBe("over");
  });

  it("says nothing for a game stored with no time yet, or no kickoff", () => {
    // Week 18 is stored at midnight Eastern until its times are set.
    expect(gameState("2027-01-10T05:00:00Z", at("2027-01-10T15:00:00Z"))).toBeNull();
    expect(gameState(null, at(SUNDAY_1PM_ET))).toBeNull();
  });

  it("is asked per team, so one week holds both answers", () => {
    const byTeam = new Map([
      ["BUF", { kickoffAt: "2026-12-25T21:30:00Z" }],
      ["PIT", { kickoffAt: "2026-12-27T18:00:00Z" }],
      ["WAS", { kickoffAt: "2026-12-27T01:00:00Z" }],
    ]);
    const now = at("2026-12-27T13:15:00Z");
    expect(teamGameState("BUF", byTeam, now)).toBe("over");
    expect(teamGameState("PIT", byTeam, now)).toBeNull();
    expect(teamGameState("WSH", byTeam, now)).toBe("over");
    expect(teamGameState(null, byTeam, now)).toBeNull();
    expect(startedTeams(byTeam, now)).toEqual(["BUF", "WAS"]);
  });
});
