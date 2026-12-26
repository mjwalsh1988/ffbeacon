import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { priceableWeeks } from "./load";

const league = { playoffWeekStart: 15, playoffTeams: 6, playoffRoundType: 0 };
const played = [{ week: 14, isFinal: true }];
const weeks = (over: Partial<Parameters<typeof priceableWeeks>[0]> = {}) =>
  priceableWeeks({ league, schedule: played, currentWeek: 16, teamCount: 12, ...over });

describe("priceableWeeks", () => {
  it("keeps the unplayed regular season weeks while there are any", () => {
    expect(weeks({ currentWeek: 14, schedule: [{ week: 14, isFinal: false }] })).toEqual([14]);
  });

  it("gives a team still alive the playoff weeks left in its own bracket", () => {
    expect(weeks()).toEqual([16, 17]);
    expect(weeks({ league: { ...league, playoffWeekStart: 16, playoffTeams: 4 } })).toEqual([16, 17]);
  });

  it("gives nothing to a team that is out, a chopped league or a finished season", () => {
    expect(weeks({ seasonDone: true })).toEqual([]);
    expect(weeks({ league: { ...league, chopped: true } })).toEqual([]);
    expect(weeks({ seasonComplete: true })).toEqual([]);
    expect(weeks({ currentWeek: 19 })).toEqual([]);
  });

  it("does not jump to the playoffs when no schedule is stored", () => {
    expect(weeks({ currentWeek: 1, schedule: [] })).toEqual([]);
  });
});

describe("priceableWeeks, a league with no playoffs", () => {
  const open = { ...league, hasPlayoffs: false };
  const stored = [14, 15, 16, 17, 18].map((week) => ({ week, isFinal: false }));
  const left = (currentWeek: number) => weeks({ league: open, schedule: stored, currentWeek });

  it("prices every stored week left, mid-season, in the last one, and none after", () => {
    expect(left(14)).toEqual([14, 15, 16, 17, 18]);
    expect(left(18)).toEqual([18]);
    expect(left(19)).toEqual([]);
  });
});

describe("priceableWeeks, a hole in the stored schedule", () => {
  it("is not read as the playoffs", () => {
    expect(weeks({ currentWeek: 4, schedule: [{ week: 3, isFinal: true }] })).toEqual([]);
  });
});
