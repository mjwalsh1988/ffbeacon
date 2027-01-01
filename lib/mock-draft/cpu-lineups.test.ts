/**
 * The bench a computer team builds, and lineups that are not the usual one (plan 21.4
 * items 15 and 16). Fixed rooms on the made up pool. The same counts on the live
 * players are the bench and lineups parts of scripts/mock-draft-cpu-sim.ts.
 */

import { describe, expect, it, vi } from "vitest";
import { chooseCpuPick, maxOutFor } from "./cpu";
import { CPU_MODES } from "./cpu-modes";
import { DEFAULT_CPU_WEIGHTS } from "./cpu-weights";
import { dynastyDefaultLineup } from "./kinds/dynasty-startup";
import { buildTeamRoster } from "./roster";
import { rosterShape } from "./roster-shape";
import { lineupProblem } from "./settings";
import { buildSyntheticPool, simulateDraft, syntheticFormat } from "./test-fixtures";
import type { LineupSlots, PlayerEntry, PoolEntry, RoomPick } from "./types";

// Whole drafts take a few seconds each on a busy computer.
vi.setConfig({ testTimeout: 60_000 });

const MODES = CPU_MODES.slice(0, 3).map((mode) => mode.slug);
const TEAMS = 12;
const mean = (list: readonly number[]) => list.reduce((a, b) => a + b, 0) / list.length;

interface Setup {
  superflex?: boolean;
  tePremium?: boolean;
  rounds?: number;
  rookieRounds?: number;
  change?: Partial<LineupSlots>;
}

function draft(id: string, setup: Setup, modeFor: (seat: number) => string) {
  const { superflex = false, tePremium = false, rounds = 20, rookieRounds = 0, change = {} } = setup;
  const lineup = { ...dynastyDefaultLineup({ isSuperflex: superflex }), ...change };
  const pool = buildSyntheticPool({ superflex, rookieRounds, kickersAndDefenses: lineup.K + lineup.DEF > 0 });
  const picks = simulateDraft({
    roomId: id, pool, rounds, lineup, format: syntheticFormat(superflex, tePremium), planForSeat: modeFor,
  });
  const ranks = new Map<string, number>();
  const seen = new Map<string, number>();
  for (const entry of pool) {
    if (entry.kind !== "player") continue;
    seen.set(entry.position, (seen.get(entry.position) ?? 0) + 1);
    ranks.set(entry.entryId, seen.get(entry.position)!);
  }
  const teams = Array.from({ length: TEAMS }, (_, i) => picks.filter((pick) => pick.seat === i + 1));
  return { lineup, picks, teams, ranks, pool };
}
const at = (team: readonly RoomPick[], position: string) =>
  team.filter((pick) => pick.kind === "player" && pick.position === position);

describe("the bench", () => {
  const setups: (Setup & { name: string })[] = [
    { name: "one quarterback, 20 rounds" },
    { name: "one quarterback, 25 rounds with rookie picks", rounds: 25, rookieRounds: 4 },
    { name: "tight end premium, 25 rounds", rounds: 25, tePremium: true },
    { name: "superflex, 20 rounds", superflex: true },
    { name: "superflex, 25 rounds", superflex: true, rounds: 25 },
  ];

  it.each(setups)("has a normal shape in every mode: $name", (setup) => {
    let teams = 0;
    let runs = 0;
    MODES.forEach((mode, m) => {
      for (let i = 0; i < 2; i += 1) {
        const { teams: drafted, pool } = draft(`bench-${m}-${i}`, setup, () => mode);
        const byId = new Map(pool.map((entry) => [entry.entryId, entry]));
        for (const team of drafted) {
          teams += 1;
          const [qb, rb, wr, te] = ["QB", "RB", "WR", "TE"].map((position) => at(team, position).length);
          expect(qb).toBeLessThanOrEqual(setup.superflex ? 4 : 3);
          expect(te).toBeLessThanOrEqual(3);
          expect(rb).toBeGreaterThanOrEqual(4);
          expect(wr).toBeGreaterThanOrEqual(4);
          expect(Math.max(rb, wr)).toBeLessThanOrEqual(2 * Math.min(rb, wr));
          // Two in a row at quarterback or tight end once a starter and a backup are held,
          // when he had not fallen two rounds.
          for (const [position, starters] of [["QB", setup.superflex ? 2 : 1], ["TE", 1]] as const) {
            const held = at(team, position);
            for (let n = starters + 1; n < held.length; n += 1) {
              const entry = byId.get(held[n].entryId) as PlayerEntry;
              const fell = held[n].pickNo - Math.max(entry.overallRank, entry.adp ?? 0) >= 2 * TEAMS;
              if (held[n].round - held[n - 1].round === 1 && !fell) runs += 1;
            }
          }
        }
      }
    });
    expect(teams).toBe(72);
    expect(runs).toBeLessThanOrEqual(2);
  });

  it.each(MODES)("never lets %s add a bench receiver past two for each back, or the reverse", (plan) => {
    const pool = buildSyntheticPool();
    const weighed = (counts: Record<string, number>) => {
      const mine = Object.entries(counts).flatMap(([position, count]) =>
        pool.filter((entry): entry is PlayerEntry => entry.kind === "player" && entry.position === position).slice(0, count),
      );
      const picks = mine.map((player, i) => ({
        kind: "player", entryId: player.entryId, position: player.position, nflTeam: null, seat: 1, pickNo: i + 1, round: i + 1,
      })) as RoomPick[];
      const { candidates } = chooseCpuPick({
        roomId: "ratio", pickNo: 133, seat: 1, pool, picks, plan, weights: DEFAULT_CPU_WEIGHTS, format: syntheticFormat(false),
        settings: { teams: TEAMS, rounds: 25, lineup: dynastyDefaultLineup({ isSuperflex: false }) },
      })!.explanation;
      return new Set(candidates.map(({ entry }) => (entry.kind === "player" ? entry.position : "pick")));
    };
    expect(weighed({ QB: 1, TE: 1, RB: 3, WR: 6 })).not.toContain("WR");
    expect(weighed({ QB: 1, TE: 1, RB: 4, WR: 6 })).toContain("WR");
    expect(weighed({ QB: 1, TE: 1, RB: 6, WR: 3 })).not.toContain("RB");
  });

  it("marks down a bench tight end right after another, unless he fell two rounds past his price", () => {
    const pool = buildSyntheticPool();
    const lineup = dynastyDefaultLineup({ isSuperflex: false });
    const tightEnds = pool.filter((entry): entry is PlayerEntry => entry.kind === "player" && entry.position === "TE");
    const third = { ...tightEnds[8], adp: null };
    const best = (position: string, count: number) =>
      pool.filter((entry): entry is PlayerEntry => entry.kind === "player" && entry.position === position).slice(0, count);
    // A full lineup, so a third tight end can only sit.
    const starters = [...best("QB", 1), ...best("RB", 3), ...best("WR", 4)];
    const mine = [...starters, tightEnds[0], tightEnds[1]];
    const worth = (rank: number, latest: "TE" | "WR") => {
      const entry = { ...third, overallRank: rank };
      // Only the last 20 players are left beside him, so he is always weighed up.
      const last = pool.filter((other): other is PlayerEntry => other.kind === "player").slice(-20);
      const board = pool.flatMap((other) =>
        other.entryId === third.entryId ? [entry] : ([...last, ...mine] as PoolEntry[]).includes(other) ? [other] : [],
      );
      const pickOf = (player: PlayerEntry, pickNo: number) =>
        ({ kind: "player", entryId: player.entryId, position: player.position, nflTeam: null, seat: 1, pickNo, round: pickNo }) as RoomPick;
      const order = latest === "TE" ? mine : [tightEnds[0], tightEnds[1], ...starters];
      const choice = chooseCpuPick({
        roomId: "run", pickNo: 121, seat: 1, pool: board, picks: order.map((player, i) => pickOf(player, i + 1)),
        settings: { teams: TEAMS, rounds: 25, lineup }, format: syntheticFormat(false), weights: DEFAULT_CPU_WEIGHTS,
        plan: MODES[0],
      })!;
      return choice.explanation.candidates.find((candidate) => candidate.entry.entryId === third.entryId)?.planValue ?? 0;
    };
    // Two in a row before him, and the same position again: a half, three times.
    expect(worth(98, "TE") / worth(98, "WR")).toBeCloseTo(1 / 8);
    expect(worth(97, "TE")).toBeCloseTo(worth(97, "WR"));
  });
});

describe("a spare quarterback or tight end", () => {
  // Written out: two rounds past both his rank and his ADP.
  const FELL = 24;

  it.each([false, true])("waits for the full lineup unless he fell two rounds: superflex %s", (superflex) => {
    let early = 0;
    for (let i = 0; i < 24; i += 1) {
      const { teams, lineup, pool } = draft(`spare-${i}`, { superflex }, (seat) => MODES[(seat + i) % 3]);
      const byId = new Map(pool.map((entry) => [entry.entryId, entry]));
      for (const team of teams) {
        team.forEach((pick, n) => {
          if (pick.kind !== "player" || (pick.position !== "QB" && pick.position !== "TE")) return;
          const spots = pick.position === "QB" ? lineup.QB + lineup.SUPER_FLEX : lineup.TE;
          if (at(team.slice(0, n), pick.position).length < spots) return;
          if (pick.position === "TE" && pick.pickNo <= 72) early += 1;
          const open = buildTeamRoster(lineup, team.slice(0, n)).openStarterCount;
          const entry = byId.get(pick.entryId) as PlayerEntry;
          if (open > 0) expect(pick.pickNo - Math.max(entry.overallRank, entry.adp ?? 0)).toBeGreaterThanOrEqual(FELL);
        });
      }
    }
    // Second tight ends by pick 72, a draft.
    expect(early / 24).toBeLessThanOrEqual(0.3);
  });
});

describe("the best tight end on a team", () => {
  it.each([
    { name: "one spot", change: {}, line: 14, most: 0.08 },
    { name: "two spots", change: { TE: 2 }, line: 18, most: 0.13 },
    { name: "two spots and premium", change: { TE: 2 }, line: 18, most: 0.13, superflex: true, tePremium: true },
  ])("is rarely a poor one: $name", ({ change, line, most, superflex = false, tePremium = false }) => {
    let poor = 0;
    for (let i = 0; i < 24; i += 1) {
      const { teams, ranks } = draft(`best-${i}`, { change, superflex, tePremium }, (seat) => MODES[(seat + i) % 3]);
      for (const team of teams) {
        if (Math.min(...at(team, "TE").map((pick) => ranks.get(pick.entryId)!)) > line) poor += 1;
      }
    }
    expect(poor / (24 * TEAMS)).toBeLessThanOrEqual(most);
  });
});

describe("a kicker, a defense and rookie picks", () => {
  it.each([
    { superflex: false, tePremium: false },
    { superflex: true, tePremium: false },
    { superflex: false, tePremium: true },
    { superflex: true, tePremium: true },
  ])("still leave every team 4 backs and 4 receivers: superflex $superflex, premium $tePremium", (format) => {
    for (let i = 0; i < 6; i += 1) {
      const setup = { ...format, rookieRounds: 4, change: { K: 1, DEF: 1 } };
      const { teams, lineup } = draft(`late-${i}`, setup, (seat) => MODES[(seat + i) % 3]);
      for (const team of teams) {
        expect(buildTeamRoster(lineup, team).openStarterCount).toBe(0);
        expect(at(team, "RB").length).toBeGreaterThanOrEqual(4);
        expect(at(team, "WR").length).toBeGreaterThanOrEqual(4);
      }
    }
  });
});

describe("what depends on the kind of draft", () => {
  const { rules } = DEFAULT_CPU_WEIGHTS;
  const shape = (more: Partial<typeof rules>, players = 20) =>
    rosterShape({
      lineup: dynastyDefaultLineup({ isSuperflex: false }), players, isSuperflex: false, isTePremium: false, teams: TEAMS,
      roster: CPU_MODES[0].profile.roster, rules: { ...rules, ...more }, maxFor: () => 15,
    });

  it("moves how deep a roster must be for one more player", () => {
    expect(shape({ deepRoster: 18 }).TE.target).toBe(shape({}).TE.target + 1);
    expect(shape({ veryDeepRoster: 18 }).QB.cap).toBe(shape({}).QB.cap + 1);
    expect(shape({ veryDeepRoster: 18, teamsForThirdQb: 14 }).QB.cap).toBe(shape({}).QB.cap);
    expect(shape({ wideSpares: 4 }).wideFloor).toBe(shape({}).wideFloor + 2);
    expect(shape({ wideFloorFrom: 21 }).wideFloor).toBe(0);
  });

  it("moves how many hurt players a long draft allows", () => {
    expect(maxOutFor({ early: 1, total: 2 }, 30, rules)).toBe(4);
    expect(maxOutFor({ early: 1, total: 2 }, 30, { ...rules, stashFromRound: 25 })).toBe(3);
    expect(maxOutFor({ early: 1, total: 2 }, 30, { ...rules, stashEvery: 2 })).toBe(7);
  });
});

describe("unusual lineups", () => {
  const cases: (Setup & { name: string })[] = [
    { name: "two tight ends", change: { TE: 2 } },
    { name: "tight end premium with two tight ends", tePremium: true, change: { TE: 2 } },
    { name: "three flex", change: { FLEX: 3 } },
    { name: "two quarterbacks", change: { QB: 2 } },
    { name: "kicker and defense", change: { K: 1, DEF: 1 } },
    { name: "three tight ends, no flex", change: { TE: 3, FLEX: 0 } },
    { name: "superflex, 30 rounds", superflex: true, rounds: 30 },
  ];

  it.each(cases)("every team fills the lineup with decent starters: $name", (setup) => {
    for (let i = 0; i < 2; i += 1) {
      const { lineup, teams, ranks } = draft(`lineup-${i}`, setup, (seat) => MODES[(seat + i) % 3]);
      let spots = 0;
      let decent = 0;
      for (const team of teams) {
        expect(buildTeamRoster(lineup, team).openStarterCount).toBe(0);
        for (const [position, need] of [["QB", lineup.QB + lineup.SUPER_FLEX], ["RB", lineup.RB], ["WR", lineup.WR], ["TE", lineup.TE]] as const) {
          const best = at(team, position).map((pick) => ranks.get(pick.entryId)!).sort((a, b) => a - b);
          expect(best.length).toBeGreaterThanOrEqual(need);
          // Decent is inside the top teams x spots x 1.5 at the position.
          spots += 1;
          if (best[need - 1] <= TEAMS * need * 1.5) decent += 1;
        }
        for (const position of ["K", "DEF"] as const) {
          expect(at(team, position)).toHaveLength(lineup[position]);
          for (const pick of at(team, position)) expect(pick.round).toBeGreaterThanOrEqual(19);
        }
      }
      expect(decent / spots).toBeGreaterThanOrEqual(0.9);
    }
  });

  it("takes tight ends sooner when the lineup starts two", () => {
    const by = (change: Partial<LineupSlots>, pickNo: number) =>
      mean(
        Array.from({ length: 24 }, (_, i) => {
          const { picks } = draft(`tight-${i}`, { change }, (seat) => MODES[(seat + i) % 3]);
          return picks.filter((pick) => pick.pickNo <= pickNo && pick.kind === "player" && pick.position === "TE").length;
        }),
      );
    // Most of the gap opens by round 8. Third tight ends wait for the full lineup, so it holds
    // in the middle rounds and grows again after. Measured over 200 drafts: 2.46, 1.51 and
    // 4.39 more. A group of 24 like this one is off by 0.15 to 0.25, and each bound is at
    // least 0.45 under its figure.
    expect(by({ TE: 2 }, 96)).toBeGreaterThan(by({}, 96) + 2);
    expect(by({ TE: 2 }, 144)).toBeGreaterThan(by({}, 144) + 1);
    expect(by({ TE: 2 }, 168)).toBeGreaterThan(by({}, 168) + 3.5);
  });

  it("cannot be one with more kicker and defense spots than late rounds, which the settings refuse", () => {
    const lineup = { ...dynastyDefaultLineup({ isSuperflex: true }), K: 1, DEF: 1 };
    const pool = buildSyntheticPool({ kickersAndDefenses: true });
    const openAfter = (kickerDefenseFinalRounds: number) => {
      const weights = { ...DEFAULT_CPU_WEIGHTS, kickerDefenseFinalRounds };
      const picks = simulateDraft({ roomId: "late-two", pool, lineup, format: syntheticFormat(true), weights });
      const open = Array.from({ length: TEAMS }, (_, i) => buildTeamRoster(lineup, picks.filter((pick) => pick.seat === i + 1)).openStarterCount);
      return { refused: lineupProblem(lineup, 20, true, weights) !== null, open };
    };
    // The start checks this again (start-room.ts), because the admin can lower the number.
    expect(openAfter(1)).toEqual({ refused: true, open: Array(TEAMS).fill(1) });
    expect(openAfter(2)).toEqual({ refused: false, open: Array(TEAMS).fill(0) });
  });

  it("raises each position's numbers with its starting spots, and none with another's", () => {
    const usual = dynastyDefaultLineup({ isSuperflex: false });
    const shape = (change: Partial<LineupSlots>, more: { players?: number; teams?: number; isTePremium?: boolean } = {}) =>
      rosterShape({
        lineup: { ...usual, ...change }, players: 20, isSuperflex: false, isTePremium: false, teams: TEAMS,
        roster: CPU_MODES[0].profile.roster, rules: DEFAULT_CPU_WEIGHTS.rules, maxFor: () => 15, ...more,
      });
    expect(shape({ TE: 2 }).TE.target).toBe(shape({}).TE.target + 1);
    expect(shape({ TE: 2 }).TE.floor).toBe(shape({}).TE.floor + 1);
    // Backs and receivers cover their spots, the flex spots and two more.
    expect(shape({}).wideFloor).toBe(9);
    expect(shape({ FLEX: 3 }).wideFloor).toBe(10);
    expect(shape({ TE: 2 }).QB).toEqual(shape({}).QB);
    expect(shape({ WR: 5 }).WR.target).toBeGreaterThan(shape({}).WR.target);
    expect(shape({}, { isTePremium: true }).TE.target).toBe(shape({}).TE.target + 1);
    expect(shape({}, { players: 30, teams: 8 }).QB.cap).toBeLessThan(shape({}, { players: 30 }).QB.cap + 1);
  });
});

describe("required starters as the good ones run out", () => {
  const cases: (Setup & { name: string; latest: number })[] = [
    { name: "usual lineup", latest: 11 },
    { name: "two tight ends", change: { TE: 2 }, latest: 12 },
    { name: "two tight ends with premium", change: { TE: 2 }, tePremium: true, latest: 12 },
    { name: "two quarterbacks", change: { QB: 2 }, latest: 12 },
    { name: "superflex", superflex: true, latest: 11 },
  ];

  it.each(cases)("nobody waits for a first starter or hoards: $name", (setup) => {
    for (let i = 0; i < 6; i += 1) {
      const { lineup, teams, picks } = draft(`need-${i}`, setup, (seat) => MODES[(seat + i) % 3]);
      for (const position of ["QB", "RB", "WR", "TE"]) {
        for (const team of teams) expect(at(team, position)[0].round).toBeLessThanOrEqual(setup.latest);
      }
      for (const [position, spots] of [["QB", lineup.QB + lineup.SUPER_FLEX], ["TE", lineup.TE]] as const) {
        const held = Array<number>(TEAMS).fill(0);
        for (const pick of picks) {
          if (pick.kind !== "player" || pick.position !== position) continue;
          held[pick.seat - 1] += 1;
          // Two spares only once every team has somebody.
          if (held[pick.seat - 1] >= spots + 2) expect(Math.min(...held)).toBeGreaterThan(0);
        }
      }
    }
  });
});

describe("how teams differ", () => {
  const shape = (isSuperflex: boolean, leans?: Record<"QB" | "RB" | "WR" | "TE", number>, change: Partial<LineupSlots> = {}) =>
    rosterShape({
      lineup: { ...dynastyDefaultLineup({ isSuperflex }), ...change }, players: 20, isSuperflex, isTePremium: false, teams: TEAMS,
      roster: CPU_MODES[0].profile.roster, rules: DEFAULT_CPU_WEIGHTS.rules, leans, maxFor: () => 15,
    });
  const lean = (QB: number, TE: number) => ({ QB, TE, RB: 0, WR: 0 });

  it("gives a team that likes a position one more spare there, and one that does not one fewer", () => {
    expect(shape(false, lean(0, 0.1))).toEqual(shape(false));
    expect(shape(false, lean(0, 0.4)).TE.target).toBe(shape(false).TE.target + 1);
    expect(shape(false, lean(0, -0.4)).TE.target).toBe(shape(false).TE.target - 1);
    expect(shape(true, lean(0.4, 0)).QB.target).toBe(shape(true).QB.target + 1);
  });

  it("keeps the usual quarterbacks in a one quarterback league, and the usual tight ends where two start", () => {
    expect(shape(false, lean(0.4, 0)).QB).toEqual(shape(false).QB);
    expect(shape(false, lean(-0.4, 0)).QB).toEqual(shape(false).QB);
    expect(shape(false, lean(0, -0.4), { TE: 2 })).toEqual(shape(false, undefined, { TE: 2 }));
  });

  it("leaves a room with several roster shapes", () => {
    for (let i = 0; i < 4; i += 1) {
      const { teams } = draft(`shapes-${i}`, {}, (seat) => MODES[(seat + i) % 3]);
      const shapes = new Set(teams.map((team) => ["QB", "RB", "WR", "TE"].map((position) => at(team, position).length).join("-")));
      expect(shapes.size).toBeGreaterThanOrEqual(3);
    }
  });
});
