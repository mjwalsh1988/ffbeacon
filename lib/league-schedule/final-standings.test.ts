import { describe, expect, it } from "vitest";
import { bracketRanges } from "@/lib/power-pulse/bracket-places";
import { parseBracket, playoffStates } from "@/lib/power-pulse/playoffs";
import type { SleeperBracketMatch } from "@/lib/sleeper";
import {
  buildFinalStandings,
  overviewStandingsView,
  showsStandings,
  type StandingsInput,
  type StandingsTeam,
} from "./final-standings";

type Link = { w?: number; l?: number } | null;
type Game = SleeperBracketMatch;

const G = (
  m: number,
  r: number,
  p: number,
  t1: number | null = null,
  t2: number | null = null,
  t1_from: Link = null,
  t2_from: Link = null,
): Game => ({ m, r, ...(p ? { p } : {}), t1, t2, w: null, l: null, t1_from, t2_from });
const W = (w: number) => ({ w });
const L = (l: number) => ({ l });

type Shape = {
  size: number;
  games: () => Game[];
  /** Reseeded: the round two games the round one winners go to. */
  reseed?: number[];
};

const eight = (fixed: boolean): Game[] => [
  G(1, 1, 0, 1, 8),
  G(2, 1, 0, 4, 5),
  G(3, 1, 0, 2, 7),
  G(4, 1, 0, 3, 6),
  ...(fixed
    ? [
        G(5, 2, 0, null, null, W(1), W(2)),
        G(6, 2, 0, null, null, W(3), W(4)),
        G(7, 2, 0, null, null, L(1), L(2)),
        G(8, 2, 0, null, null, L(3), L(4)),
      ]
    : [G(5, 2, 0), G(6, 2, 0), G(7, 2, 0), G(8, 2, 0)]),
  G(9, 3, 1, null, null, W(5), W(6)),
  G(10, 3, 3, null, null, L(5), L(6)),
  G(11, 3, 5, null, null, W(7), W(8)),
  G(12, 3, 7, null, null, L(7), L(8)),
];

const five = (fixed: boolean): Game[] => [
  G(1, 1, 0, 4, 5),
  G(2, 2, 0, 1, null, null, fixed ? W(1) : null),
  G(3, 2, 0, 2, 3),
  G(4, 3, 1, null, null, W(2), W(3)),
  G(5, 3, 3, null, null, L(2), L(3)),
];

const six = (fixed: boolean): Game[] => [
  G(1, 1, 0, 4, 5),
  G(2, 1, 0, 3, 6),
  G(3, 2, 0, 1, null, null, fixed ? W(1) : null),
  G(4, 2, 0, 2, null, null, fixed ? W(2) : null),
  G(5, 2, 5, null, null, fixed ? L(1) : null, fixed ? L(2) : null),
  G(6, 3, 1, null, null, W(3), W(4)),
  G(7, 3, 3, null, null, L(3), L(4)),
];

const seven = (fixed: boolean): Game[] => [
  G(1, 1, 0, 4, 5),
  G(2, 1, 0, 2, 7),
  G(3, 1, 0, 3, 6),
  G(4, 2, 0, 1, null, null, fixed ? W(1) : null),
  G(5, 2, 0, null, null, fixed ? W(2) : null, fixed ? W(3) : null),
  G(6, 2, 0, null, null, fixed ? L(2) : null, fixed ? L(3) : null),
  G(7, 3, 1, null, null, W(4), W(5)),
  G(8, 3, 3, null, null, L(4), L(5)),
  G(9, 3, 5, null, null, fixed ? L(1) : null, W(6)),
];

const four = (): Game[] => [
  G(1, 1, 0, 1, 4),
  G(2, 1, 0, 2, 3),
  G(3, 2, 1, null, null, W(1), W(2)),
  G(4, 2, 3, null, null, L(1), L(2)),
];

const SHAPES: Record<string, Shape> = {
  two: { size: 2, games: () => [G(1, 1, 1, 1, 2)] },
  four: { size: 4, games: four },
  five: { size: 5, games: () => five(true) },
  fiveReseeded: { size: 5, games: () => five(false), reseed: [2, 3] },
  six: { size: 6, games: () => six(true) },
  sixReseeded: { size: 6, games: () => six(false), reseed: [3, 4] },
  seven: { size: 7, games: () => seven(true) },
  sevenReseeded: { size: 7, games: () => seven(false), reseed: [4, 5] },
  eight: { size: 8, games: () => eight(true) },
  eightReseeded: { size: 8, games: () => eight(false), reseed: [5, 6] },
};

function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Play a bracket out, one game at a time. `after` is called with the games as
 * they stand after every result and after every round is filled in.
 */
function play(shape: Shape, pickT1: () => boolean, after: (games: Game[]) => void): Game[] {
  const games = shape.games();
  after(games);
  const last = Math.max(...games.map((g) => g.r));
  for (let r = 1; r <= last; r += 1) {
    for (const g of games.filter((x) => x.r === r)) {
      [g.w, g.l] = pickT1() ? [g.t1, g.t2] : [g.t2, g.t1];
      after(games);
    }
    for (const g of games) {
      for (const [slot, link] of [["t1", g.t1_from], ["t2", g.t2_from]] as const) {
        if (g[slot] !== null || !link) continue;
        const source = games.find((x) => x.m === (link.w ?? link.l))!;
        if (source.w !== null) g[slot] = link.w !== undefined ? source.w : source.l;
      }
    }
    if (shape.reseed && r === 1) {
      const round = games.filter((x) => x.r === 1);
      const winners = round.map((x) => x.w!).sort((a, b) => b - a);
      const losers = round.map((x) => x.l!);
      const top = games.filter((x) => shape.reseed!.includes(x.m));
      for (const g of top) {
        if (g.t1 === null) g.t1 = winners.pop() ?? null;
        if (g.t2 === null) g.t2 = winners.pop() ?? null;
      }
      for (const g of games.filter((x) => x.r >= 2 && !top.includes(x))) {
        if (g.t1 === null && !g.t1_from) g.t1 = losers.pop() ?? null;
        if (g.t2 === null && !g.t2_from) g.t2 = losers.pop() ?? null;
      }
    }
    after(games);
  }
  return games;
}

/** Every game goes to its first team. */
const chalk = (shape: Shape) => play(shape, () => true, () => {});

const team = (id: number, wins = 20 - id, pointsFor = 2000 - id): StandingsTeam => ({
  id,
  name: `Team ${id}`,
  handle: null,
  avatar: null,
  record: { wins, losses: 20 - wins, ties: 0 },
  pointsFor,
});

const teams = (n: number) => Array.from({ length: n }, (_, i) => team(i + 1));

const input = (over: Partial<StandingsInput>): StandingsInput => ({
  teams: teams(6),
  winnersBracket: six(true),
  losersBracket: [],
  playoffType: 0,
  hasPlayoffs: true,
  chopped: false,
  status: "in_season",
  started: true,
  ...over,
});

const placesById = (over: Partial<StandingsInput>) =>
  new Map(buildFinalStandings(input(over)).rows.map((r) => [r.id, r.places]));

describe("finishing ranges", () => {
  it.each(Object.entries(SHAPES))("never rules out the real place: %s", (_name, shape) => {
    const next = random(7);
    for (let run = 0; run < 400; run += 1) {
      const snaps: Map<number, number[]>[] = [];
      play(shape, () => next() < 0.5, (games) => {
        snaps.push(bracketRanges(games, [], 0, shape.size).winners!);
      });
      const final = snaps[snaps.length - 1];
      const settled = [...final.values()].flat().sort((a, b) => a - b);
      expect(settled).toEqual(Array.from({ length: shape.size }, (_, i) => i + 1));
      for (const snap of snaps) {
        for (const [id, range] of snap) expect(range).toContain(final.get(id)![0]);
      }
    }
  });

  it("narrows a reseeded bracket after round one", () => {
    const games = six(false);
    [games[0].w, games[0].l] = [4, 5];
    [games[1].w, games[1].l] = [3, 6];
    [games[2].t2, games[3].t2] = [4, 3];
    [games[4].t1, games[4].t2] = [5, 6];
    const places = placesById({ winnersBracket: games });
    for (const id of [1, 2, 3, 4]) expect(places.get(id)).toEqual([1, 2, 3, 4]);
    for (const id of [5, 6]) expect(places.get(id)).toEqual([5, 6]);
  });
});

const LOSERS: Record<number, Shape> = { 10: SHAPES.four, 12: SHAPES.six, 14: SHAPES.eight };

/** The losers shape with its roster ids moved above the winners bracket. */
function losersFor(shape: Shape, offset: number): Game[] {
  return chalk(shape).map((g) => ({
    ...g,
    t1: g.t1! + offset,
    t2: g.t2! + offset,
    w: g.w! + offset,
    l: g.l! + offset,
  }));
}

describe("league places", () => {
  it.each([10, 12, 14])("plays a toilet bowl from the bottom at %i teams", (n) => {
    const local = chalk(LOSERS[n]);
    const places = placesById({
      teams: teams(n),
      winnersBracket: chalk(SHAPES.six),
      losersBracket: losersFor(LOSERS[n], 6),
    });
    const last = local.find((g) => g.p === 1)!;
    expect(places.get(last.w! + 6)).toEqual([n]);
    expect(places.get(last.l! + 6)).toEqual([n - 1]);
    const third = local.find((g) => g.p === 3)!;
    expect(places.get(third.w! + 6)).toEqual([n - 2]);
    expect(places.get(third.l! + 6)).toEqual([n - 3]);
    expect([...places.values()].flat().sort((a, b) => a - b)).toEqual(
      Array.from({ length: n }, (_, i) => i + 1),
    );
  });

  it.each([10, 12, 14])("puts a consolation bracket below the field at %i teams", (n) => {
    const local = chalk(LOSERS[n]);
    const places = placesById({
      teams: teams(n),
      playoffType: 1,
      winnersBracket: chalk(SHAPES.six),
      losersBracket: losersFor(LOSERS[n], 6),
    });
    const final = local.find((g) => g.p === 1)!;
    expect(places.get(final.w! + 6)).toEqual([7]);
    expect(places.get(final.l! + 6)).toEqual([8]);
    expect([...places.values()].flat().sort((a, b) => a - b)).toEqual(
      Array.from({ length: n }, (_, i) => i + 1),
    );
  });

  it.each([
    [0, [5, 6]],
    [1, [11, 12]],
  ])("fills the places no bracket plays for by record, type %i", (playoffType, open) => {
    const result = buildFinalStandings(
      input({
        teams: teams(12),
        playoffType,
        winnersBracket: chalk(SHAPES.four),
        losersBracket: losersFor(SHAPES.six, 4),
      }),
    );
    const outside = [11, 12].map((id) => result.rows.find((r) => r.id === id)!);
    expect(outside.map((r) => r.best)).toEqual(open);
    expect(outside.every((r) => r.locked && r.decidedBy === "Placed by regular season record")).toBe(true);
    expect(result.state).toBe("final");
  });

  it("names how each locked place was settled", () => {
    const result = buildFinalStandings(
      input({ teams: teams(12), winnersBracket: chalk(SHAPES.six), losersBracket: losersFor(SHAPES.six, 6) }),
    );
    expect(result.rows.map((r) => r.decidedBy)).toEqual([
      "Won the championship game",
      "Lost the championship game",
      "Won the third place game",
      "Lost the third place game",
      "Won the fifth place game",
      "Lost the fifth place game",
      "Placed by the toilet bowl game for 7th and 8th",
      "Placed by the toilet bowl game for 7th and 8th",
      "Placed by the toilet bowl game for 9th and 10th",
      "Placed by the toilet bowl game for 9th and 10th",
      "Finished next to last in the toilet bowl",
      "Finished last in the toilet bowl",
    ]);
    const odd = buildFinalStandings(input({ teams: teams(5), winnersBracket: chalk(SHAPES.five) }));
    expect(odd.rows[4].decidedBy).toBe("No placement game for this spot");
  });

  it("agrees with playoffStates on a finished toilet bowl league", () => {
    const winnersBracket = parseBracket(chalk(SHAPES.six));
    const losersBracket = parseBracket(losersFor(SHAPES.six, 6));
    // Every record tied, so the order of the two uncovered teams is the tiebreak.
    const league = teams(14).map((t) => team(t.id, 7, 1000));
    const block = buildFinalStandings(input({ teams: league, winnersBracket, losersBracket }));
    const { states } = playoffStates(
      [...league].reverse().map((t) => ({ sleeperRosterId: t.id, wins: 7, ties: 0, pointsFor: 1000 })),
      { playoffTeams: 6, playoffType: 0, winnersBracket, losersBracket },
      true,
    );
    expect(block.state).toBe("final");
    for (const row of block.rows) expect(states.get(row.id)?.finalPlace).toBe(row.best);
  });
});

describe("states", () => {
  it("shows nothing before the playoffs, in a chopped league or an unfinished one with no playoffs", () => {
    expect(buildFinalStandings(input({ started: false })).state).toBe("hidden");
    expect(buildFinalStandings(input({ chopped: true })).state).toBe("hidden");
    expect(buildFinalStandings(input({ hasPlayoffs: false })).state).toBe("hidden");
  });

  it("shows nothing for a complete league that was never played", () => {
    const unplayed = teams(6).map((t) => ({ ...t, record: { wins: 0, losses: 0, ties: 0 }, pointsFor: 0 }));
    for (const hasPlayoffs of [true, false]) {
      const result = buildFinalStandings(input({ teams: unplayed, status: "complete", hasPlayoffs }));
      expect(result).toMatchObject({ state: "hidden", rows: [] });
    }
    // A stored bracket result is a game played.
    const played = buildFinalStandings(
      input({ teams: unplayed, status: "complete", winnersBracket: chalk(SHAPES.six) }),
    );
    expect(played.state).toBe("final");
  });

  it("finishes a league with no playoffs in record order, ties broken in turn", () => {
    const result = buildFinalStandings(
      input({
        hasPlayoffs: false,
        status: "complete",
        teams: [
          team(3, 8, 100),
          team(2, 8, 100),
          team(1, 8, 90),
          { ...team(4, 7, 500), record: { wins: 7, losses: 4, ties: 2 } },
        ],
      }),
    );
    expect(result.state).toBe("final");
    expect(result.rows.map((r) => r.id)).toEqual([4, 2, 3, 1]);
  });

  it("says there is no bracket in one sentence and lists nobody", () => {
    for (const winnersBracket of [null, []]) {
      const result = buildFinalStandings(input({ winnersBracket }));
      expect(result.state).toBe("no_bracket");
      expect(result.rows).toEqual([]);
      expect(result.notes).toHaveLength(1);
    }
  });

  it("is in progress while places are open", () => {
    const result = buildFinalStandings(input({}));
    expect(result.state).toBe("in_progress");
    expect(result.rows.find((r) => r.id === 1)).toMatchObject({ best: 1, worst: 4, locked: false, decidedBy: null });
  });

  it("ranks the winners bracket alone when the other cannot be read", () => {
    const shared = losersFor(SHAPES.four, 3);
    for (const losersBracket of [null, [], shared]) {
      const result = buildFinalStandings(
        input({ teams: teams(10), winnersBracket: chalk(SHAPES.six), losersBracket }),
      );
      expect(result.state).toBe("in_progress");
      expect(result.rows.slice(0, 6).every((r) => r.locked)).toBe(true);
      expect(result.rows.slice(6).map((r) => r.places)).toEqual(Array(4).fill([7, 8, 9, 10]));
      expect(result.notes).toEqual([
        "We could not read the toilet bowl from Sleeper, so those places are shown as a range.",
      ]);
    }
  });

  it("accepts an empty losers bracket when nobody is outside the field", () => {
    const result = buildFinalStandings(input({ winnersBracket: chalk(SHAPES.six) }));
    expect(result).toMatchObject({ state: "final", notes: [] });
  });

  it("never calls a complete league with missing results final", () => {
    const result = buildFinalStandings(input({ status: "complete" }));
    expect(result.state).toBe("unrecorded");
    expect(result.notes).toEqual(["Sleeper has no result for some playoff games."]);
  });
});

describe("games left", () => {
  it("counts the bracket games with no result, in both brackets", () => {
    expect(buildFinalStandings(input({})).gamesLeft).toBe(six(true).length);
    const both = buildFinalStandings(
      input({ teams: teams(10), winnersBracket: six(true), losersBracket: four().map((g) => ({ ...g, t1: g.t1 && g.t1 + 6, t2: g.t2 && g.t2 + 6 })) }),
    );
    expect(both.gamesLeft).toBe(six(true).length + four().length);
  });

  it("is unknown when the losers bracket cannot be read", () => {
    const result = buildFinalStandings(input({ teams: teams(10), losersBracket: null }));
    expect(result.state).toBe("in_progress");
    expect(result.gamesLeft).toBeNull();
  });
});

describe("the overview", () => {
  it("keeps the strip from the start of the playoffs on, and adds the block when final", () => {
    expect(overviewStandingsView("final")).toBe("both");
    expect(overviewStandingsView("final", true)).toBe("block");
    expect(overviewStandingsView("in_progress")).toBe("strip");
    expect(overviewStandingsView("no_bracket")).toBe("strip");
    expect(overviewStandingsView("unrecorded")).toBe("strip");
    expect(overviewStandingsView("hidden")).toBeNull();
  });
});

describe("the matchups page", () => {
  it("keeps the block in the week view of a league with no playoffs", () => {
    expect(showsStandings("week", false, false)).toBe(true);
    expect(showsStandings("week", true, false)).toBe(false);
    expect(showsStandings("bracket", true, false)).toBe(true);
    expect(showsStandings("bracket", false, false)).toBe(false);
    expect(showsStandings("team", false, false)).toBe(false);
    expect(showsStandings("week", false, true)).toBe(false);
  });
});
