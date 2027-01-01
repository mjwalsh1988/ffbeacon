/**
 * The playoff bracket view of a league: the championship bracket and the
 * losers bracket, built from the stored Sleeper bracket rows and the schedule
 * board. Pure.
 *
 * THE ROWS
 *   r is the round, m the game number, t1 and t2 the roster ids (null until
 *   known), w and l the result (null until Sleeper decides it), t1_from and
 *   t2_from the links ({ w: m } or { l: m }) of a fixed bracket, and p the
 *   place a game decides (1 is that bracket's title game).
 *
 * w IS "ADVANCES", NOT "SCORED MORE"
 *   In a toilet bowl (playoff_type 0) w is the team that moves on, which is
 *   the LOWER score, and the winner of the p 1 game finishes last. In a
 *   consolation bracket (playoff_type 1) and in the championship bracket w is
 *   the higher score. Nothing here reads a result off points: only the stored
 *   w and l say who went where.
 *
 * RESEEDING
 *   With playoff_seed_type 1 the later rounds carry no links, so the next game
 *   of a team is wherever it appears in a later round, and unknown until then.
 *
 * WEEKS
 *   Each bracket counts from its own highest round, so under a two week final
 *   the losers bracket's last round runs two weeks too, placement games
 *   included. A side's total is the sum of its stored weekly points.
 *
 * PLACES
 *   Text names overall league places, from the rules in
 *   lib/power-pulse/bracket-places.ts.
 */

import { playoffRoundLength } from "@/lib/playoff-round-type";
import { losersLeaguePlace } from "@/lib/power-pulse/bracket-places";
import { playoffsHaveBegun } from "./playoffs-begun";
import type { SleeperBracketMatch } from "@/lib/sleeper";
import type { ScheduleBoard, ScheduleMatchupSide } from "./types";
import { ordinal } from "@/components/league-schedule/format";

export type BracketStyle = "championship" | "toilet" | "consolation";

export type BracketSettings = {
  /** Sleeper's league status. */
  status?: string | null;
  playoffWeekStart: number;
  /** Sleeper's playoff_type: 0 toilet bowl, 1 consolation. */
  playoffType: number;
  playoffRoundType: number;
  /** Rosters in the winners bracket. Consolation places count on from it. */
  winnersCount?: number | null;
};

export type BracketTeam = {
  rosterId: number;
  teamName: string;
  ownerHandle: string | null;
  avatarId: string | null;
};

export type BracketSlot = {
  team: BracketTeam | null;
  /** The words that stand in for a team that is not known yet. */
  placeholder: string;
  /** One entry per week of the game. Null points: not played, or not stored. */
  weeks: { week: number; points: number | null }[];
  /** Sum of the weeks that have points. Null when none has. */
  total: number | null;
};

export type BracketGameStatus = "not_played" | "in_progress" | "final_pending" | "final";

export type BracketGame = {
  number: number;
  weeks: number[];
  label: string | null;
  slots: [BracketSlot, BracketSlot];
  status: BracketGameStatus;
  advancing: number | null;
  /** What advancing meant, in words, for that team's row. */
  advancingTag: string | null;
  /** Where each side goes, or what the game decides. */
  sentence: string;
  /** The matchup page for this pairing, when the schedule holds it. */
  matchup: { week: number; rosterId: number } | null;
  /**
   * Connector geometry: where each feeding game sits, as a distance from this
   * game's middle in units of this game's own row height. Rows are weighted
   * by ROW_WEIGHT.
   */
  feederOffsets: number[];
  feedsNext: boolean;
};

export type BracketCell =
  | { type: "game"; game: BracketGame }
  | { type: "bye"; team: BracketTeam; /** Its line runs on to the team's first game. */ feedsNext?: boolean };

export type BracketRound = {
  round: number;
  label: string;
  cells: BracketCell[];
  places: BracketGame[];
};

export type BracketEntrant = {
  team: BracketTeam;
  /** Championship bracket only. Null when it is not known. */
  seed: number | null;
  status: string;
};

export type BracketView = {
  style: BracketStyle;
  state: "not_started" | "failed" | "empty" | "ready";
  playoffWeekStart: number;
  entrants: BracketEntrant[];
  rounds: BracketRound[];
};

/**
 * How tall a row of a column is next to the others: a bye is one line, a game
 * is a tile. The grid and the connector offsets both read these.
 */
export const ROW_WEIGHT = { bye: 2, game: 5 } as const;

/** Each row of a column: its middle and its height, as shares of the column. */
function rowShares(cells: object[]): { middle: number; share: number }[] {
  const weights = cells.map((c) => ("byeTeam" in c ? ROW_WEIGHT.bye : ROW_WEIGHT.game));
  const total = weights.reduce<number>((a, b) => a + b, 0);
  let above = 0;
  return weights.map((weight) => {
    const middle = (above + weight / 2) / total;
    above += weight;
    return { middle, share: weight / total };
  });
}

const BRACKET_NAME: Record<BracketStyle, string> = {
  championship: "championship bracket",
  toilet: "toilet bowl",
  consolation: "consolation bracket",
};

const ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth",
  "ninth", "tenth", "eleventh", "twelfth", "thirteenth", "fourteenth", "fifteenth", "sixteenth"];

function ordinalWord(place: number): string {
  return ORDINALS[place - 1] ?? ordinal(place);
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * The league places a game with p decides: what w gets and what l gets. Null
 * for a consolation bracket whose winners bracket is unknown.
 */
type Places = { w: number; l: number } | null;

function placementLabel(style: BracketStyle, p: number | undefined, places: Places): string | null {
  if (p === undefined) return null;
  if (p === 1 && style !== "championship") {
    return style === "toilet" ? "Last place game" : "Consolation final";
  }
  if (style === "championship") {
    return p === 1 ? "Championship" : `${capital(ordinalWord(p))} place game`;
  }
  // Named for the better of the two places.
  return places ? `${ordinal(Math.min(places.w, places.l))} place game` : "Placement game";
}

/** What a placement game gave one of its two teams. */
function placedWords(style: BracketStyle, places: Places, advanced: boolean): string {
  if (!places) return advanced ? "Finished ahead in its last game" : "Finished behind in its last game";
  const place = advanced ? places.w : places.l;
  if (style === "championship") {
    if (place === 1) return "Champion";
    if (place === 2) return "Runner-up";
    return `Finished ${ordinalWord(place)}`;
  }
  return `Finished ${ordinal(place)}`;
}

/** The tag on the advancing team of a decided game with p. */
function advancedTag(style: BracketStyle, p: number, places: Places): string {
  if (!places) return "Finishes ahead";
  if (style === "championship") return p === 1 ? "Champion" : `${capital(ordinalWord(p))} place`;
  if (style === "toilet" && p === 1) return "Finishes last";
  return style === "toilet" ? `Finishes ${ordinal(places.w)}` : `${ordinal(places.w)} place`;
}

/** The end of "plays game 7 ...". */
function forPlace(style: BracketStyle, p: number | undefined, places: Places): string {
  if (p === undefined) return "";
  if (style === "championship") {
    return p === 1 ? " for the championship" : ` for ${ordinalWord(p)} place`;
  }
  if (style === "toilet" && p === 1) return " to decide last place";
  return places ? ` for ${ordinal(Math.min(places.w, places.l))} place` : "";
}

/** What an undecided placement game is played for. */
function stakes(style: BracketStyle, p: number, places: Places): string {
  if (style === "championship") {
    return p === 1
      ? "The winner of this game is the league champion."
      : `This game decides ${ordinalWord(p)} and ${ordinalWord(p + 1)} place.`;
  }
  if (!places) return "This game decides final places in the consolation bracket.";
  if (style === "toilet") {
    return `The team with the lower score finishes ${ordinal(places.w)}. The other team finishes ${ordinal(places.l)}.`;
  }
  return p === 1
    ? `The winner of this game wins the consolation bracket and finishes ${ordinal(places.w)}.`
    : `This game decides ${ordinal(places.w)} and ${ordinal(places.l)} place.`;
}

const byRoundThenGame = (a: SleeperBracketMatch, b: SleeperBracketMatch) => a.r - b.r || a.m - b.m;

const has = (match: SleeperBracketMatch, rosterId: number) =>
  match.t1 === rosterId || match.t2 === rosterId;

const decided = (match: SleeperBracketMatch) => match.w !== null && match.l !== null;

const links = (match: SleeperBracketMatch) =>
  [match.t1_from, match.t2_from].filter((l): l is { w?: number; l?: number } => Boolean(l));

/** The weeks of one round, counted from this bracket's own last round. */
function weeksOf(round: number, lastRound: number, settings: BracketSettings): number[] {
  const before = (round - 1) * playoffRoundLength(settings.playoffRoundType, false);
  const length = playoffRoundLength(settings.playoffRoundType, round === lastRound);
  return Array.from({ length }, (_, i) => settings.playoffWeekStart + before + i);
}

function roundLabel(round: number, lastRound: number, weeks: number[]): string {
  const name = round === lastRound ? "Final" : `Round ${round}`;
  return weeks.length > 1
    ? `${name}, weeks ${weeks.join(" and ")}`
    : `${name}, week ${weeks[0]}`;
}

export function buildBracketView(
  rows: SleeperBracketMatch[] | null,
  kind: "winners" | "losers",
  board: ScheduleBoard,
  settings: BracketSettings,
  seeds: ReadonlyMap<number, number>,
): BracketView {
  const style: BracketStyle =
    kind === "winners" ? "championship" : settings.playoffType === 0 ? "toilet" : "consolation";
  const empty = { style, playoffWeekStart: settings.playoffWeekStart, entrants: [], rounds: [] };
  const started = playoffsHaveBegun({
    status: settings.status ?? null,
    currentWeek: board.currentWeek,
    playoffWeekStart: settings.playoffWeekStart,
    hasPlayoffResult: board.weeks.some((w) => w.week >= settings.playoffWeekStart && w.isFinal),
  });
  if (!rows || rows.length === 0) {
    const state = !started ? "not_started" : rows === null ? "failed" : "empty";
    return { ...empty, state };
  }

  const games = [...rows].sort(byRoundThenGame);
  const lastRound = Math.max(...games.map((g) => g.r));

  const teamById = new Map(board.teams.map((t) => [t.sleeperRosterId, t] as const));
  const team = (rosterId: number): BracketTeam => {
    const found = teamById.get(rosterId);
    return {
      rosterId,
      teamName: found?.teamName ?? `Team ${rosterId}`,
      ownerHandle: found?.ownerHandle ?? null,
      avatarId: found?.ownerAvatarId ?? null,
    };
  };
  const nameOf = (rosterId: number) => team(rosterId).teamName;

  const teamCount = board.teams.length;
  const placesOf = (p: number | undefined): Places => {
    if (p === undefined) return null;
    if (kind === "winners") return { w: p, l: p + 1 };
    const winnersCount = settings.winnersCount ?? null;
    if (style === "consolation" && winnersCount === null) return null;
    const place = (local: number) =>
      losersLeaguePlace(local, settings.playoffType, winnersCount ?? 0, teamCount);
    return { w: place(p), l: place(p + 1) };
  };

  const sides = new Map<string, ScheduleMatchupSide>();
  const paired = new Set<string>();
  for (const week of board.weeks) {
    for (const m of week.matchups) {
      sides.set(`${week.week}|${m.home.sleeperRosterId}`, m.home);
      if (!m.away) continue;
      sides.set(`${week.week}|${m.away.sleeperRosterId}`, m.away);
      paired.add(`${week.week}|${m.home.sleeperRosterId}|${m.away.sleeperRosterId}`);
      paired.add(`${week.week}|${m.away.sleeperRosterId}|${m.home.sleeperRosterId}`);
    }
  }
  const settled = new Set(
    board.weeks.filter((w) => w.isFinal || w.awaitingFinal).map((w) => w.week),
  );

  /** The game a team goes to after this one: by link, else where it next appears. */
  const nextGame = (from: SleeperBracketMatch, rosterId: number): SleeperBracketMatch | null => {
    if (decided(from)) {
      const key = from.w === rosterId ? "w" : "l";
      const linked = games.find((g) => links(g).some((l) => l[key] === from.m));
      if (linked) return linked;
    }
    return games.find((g) => g.r > from.r && has(g, rosterId)) ?? null;
  };

  /** A team with no next game found may still get one in a reseeded bracket. */
  const unsetNext = (from: SleeperBracketMatch): boolean => {
    if (from.r >= lastRound) return false;
    const roundNumbers = new Set(games.filter((g) => g.r === from.r).map((g) => g.m));
    const fixed = games.some((g) =>
      links(g).some((l) => roundNumbers.has(l.w ?? l.l ?? Number.NaN)),
    );
    if (fixed) return false;
    return games.some((g) => g.r === from.r + 1 && (g.t1 === null || g.t2 === null));
  };

  const decidedSentence = (match: SleeperBracketMatch, w: number, l: number): string => {
    const winner = nameOf(w);
    const loser = nameOf(l);
    const p = match.p;
    if (p !== undefined) {
      const places = placesOf(p);
      if (!places) return `${winner} finishes ahead of ${loser}.`;
      if (style === "toilet") {
        return p === 1
          ? `${winner} finishes ${ordinal(places.w)}. ${loser} is out of the toilet bowl and finishes ${ordinal(places.l)}.`
          : `${winner} finishes ${ordinal(places.w)}. ${loser} finishes ${ordinal(places.l)}.`;
      }
      if (style === "consolation") {
        return p === 1
          ? `${winner} wins the consolation bracket and finishes ${ordinal(places.w)}. ${loser} finishes ${ordinal(places.l)}.`
          : `${winner} finishes ${ordinal(places.w)}. ${loser} finishes ${ordinal(places.l)}.`;
      }
      return p === 1
        ? `${winner} wins the championship. ${loser} finishes second.`
        : `${winner} finishes ${ordinalWord(p)}. ${loser} finishes ${ordinalWord(p + 1)}.`;
    }
    const up = nextGame(match, w);
    const first = up
      ? `${winner} moves on to game ${up.m}.`
      : match.r < lastRound
        ? `${winner} moves on. Next opponent set after this round.`
        : `${winner} moves on.`;
    const down = nextGame(match, l);
    const second = down
      ? `${loser} plays game ${down.m}${forPlace(style, down.p, placesOf(down.p))}.`
      : unsetNext(match)
        ? `${loser} has no next game set yet.`
        : `${loser} is out of the ${BRACKET_NAME[style]}.`;
    return `${first} ${second}`;
  };

  const openSentence = (match: SleeperBracketMatch): string => {
    if (match.p !== undefined) return stakes(style, match.p, placesOf(match.p));
    const up = games.find((g) => links(g).some((l) => l.w === match.m));
    const down = games.find((g) => links(g).some((l) => l.l === match.m));
    const mover = style === "toilet" ? "The lower score moves on" : "The winner moves on";
    const parts = [
      up
        ? `${mover} to game ${up.m}.`
        : match.r < lastRound
          ? `${mover}. Next opponent set after this round.`
          : `${mover}.`,
    ];
    if (down) {
      const who = style === "toilet" ? "The other team" : "The loser";
      parts.push(`${who} plays game ${down.m}${forPlace(style, down.p, placesOf(down.p))}.`);
    }
    return parts.join(" ");
  };

  const placeholder = (from: { w?: number; l?: number } | null | undefined): string => {
    if (from?.w !== undefined) {
      return style === "toilet" ? `Team moving on from game ${from.w}` : `Winner of game ${from.w}`;
    }
    if (from?.l !== undefined) {
      return style === "toilet" ? `Team not moving on from game ${from.l}` : `Loser of game ${from.l}`;
    }
    return "Team not set yet";
  };

  const built = new Map<number, BracketGame>();
  for (const match of games) {
    const weeks = weeksOf(match.r, lastRound, settings);
    const slot = (
      rosterId: number | null,
      from: { w?: number; l?: number } | null | undefined,
    ): BracketSlot => {
      const points = weeks.map((week) => {
        const side = rosterId === null ? undefined : sides.get(`${week}|${rosterId}`);
        return { week, points: side?.actual ?? side?.liveScore ?? null };
      });
      const scored = points.flatMap((p) => (p.points === null ? [] : [p.points]));
      return {
        team: rosterId === null ? null : team(rosterId),
        placeholder: placeholder(from),
        weeks: points,
        total: scored.length > 0 ? scored.reduce((a, b) => a + b, 0) : null,
      };
    };
    const slots: [BracketSlot, BracketSlot] = [
      slot(match.t1, match.t1_from),
      slot(match.t2, match.t2_from),
    ];
    const anyPoints = slots.some((s) => s.total !== null);
    const status: BracketGameStatus = decided(match)
      ? "final"
      : !anyPoints
        ? "not_played"
        : weeks.every((w) => settled.has(w))
          ? "final_pending"
          : "in_progress";

    const { t1, t2 } = match;
    const pairedWeeks =
      t1 === null || t2 === null ? [] : weeks.filter((w) => paired.has(`${w}|${t1}|${t2}`));
    const scoredWeeks = pairedWeeks.filter((w) =>
      slots.some((s) => s.weeks.some((p) => p.week === w && p.points !== null)),
    );
    const linkWeek = scoredWeeks.at(-1) ?? pairedWeeks[0];

    built.set(match.m, {
      number: match.m,
      weeks,
      label: placementLabel(style, match.p, placesOf(match.p)),
      slots,
      status,
      advancing: match.w,
      advancingTag: !decided(match)
        ? null
        : match.p === undefined
          ? "Moves on"
          : advancedTag(style, match.p, placesOf(match.p)),
      sentence:
        match.w !== null && match.l !== null
          ? decidedSentence(match, match.w, match.l)
          : openSentence(match),
      matchup: linkWeek === undefined || t1 === null ? null : { week: linkWeek, rosterId: t1 },
      feederOffsets: [],
      feedsNext: false,
    });
  }

  // A game for places is one that a team reaches by not advancing.
  const isPlaceGame = (match: SleeperBracketMatch): boolean => {
    if (match.p !== undefined) return match.p !== 1;
    if (links(match).some((l) => l.l !== undefined)) return true;
    // An empty reseeded game is what the game its winner goes to is.
    const up = games.find((g) => g.r > match.r && links(g).some((l) => l.w === match.m));
    if (up) return isPlaceGame(up);
    return games.some(
      (g) => g.r < match.r && g.l !== null && has(match, g.l),
    );
  };

  const teamIds = [
    ...new Set(games.flatMap((g) => [g.t1, g.t2]).filter((t): t is number => t !== null)),
  ];
  const gamesOf = (rosterId: number) => games.filter((g) => has(g, rosterId));

  // Byes: a first game after round 1 that nothing feeds.
  const byeUntil = new Map<number, number>();
  for (const id of teamIds) {
    const first = gamesOf(id)[0];
    const from = first.t1 === id ? first.t1_from : first.t2_from;
    if (first.r > 1 && !from) byeUntil.set(id, first.r);
  }

  // Ordered from the last round back, so each game or bye lines up beside the
  // game it feeds.
  type Raw = { match: SleeperBracketMatch } | { byeTeam: number };
  const columns: Raw[][] = [];
  for (let round = lastRound; round >= 1; round -= 1) {
    const cells: Raw[] = [
      ...games.filter((g) => g.r === round && !isPlaceGame(g)).map((match) => ({ match })),
      ...[...byeUntil].filter(([, until]) => until > round).map(([byeTeam]) => ({ byeTeam })),
    ];
    const above = columns[0] ?? [];
    const order = (cell: Raw): number => {
      if ("match" in cell && round === lastRound) return cell.match.p ?? cell.match.m;
      const index = above.findIndex((target) => {
        if ("byeTeam" in target) return "byeTeam" in cell && target.byeTeam === cell.byeTeam;
        if ("byeTeam" in cell) return has(target.match, cell.byeTeam);
        const m = cell.match;
        if (links(target.match).some((l) => l.w === m.m)) return true;
        return m.w !== null && has(target.match, m.w);
      });
      if (index === -1) return above.length * 2 + 1;
      const target = above[index];
      if ("byeTeam" in target) return index * 2;
      const second =
        "byeTeam" in cell
          ? target.match.t2 === cell.byeTeam
          : target.match.t2_from?.w === cell.match.m;
      return index * 2 + (second ? 1 : 0);
    };
    cells.sort((a, b) => order(a) - order(b));
    columns.unshift(cells);
  }

  // Keyed by column and team: only the bye beside the awaited game has a line.
  const byeLines = new Set<string>();
  for (let c = 1; c < columns.length; c += 1) {
    const feeders = columns[c - 1];
    const from = rowShares(feeders);
    const to = rowShares(columns[c]);
    columns[c].forEach((cell, j) => {
      if (!("match" in cell)) return;
      const target = built.get(cell.match.m)!;
      feeders.forEach((feeder, i) => {
        // A game is linked by the bracket, or by where its winner turned up (a
        // reseeded bracket has no links). A bye team is linked to the game it
        // was waiting for.
        const linked =
          "match" in feeder
            ? links(cell.match).some((l) => l.w === feeder.match.m) ||
              (feeder.match.w !== null && has(cell.match, feeder.match.w))
            : cell.match.t1 === feeder.byeTeam || cell.match.t2 === feeder.byeTeam;
        if (!linked) return;
        target.feederOffsets.push((from[i].middle - to[j].middle) / to[j].share);
        if ("match" in feeder) built.get(feeder.match.m)!.feedsNext = true;
        else byeLines.add(`${c - 1}|${feeder.byeTeam}`);
      });
    });
  }

  const rounds: BracketRound[] = columns.map((cells, i) => {
    const round = i + 1;
    return {
      round,
      label: roundLabel(round, lastRound, weeksOf(round, lastRound, settings)),
      cells: cells.map((cell) =>
        "match" in cell
          ? { type: "game" as const, game: built.get(cell.match.m)! }
          : { type: "bye" as const, team: team(cell.byeTeam), feedsNext: byeLines.has(`${i}|${cell.byeTeam}`) },
      ),
      places: games
        .filter((g) => g.r === round && isPlaceGame(g))
        .sort((a, b) => (a.p ?? Infinity) - (b.p ?? Infinity) || a.m - b.m)
        .map((g) => built.get(g.m)!),
    };
  });

  const statusOf = (rosterId: number): string => {
    const own = gamesOf(rosterId);
    const latest = own[own.length - 1];
    if (latest.w === null || latest.l === null) {
      const waiting =
        (byeUntil.get(rosterId) ?? 0) > 1 && games.some((g) => g.r === 1 && !decided(g));
      if (waiting) return `Has a bye, then plays game ${latest.m}`;
      const status = built.get(latest.m)!.status;
      if (status === "final_pending") return `Game ${latest.m}, final pending`;
      return status === "in_progress" ? `Playing game ${latest.m}` : `Plays game ${latest.m}`;
    }
    const advanced = latest.w === rosterId;
    const next = nextGame(latest, rosterId);
    if (next) return advanced ? `Moves on to game ${next.m}` : `Plays game ${next.m}`;
    if (latest.p !== undefined) return placedWords(style, placesOf(latest.p), advanced);
    if (advanced && latest.r < lastRound) return "Moves on, next opponent set after this round";
    if (!advanced && unsetNext(latest)) return "No next game set yet";
    return `Out of the ${BRACKET_NAME[style]}`;
  };

  const entrants: BracketEntrant[] = teamIds.map((id) => ({
    team: team(id),
    seed: kind === "winners" ? (seeds.get(id) ?? null) : null,
    status: statusOf(id),
  }));
  if (kind === "winners") {
    entrants.sort(
      (a, b) =>
        (a.seed ?? Infinity) - (b.seed ?? Infinity) || a.team.teamName.localeCompare(b.team.teamName),
    );
  }

  return { ...empty, state: "ready", entrants, rounds };
}

/** Names of the league's teams that neither readable bracket holds. */
export function teamsOutside(
  board: ScheduleBoard,
  championship: BracketView,
  losers: BracketView,
): string[] {
  if (championship.state !== "ready" || (losers.state !== "ready" && losers.state !== "empty")) {
    return [];
  }
  const inside = new Set(
    [...championship.entrants, ...losers.entrants].map((e) => e.team.rosterId),
  );
  return board.teams.filter((t) => !inside.has(t.sleeperRosterId)).map((t) => t.teamName);
}
