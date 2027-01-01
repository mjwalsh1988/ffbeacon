import { describe, expect, it } from "vitest";
import { parseBracket } from "@/lib/power-pulse/playoffs";
import { buildBracketView, teamsOutside, type BracketGame, type BracketView } from "./bracket";
import type { ScheduleBoard, ScheduleMatchupSide, ScheduleWeekView } from "./types";

const NAMES = ["Alder", "Birch", "Cedar", "Dogwood", "Elm", "Fir", "Ginkgo", "Hazel"];

const side = (id: number, actual: number | null): ScheduleMatchupSide => ({
  sleeperRosterId: id,
  teamName: NAMES[id - 1],
  ownerHandle: null,
  ownerAvatarId: null,
  record: { wins: 0, losses: 0, ties: 0 },
  pulseRank: null,
  actual,
  projectedSet: null,
  liveScore: null,
  projectedOptimal: null,
  sigma: null,
  roundTotal: null,
  pointsLeftOnBench: null,
  won: false,
  outWeek: null,
});

/** A final week: each pair as [rosterId, points, rosterId, points]. */
const week = (n: number, pairs: [number, number, number, number][]): ScheduleWeekView => ({
  week: n,
  isFinal: true,
  isCurrent: false,
  isPlayoffWeek: true,
  matchups: pairs.map(([a, ap, b, bp], i) => ({
    matchupId: i + 1,
    week: n,
    isFinal: true,
    home: side(a, ap),
    away: side(b, bp),
    homeWinProb: null,
    leg: null,
  })),
});

const board = (weeks: ScheduleWeekView[], currentWeek = 18): ScheduleBoard => ({
  season: 2026,
  currentWeek,
  playoffWeekStart: 15,
  weeks,
  teams: NAMES.map((teamName, i) => ({
    sleeperRosterId: i + 1,
    rosterRowId: `row-${i + 1}`,
    teamName,
    ownerHandle: null,
    ownerUserId: null,
    coOwnerIds: [],
    coOwnerUsernames: [],
    eliminatedWeek: null,
    ownerAvatarId: null,
    record: { wins: 0, losses: 0, ties: 0 },
    pointsFor: 0,
    pulseRank: null,
    sosPoints: null,
    sosRank: null,
  })),
  missingWeeks: [],
  noScheduleYet: false,
  sosState: "ready" as ScheduleBoard["sosState"],
  projectionsUnavailable: false,
  weekFromStored: false,
  chopped: false,
});

const settings = { playoffWeekStart: 15, playoffType: 0, playoffRoundType: 0 };

const SIX = [
  { r: 1, m: 1, t1: 4, t2: 5, w: 4, l: 5 },
  { r: 1, m: 2, t1: 3, t2: 6, w: 3, l: 6 },
  { r: 2, m: 3, t1: 1, t2: 4, t2_from: { w: 1 }, w: 1, l: 4 },
  { r: 2, m: 4, t1: 2, t2: 3, t2_from: { w: 2 }, w: 2, l: 3 },
  { r: 2, m: 5, t1: 5, t2: 6, t1_from: { l: 1 }, t2_from: { l: 2 }, p: 5, w: 5, l: 6 },
  { r: 3, m: 6, t1: 1, t2: 2, t1_from: { w: 3 }, t2_from: { w: 4 }, p: 1, w: null, l: null },
  { r: 3, m: 7, t1: 4, t2: 3, t1_from: { l: 3 }, t2_from: { l: 4 }, p: 3, w: null, l: null },
];

const view = (
  rows: unknown,
  kind: "winners" | "losers" = "winners",
  b = board([]),
  s = settings,
  seeds = new Map<number, number>(),
) => buildBracketView(parseBracket(rows), kind, b, s, seeds);

const game = (v: BracketView, number: number): BracketGame => {
  const found = v.rounds
    .flatMap((r) => [
      ...r.cells.flatMap((c) => (c.type === "game" ? [c.game] : [])),
      ...r.places,
    ])
    .find((g) => g.number === number);
  if (!found) throw new Error(`no game ${number}`);
  return found;
};

const byes = (v: BracketView, round: number) =>
  v.rounds[round - 1].cells.flatMap((c) => (c.type === "bye" ? [c.team.teamName] : []));

describe("buildBracketView", () => {
  it("counts a complete league as started whatever the week reads", () => {
    const done = { ...settings, status: "complete" };
    expect(view(null, "winners", board([], 1), done).state).toBe("failed");
    expect(view([], "winners", board([], 1), done).state).toBe("empty");
  });

  it("lays out a six team fixed bracket with byes and placement games", () => {
    const v = view(SIX, "winners", board([]), settings, new Map([[1, 1], [2, 2]]));
    expect(v.state).toBe("ready");
    expect(v.rounds.map((r) => r.label)).toEqual(["Round 1, week 15", "Round 2, week 16", "Final, week 17"]);
    expect(byes(v, 1)).toEqual(["Alder", "Birch"]);
    // Each bye sits beside the game it meets.
    expect(v.rounds[0].cells.map((c) => (c.type === "bye" ? c.team.teamName : c.game.number))).toEqual([
      "Alder", 1, "Birch", 2,
    ]);
    expect(v.rounds[1].places.map((g) => g.label)).toEqual(["Fifth place game"]);
    expect(v.rounds[2].places.map((g) => g.label)).toEqual(["Third place game"]);
    expect(game(v, 6).label).toBe("Championship");
    expect(game(v, 6).feederOffsets).toEqual([-0.25, 0.25]);
    expect(game(v, 3).feedsNext).toBe(true);
    expect(game(v, 3).sentence).toBe("Alder moves on to game 6. Dogwood plays game 7 for third place.");
    expect(v.entrants[0]).toMatchObject({ seed: 1, status: "Plays game 6" });
    expect(v.entrants.find((e) => e.team.teamName === "Elm")).toMatchObject({
      seed: null,
      status: "Finished fifth",
    });
  });

  /** Each column, top to bottom: a game by number, a bye by name, "+" for a line out. */
  const cells = (v: BracketView) =>
    v.rounds.map((r) =>
      r.cells.map((c) =>
        c.type === "bye"
          ? `${c.team.teamName}${c.feedsNext ? "+" : ""}`
          : `${c.game.number}${c.game.feedsNext ? "+" : ""}`,
      ),
    );
  const offsets = (v: BracketView, number: number, expected: number[]) => {
    const actual = game(v, number).feederOffsets;
    expect(actual).toHaveLength(expected.length);
    expected.forEach((value, i) => expect(actual[i]).toBeCloseTo(value, 10));
  };

  it("measures connectors on rows where a bye is shorter than a game", () => {
    const v = view(SIX);
    // Round 1 is 2, 5, 2, 5 of 14; round 2 is two equal games.
    expect(cells(v)[0]).toEqual(["Alder+", "1+", "Birch+", "2+"]);
    offsets(v, 3, [(1 / 14 - 0.25) / 0.5, (4.5 / 14 - 0.25) / 0.5]);
    offsets(v, 4, [(8 / 14 - 0.75) / 0.5, (11.5 / 14 - 0.75) / 0.5]);
    offsets(v, 6, [-0.25, 0.25]);
  });

  it("draws every line of a decided reseeded six team bracket", () => {
    const v = view([
      { r: 1, m: 1, t1: 4, t2: 5, w: 4, l: 5 },
      { r: 1, m: 2, t1: 3, t2: 6, w: 6, l: 3 },
      { r: 2, m: 3, t1: 1, t2: 6, w: 1, l: 6 },
      { r: 2, m: 4, t1: 2, t2: 4, w: 2, l: 4 },
      { r: 3, m: 5, t1: 1, t2: 2, w: 1, l: 2, p: 1 },
    ]);
    expect(cells(v)).toEqual([["2+", "Alder+", "1+", "Birch+"], ["3+", "4+"], ["5"]]);
    offsets(v, 3, [(2.5 / 14 - 0.25) / 0.5, (6 / 14 - 0.25) / 0.5]);
    offsets(v, 4, [(9.5 / 14 - 0.75) / 0.5, (13 / 14 - 0.75) / 0.5]);
    offsets(v, 5, [-0.25, 0.25]);
  });

  it("draws every line of a decided reseeded five team bracket", () => {
    const v = view([
      { r: 1, m: 1, t1: 4, t2: 5, w: 4, l: 5 },
      { r: 2, m: 2, t1: 1, t2: 4, w: 1, l: 4 },
      { r: 2, m: 3, t1: 2, t2: 3, w: 2, l: 3 },
      { r: 3, m: 4, t1: 1, t2: 2, w: 1, l: 2, p: 1 },
    ]);
    expect(cells(v)).toEqual([["1+", "Alder+", "Birch+", "Cedar+"], ["2+", "3+"], ["4"]]);
    offsets(v, 2, [(2.5 / 11 - 0.25) / 0.5, (6 / 11 - 0.25) / 0.5]);
    offsets(v, 3, [(8 / 11 - 0.75) / 0.5, (10 / 11 - 0.75) / 0.5]);
    offsets(v, 4, [-0.25, 0.25]);
  });

  it("gives a two round bye a line only from the round beside its game", () => {
    const v = view([
      { r: 1, m: 1, t1: 3, t2: 4, w: null, l: null },
      { r: 2, m: 2, t1: 2, t2: null, t2_from: { w: 1 }, w: null, l: null },
      { r: 3, m: 3, t1: 1, t2: null, t2_from: { w: 2 }, w: null, l: null, p: 1 },
    ]);
    const [first, second] = cells(v);
    expect(first).toContain("Alder");
    expect(first).toContain("Birch+");
    expect(second).toContain("Alder+");
  });

  it("finds the next game of a reseeded bracket without links", () => {
    const v = view([
      { r: 1, m: 1, t1: 4, t2: 5, w: 4, l: 5 },
      { r: 1, m: 2, t1: 3, t2: 6, w: 6, l: 3 },
      { r: 2, m: 3, t1: 1, t2: 6, w: null, l: null },
      { r: 2, m: 4, t1: 2, t2: null, w: null, l: null },
      { r: 3, m: 5, t1: null, t2: null, w: null, l: null, p: 1 },
    ]);
    expect(game(v, 2).sentence).toBe("Fir moves on to game 3. Cedar has no next game set yet.");
    expect(game(v, 1).sentence).toBe(
      "Dogwood moves on. Next opponent set after this round. Elm has no next game set yet.",
    );
    expect(game(v, 5).slots[0]).toMatchObject({ team: null, placeholder: "Team not set yet" });
    expect(byes(v, 1)).toEqual(expect.arrayContaining(["Alder", "Birch"]));
  });

  it("moves the lower score on in a toilet bowl", () => {
    const v = view(
      [{ r: 1, m: 1, t1: 7, t2: 8, w: 7, l: 8, p: 1 }],
      "losers",
      board([week(15, [[7, 60, 8, 120]])]),
    );
    const g = game(v, 1);
    expect(v.style).toBe("toilet");
    expect(g.advancing).toBe(7);
    expect(g.label).toBe("Last place game");
    expect(g.sentence).toBe(
      "Ginkgo finishes 8th. Hazel is out of the toilet bowl and finishes 7th.",
    );
    // The tag goes to the team that advances, which here scored less.
    expect(g.advancingTag).toBe("Finishes last");
    expect(g.slots.find((x) => x.team?.rosterId === g.advancing)?.total).toBe(60);
    expect(g.matchup).toEqual({ week: 15, rosterId: 7 });
    expect(v.entrants.map((e) => e.status)).toEqual(["Finished 8th", "Finished 7th"]);
  });

  it("names a consolation bracket and keeps the stored result over the score", () => {
    const rows = [
      { r: 1, m: 1, t1: 7, t2: 8, w: 7, l: 8 },
      { r: 2, m: 2, t1: 7, t2: null, t1_from: { w: 1 }, w: null, l: null, p: 1 },
    ];
    const v = view(rows, "losers", board([week(15, [[7, 80, 8, 130]])]), {
      ...settings,
      playoffType: 1,
    });
    expect(v.style).toBe("consolation");
    expect(game(v, 1).advancing).toBe(7);
    expect(game(v, 1).sentence).toBe("Ginkgo moves on to game 2. Hazel is out of the consolation bracket.");
    expect(game(v, 2).slots[1].placeholder).toBe("Team not set yet");
    expect(game(v, 2).label).toBe("Consolation final");
  });

  it("sums a two week final and runs a one game losers bracket over two weeks", () => {
    const rows = [{ r: 1, m: 1, t1: 1, t2: 2, w: null, l: null, p: 1 }];
    const scores = board([week(15, [[1, 100, 2, 90]]), week(16, [[1, 50.5, 2, 70]])]);
    for (const kind of ["winners", "losers"] as const) {
      const v = view(rows, kind, scores, { ...settings, playoffRoundType: 1 });
      expect(v.rounds[0].label).toBe("Final, weeks 15 and 16");
      expect(game(v, 1).slots.map((s) => s.total)).toEqual([150.5, 160]);
      expect(game(v, 1).status).toBe("final_pending");
      expect(game(v, 1).advancing).toBeNull();
    }
  });

  it("says in progress while a week of the game is open, and leaves unplayed points null", () => {
    const open: ScheduleWeekView = { ...week(15, [[1, 40, 2, 30]]), isFinal: false };
    const v = view(
      [{ r: 1, m: 1, t1: 1, t2: 2, w: null, l: null, p: 1 }],
      "winners",
      board([open], 15),
      { ...settings, playoffRoundType: 2 },
    );
    expect(game(v, 1).status).toBe("in_progress");
    expect(game(v, 1).slots[0].weeks).toEqual([
      { week: 15, points: 40 },
      { week: 16, points: null },
    ]);
    const unplayed = view([{ r: 1, m: 1, t1: 1, t2: null, t2_from: { l: 9 }, w: null, l: null }]);
    expect(game(unplayed, 1).status).toBe("not_played");
    expect(game(unplayed, 1).slots[0].total).toBeNull();
    expect(game(unplayed, 1).slots[1].placeholder).toBe("Loser of game 9");
  });

  it("states overall places in a consolation bracket and a toilet bowl", () => {
    const rows = [
      { r: 1, m: 1, t1: 5, t2: 6, w: 5, l: 6 },
      { r: 2, m: 2, t1: 5, t2: 7, t1_from: { w: 1 }, w: null, l: null, p: 1 },
      { r: 2, m: 3, t1: 6, t2: 8, t1_from: { l: 1 }, w: 8, l: 6, p: 3 },
    ];
    const consolation = view(rows, "losers", board([]), {
      ...settings,
      playoffType: 1,
      winnersCount: 4,
    } as typeof settings);
    expect(game(consolation, 1).sentence).toBe("Elm moves on to game 2. Fir plays game 3 for 7th place.");
    expect(game(consolation, 1).advancingTag).toBe("Moves on");
    expect(game(consolation, 3).sentence).toBe("Hazel finishes 7th. Fir finishes 8th.");
    expect(game(consolation, 3).label).toBe("7th place game");
    const toilet = view(rows, "losers");
    expect(game(toilet, 1).sentence).toBe("Elm moves on to game 2. Fir plays game 3 for 5th place.");
    expect(game(toilet, 3).sentence).toBe("Hazel finishes 6th. Fir finishes 5th.");
  });

  it("keeps an empty reseeded round's place games out of the title path", () => {
    const empty = { t1: null, t2: null, w: null, l: null };
    const v = view([
      ...[1, 2, 3, 4].map((m) => ({ r: 1, m, t1: m, t2: 9 - m, w: null, l: null })),
      ...[5, 6, 7, 8].map((m) => ({ r: 2, m, ...empty })),
      { r: 3, m: 9, ...empty, t1_from: { w: 5 }, t2_from: { w: 6 }, p: 1 },
      { r: 3, m: 10, ...empty, t1_from: { l: 5 }, t2_from: { l: 6 }, p: 3 },
      { r: 3, m: 11, ...empty, t1_from: { w: 7 }, t2_from: { w: 8 }, p: 5 },
      { r: 3, m: 12, ...empty, t1_from: { l: 7 }, t2_from: { l: 8 }, p: 7 },
    ]);
    expect(v.rounds[1].cells.map((c) => c.type === "game" && c.game.number)).toEqual([5, 6]);
    expect(v.rounds[1].places.map((g) => g.number)).toEqual([7, 8]);
  });

  it("shows a losers bracket bye and names the teams in neither bracket", () => {
    const losers = view(
      [
        { r: 1, m: 1, t1: 5, t2: 6, w: null, l: null },
        { r: 2, m: 2, t1: 4, t2: null, t2_from: { w: 1 }, w: null, l: null, p: 1 },
      ],
      "losers",
    );
    expect(byes(losers, 1)).toEqual(["Dogwood"]);
    expect(losers.entrants.find((e) => e.team.rosterId === 4)?.status).toBe(
      "Has a bye, then plays game 2",
    );
    const winners = view([{ r: 1, m: 1, t1: 1, t2: 2, w: null, l: null, p: 1 }]);
    expect(teamsOutside(board([]), winners, losers)).toEqual(["Cedar", "Ginkgo", "Hazel"]);
    expect(teamsOutside(board([]), winners, view(null, "losers"))).toEqual([]);
  });

  it("counts each bracket's two week final from its own last round", () => {
    const open = { w: null, l: null };
    const s = { ...settings, playoffRoundType: 1 };
    const winners = view(
      [1, 2, 3].map((r) => ({ r, m: r, t1: 1, t2: 2, ...open })),
      "winners",
      board([]),
      s,
    );
    const losers = view(
      [1, 2].map((r) => ({ r, m: r, t1: 5, t2: 6, ...open })),
      "losers",
      board([]),
      s,
    );
    expect(winners.rounds[1].label).toBe("Round 2, week 16");
    expect(losers.rounds[1].label).toBe("Final, weeks 16 and 17");
    expect(game(losers, 2).weeks).toEqual([16, 17]);
  });

  it("keeps a failed read, an empty bracket and a season not there yet apart", () => {
    expect(view(null).state).toBe("failed");
    expect(view([]).state).toBe("empty");
    expect(view(null, "winners", board([], 9)).state).toBe("not_started");
  });
});
