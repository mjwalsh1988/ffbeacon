/**
 * LPI-T04: empty rosters, the playoff mode, the finished season and the live
 * week, through the whole engine.
 */

import { describe, expect, it } from "vitest";
import { computePowerPulse, liveWeekLineup } from "./engine";
import { fixtureLeague, fixturePowerPulseInput } from "./test-fixtures";
import { parseBracket } from "./playoffs";
import type { PlayerRow, ProjectionRow } from "./load";
import { PULSE_SLOT_ELIGIBILITY } from "./types";

/** The fixture's weeks 5 to 14 moved to 15 to 18, so the playoff weeks have projections. */
function playoffProjections(): ProjectionRow[] {
  return fixturePowerPulseInput()
    .projections.map((p) => ({ ...p, week: p.week + 10 }))
    .filter((p) => p.week <= 18);
}

function playoffInput(winners: unknown = null) {
  return fixturePowerPulseInput({
    currentWeek: 15,
    projections: playoffProjections(),
    schedule: [],
    league: fixtureLeague({
      playoffTeams: 2,
      playoffWeekStart: 15,
      winnersBracket: parseBracket(winners),
    }),
  });
}

describe("a roster with no players", () => {
  it("is not scored, ranked or seeded", () => {
    const input = fixturePowerPulseInput();
    input.rosters[0] = { ...input.rosters[0], playerSleeperIds: [], starterSleeperIds: [] };
    const out = computePowerPulse(input);
    expect(out.map((t) => t.sleeperRosterId).sort()).toEqual([2, 3, 4]);
    expect(out.map((t) => t.pulseRank).sort()).toEqual([1, 2, 3]);
  });
});

describe("the playoff mode", () => {
  it("scores a league whose regular season is over instead of giving up on it", () => {
    const out = computePowerPulse(playoffInput());
    expect(out).toHaveLength(4);
    // Every roster is 2-2, so points for seeds the field: rosters 4 and 3.
    const byId = new Map(out.map((t) => [t.sleeperRosterId, t]));
    expect(byId.get(4)!.playoffOdds).toBe(1);
    expect(byId.get(3)!.playoffOdds).toBe(1);
    expect(byId.get(1)!.playoffOdds).toBe(0);
    expect(byId.get(1)!.titleOdds).toBe(0);
    expect((byId.get(3)!.titleOdds ?? 0) + (byId.get(4)!.titleOdds ?? 0)).toBeCloseTo(1, 3);
    expect(byId.get(4)!.components.playoff).toEqual({
      phase: "playoffs",
      seed: 1,
      status: "alive",
      finalPlace: null,
    });
    expect(byId.get(1)!.components.playoff?.status).toBe("missed");
    // The projected record is the record: no regular season game is left.
    expect(byId.get(4)!.projectedWins).toBe(2);
    expect(byId.get(4)!.projectedLosses).toBe(2);
  });

  it("gives no team a strength of schedule once no game is left", () => {
    const out = computePowerPulse(playoffInput());
    for (const team of out) {
      expect(team.sosPoints).toBeNull();
      expect(team.sosRank).toBeNull();
      expect(team.drivers.some((d) => d.detail.startsWith("Opponents average"))).toBe(false);
    }
  });

  it("does not grade a bracket game as the schedule left", () => {
    const input = playoffInput();
    input.schedule = [
      {
        week: 15,
        opponents: new Map([
          [3, 4],
          [4, 3],
        ]),
        isFinal: false,
      },
    ];
    const out = computePowerPulse(input);
    // The preview still shows the game.
    expect(out.find((t) => t.sleeperRosterId === 3)!.weekly[0].opponentRosterId).toBe(4);
    for (const team of out) {
      expect(team.sosPoints).toBeNull();
      expect(team.sosRank).toBeNull();
      expect(team.drivers.some((d) => d.detail.startsWith("Opponents average"))).toBe(false);
    }
  });

  it("leaves an opponent with nothing projected out of the schedule average", () => {
    const input = fixturePowerPulseInput();
    const first = computePowerPulse(input).find((t) => t.sleeperRosterId === 1)!;
    const opponentId = first.weekly.find((w) => w.opponentRosterId !== null)!.opponentRosterId!;
    const empty = new Set(input.rosters.find((r) => r.sleeperRosterId === opponentId)!.playerSleeperIds);
    const emptyIds = new Set(
      [...input.players].filter(([sleeperId]) => empty.has(sleeperId)).map(([, p]) => p.playerId),
    );
    input.projections = input.projections.filter((p) => !emptyIds.has(p.playerId));

    const out = computePowerPulse(input);
    const team = out.find((t) => t.sleeperRosterId === 1)!;
    const meanOf = (id: number, week: number) =>
      out.find((t) => t.sleeperRosterId === id)!.weekly.find((w) => w.week === week)!.mean;
    const projected = team.weekly
      .filter((w) => w.opponentRosterId !== null)
      .map((w) => meanOf(w.opponentRosterId!, w.week));
    expect(projected).toContain(0);
    const counted = projected.filter((m) => m > 0);
    if (counted.length === 0) expect(team.sosPoints).toBeNull();
    else expect(team.sosPoints).toBeCloseTo(counted.reduce((a, b) => a + b, 0) / counted.length, 1);
  });

  it("reads the real champion and final order once the title game is played", () => {
    const out = computePowerPulse(
      playoffInput([{ m: 1, r: 1, p: 1, t1: 4, t2: 3, w: 3, l: 4 }]),
    );
    const byId = new Map(out.map((t) => [t.sleeperRosterId, t]));
    expect(byId.get(3)!.titleOdds).toBe(1);
    expect(byId.get(4)!.titleOdds).toBe(0);
    expect(byId.get(3)!.components.playoff).toMatchObject({ phase: "complete", status: "champion", finalPlace: 1 });
    expect(byId.get(4)!.components.playoff).toMatchObject({ status: "eliminated", finalPlace: 2 });
    expect(byId.get(2)!.components.playoff?.finalPlace).toBe(3);
  });

  it("carries no playoff state in a chopped league", () => {
    const out = computePowerPulse(fixturePowerPulseInput({ league: fixtureLeague({ chopped: true }) }));
    expect(out.every((t) => t.components.playoff === undefined)).toBe(true);
  });
});

describe("a two-week final with leg 1 played", () => {
  type Results = [number, { week: number; points: number }[]][];
  const run = (currentWeek: number, results: Results) =>
    new Map(
      computePowerPulse({
        ...playoffInput(),
        currentWeek,
        results: new Map(results),
        league: fixtureLeague({ playoffTeams: 2, playoffWeekStart: 15, playoffRoundType: 1 }),
      }).map((t) => [t.sleeperRosterId, t]),
    );
  const legOne = (rosterId: number, points: number): Results[number] => [
    rosterId,
    [{ week: 15, points }],
  ];

  it("starts from the real scores, so a big lead moves the title odds", () => {
    // Rosters 4 and 3 are the field. Roster 3 leads by 140 after week 15.
    const before = run(16, []);
    const after = run(16, [legOne(3, 200), legOne(4, 60)]);
    expect(after.get(3)!.titleOdds!).toBeGreaterThan(before.get(3)!.titleOdds! + 0.2);
    expect(after.get(3)!.titleOdds).toBeGreaterThan(0.95);
    // The played week is not part of the points per week average.
    expect(after.get(3)!.expectedPointsPerWeek).toBe(before.get(3)!.expectedPointsPerWeek);
  });

  it("changes nothing before a leg of the round is played", () => {
    const plain = run(15, []);
    // A regular season week, and the week still being played.
    const other = run(15, [
      [3, [{ week: 14, points: 200 }]],
      [4, [{ week: 15, points: 60 }]],
    ]);
    for (const id of [3, 4]) {
      expect(other.get(id)!.titleOdds).toBe(plain.get(id)!.titleOdds);
    }
  });

  it("draws a missing leg 1 score from the average and counts a real 0 as 0", () => {
    // The loader leaves a score Sleeper never gave out of the results.
    const missing = run(16, [legOne(4, 120)]);
    const realZero = run(16, [legOne(4, 120), legOne(3, 0)]);
    expect(realZero.get(3)!.titleOdds!).toBeLessThan(missing.get(3)!.titleOdds!);
  });
});

describe("two weeks every round, semifinals settled", () => {
  it("lets the stored bracket beat the scores and reads the final's played leg", () => {
    // Rosters 4 and 3 won their semifinals. Week 17 is leg 1 of the final.
    const winners = [
      { m: 1, r: 1, t1: 4, t2: 1, w: 4, l: 1 },
      { m: 2, r: 1, t1: 3, t2: 2, w: 3, l: 2 },
      { m: 3, r: 2, p: 1, t1: 4, t2: 3, w: null, l: null, t1_from: { w: 1 }, t2_from: { w: 2 } },
    ];
    const out = computePowerPulse({
      ...playoffInput(),
      currentWeek: 18,
      results: new Map([
        [1, [{ week: 15, points: 500 }, { week: 16, points: 500 }]],
        [3, [{ week: 17, points: 300 }]],
        [4, [{ week: 17, points: 60 }]],
      ]),
      league: fixtureLeague({
        playoffTeams: 4,
        playoffWeekStart: 15,
        playoffRoundType: 2,
        winnersBracket: parseBracket(winners),
      }),
    });
    const byId = new Map(out.map((t) => [t.sleeperRosterId, t]));
    expect(byId.get(1)!.titleOdds).toBe(0);
    expect(byId.get(3)!.titleOdds!).toBeGreaterThan(0.95);
  });
});

describe("a chopped league and a played playoff week", () => {
  it("is unchanged by a final score in a playoff-numbered week", () => {
    const run = (results: [number, { week: number; points: number }[]][]) =>
      computePowerPulse({
        ...playoffInput(),
        currentWeek: 16,
        results: new Map(results),
        league: fixtureLeague({ chopped: true }),
      });
    const strip = (rows: ReturnType<typeof run>) =>
      rows.map((t) => ({ id: t.sleeperRosterId, weekly: t.weekly, points: t.expectedPointsPerWeek, title: t.titleOdds }));
    expect(strip(run([[3, [{ week: 15, points: 200 }]]]))).toEqual(strip(run([])));
  });
});

describe("the live week", () => {
  it("counts the points a finished lineup scored, with no spread left", () => {
    const input = fixturePowerPulseInput({
      live: {
        week: 5,
        // Every fixture player is on BUF, so the whole lineup is locked.
        startedTeams: new Set(["BUF"]),
        finishedTeams: new Set(["BUF"]),
        rosters: new Map([
          [
            1,
            {
              starters: ["s-1-QB", "s-1-RB", "s-1-WR", "s-1-TE"],
              points: new Map([
                ["s-1-QB", 30],
                ["s-1-RB", 25],
                ["s-1-WR", 20],
                ["s-1-TE", 25],
              ]),
            },
          ],
        ]),
      },
    });
    const out = computePowerPulse(input);
    const week5 = out.find((t) => t.sleeperRosterId === 1)!.weekly.find((w) => w.week === 5)!;
    expect(week5.mean).toBe(100);
    expect(week5.sigma).toBe(0);
    // A roster with no live row is projected as before.
    const before = computePowerPulse(fixturePowerPulseInput());
    const other = (rows: typeof out) =>
      rows.find((t) => t.sleeperRosterId === 2)!.weekly.find((w) => w.week === 5)!.mean;
    expect(other(out)).toBe(other(before));
  });

  it("projects only the open slots, from players whose game is still to come", () => {
    const player = (sleeperId: string, position: PlayerRow["position"], team: string): PlayerRow => ({
      playerId: `p-${sleeperId}`,
      sleeperId,
      name: sleeperId,
      position,
      team,
      injuryStatus: null,
      depthOrder: 1,
    });
    const players = new Map<string, PlayerRow>([
      ["qb", player("qb", "QB", "KC")],
      ["rb1", player("rb1", "RB", "BUF")],
      ["rb2", player("rb2", "RB", "BUF")],
      ["rb3", player("rb3", "RB", "KC")],
    ]);
    const result = liveWeekLineup({
      live: {
        week: 9,
        startedTeams: new Set(["KC"]),
        finishedTeams: new Set(["KC"]),
        rosters: new Map([[1, { starters: ["qb", "rb1"], points: new Map([["qb", 22]]) }]]),
      },
      week: 9,
      rosterId: 1,
      rosterPositions: ["QB", "RB", "BN", "BN"],
      slotMap: PULSE_SLOT_ELIGIBILITY,
      players,
      candidates: [
        { playerId: "p-qb", position: "QB", points: 18, sigma: 6 },
        { playerId: "p-rb1", position: "RB", points: 10, sigma: 4 },
        { playerId: "p-rb2", position: "RB", points: 14, sigma: 3 },
        // Benched, and his game has started: he cannot be moved in.
        { playerId: "p-rb3", position: "RB", points: 30, sigma: 5 },
      ],
      realism: 1,
    });
    // The QB's 22 scored, plus the best unplayed RB (rb2, 14) in the open slot.
    expect(result).toEqual({ mean: 36, sigma: 3 });
  });

  describe("a starter whose game is still going", () => {
    const back: PlayerRow = {
      playerId: "p-rb",
      sleeperId: "rb",
      name: "Back",
      position: "RB",
      team: "KC",
      injuryStatus: null,
      depthOrder: 1,
    };
    const run = (scored: number, finished: boolean, realism = 1) =>
      liveWeekLineup({
        live: {
          week: 9,
          startedTeams: new Set(["KC"]),
          finishedTeams: new Set(finished ? ["KC"] : []),
          rosters: new Map([[1, { starters: ["rb"], points: new Map([["rb", scored]]) }]]),
        },
        week: 9,
        rosterId: 1,
        rosterPositions: ["RB"],
        slotMap: PULSE_SLOT_ELIGIBILITY,
        players: new Map([["rb", back]]),
        candidates: [{ playerId: "p-rb", position: "RB", points: 16, sigma: 8 }],
        realism,
      });

    it("keeps his whole projection at kickoff", () => {
      expect(run(0, false)).toEqual({ mean: 16, sigma: 8 });
    });

    it("keeps what is left of it, with less spread, as he scores", () => {
      // 12 of 16 scored: a quarter is left, so half the spread.
      expect(run(12, false)).toEqual({ mean: 16, sigma: 4 });
    });

    it("adds nothing once he has passed his projection or his game is over", () => {
      expect(run(20, false)).toEqual({ mean: 20, sigma: 0 });
      expect(run(12, true)).toEqual({ mean: 12, sigma: 0 });
    });

    it("is not discounted for lineup choices already made", () => {
      expect(run(4, false, 0.9)!.mean).toBe(16);
    });
  });

  it("gives 100% and 0% to two finished lineups, and 50% each to a tie", () => {
    const chances = (secondQb: number) => {
      const lineup = (n: number, qb: number) => ({
        starters: [`s-${n}-QB`, `s-${n}-RB`, `s-${n}-WR`, `s-${n}-TE`],
        points: new Map([[`s-${n}-QB`, qb]]),
      });
      const out = computePowerPulse(
        fixturePowerPulseInput({
          live: {
            week: 5,
            startedTeams: new Set(["BUF"]),
            finishedTeams: new Set(["BUF"]),
            rosters: new Map([
              [1, lineup(1, 30)],
              [2, lineup(2, secondQb)],
            ]),
          },
        }),
      );
      return [1, 2].map(
        (id) =>
          out.find((t) => t.sleeperRosterId === id)!.weekly.find((w) => w.week === 5)!.winProb,
      );
    };
    expect(chances(20)).toEqual([1, 0]);
    expect(chances(30)).toEqual([0.5, 0.5]);
  });

  it("does nothing for another week or a roster with no live row", () => {
    const base = {
      week: 9,
      rosterId: 1,
      rosterPositions: ["QB"],
      slotMap: PULSE_SLOT_ELIGIBILITY,
      players: new Map<string, PlayerRow>(),
      candidates: [],
      realism: 1,
    };
    const live = { week: 8, startedTeams: new Set(["KC"]), finishedTeams: new Set<string>(), rosters: new Map() };
    expect(liveWeekLineup({ ...base, live })).toBeNull();
    expect(liveWeekLineup({ ...base, live: { ...live, week: 9 } })).toBeNull();
    expect(liveWeekLineup({ ...base, live: null })).toBeNull();
  });
});
