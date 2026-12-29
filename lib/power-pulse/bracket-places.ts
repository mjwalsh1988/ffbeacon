/**
 * The league places each team in the two brackets can still finish. Pure.
 *
 * The one place these rules live: bracketPlacements (./playoffs.ts, so Power
 * Pulse and Manager Pulse) and lib/league-schedule/final-standings.ts both read
 * it. Only the stored w and l say who went where, never points.
 *
 * N is the number of teams in the league, W the number of rosters in the
 * winners bracket.
 *
 * LOCAL PLACES, 1 to the number of rosters in one bracket
 *   A game with p decides p (for w) and p + 1 (for l). A place no p game covers
 *   goes to the team with no next game (the 5th or 7th of a 5 or 7 team
 *   bracket). An undecided game is followed down both outcomes, through the
 *   t1_from and t2_from links. A reseeded bracket has no links, so title path
 *   winners can reach the later games that lead to p 1 and everyone else the
 *   rest. A path that cannot be told reaches every place in the bracket.
 *
 * LEAGUE PLACES
 *   Winners bracket: the local place.
 *   Consolation (playoff_type 1): W + local.
 *   Toilet bowl (playoff_type 0, where w is the team that moves on, the lower
 *   score): N - local + 1. So p 1 gives w last place and l next to last.
 */

import type { SleeperBracketMatch } from "@/lib/sleeper";

export type TeamPlaces = Map<number, number[]>;

/** Every roster a bracket names. */
export function bracketRosters(games: readonly SleeperBracketMatch[]): number[] {
  return [
    ...new Set(games.flatMap((g) => [g.t1, g.t2]).filter((t): t is number => t !== null)),
  ];
}

/** The local places each roster of one bracket can still finish, ascending. */
function localPlaces(games: readonly SleeperBracketMatch[]): TeamPlaces {
  const ids = bracketRosters(games);
  const all = ids.map((_, i) => i + 1);
  const covered = new Set(games.flatMap((g) => (g.p ? [g.p, g.p + 1] : [])));
  const open = all.filter((p) => !covered.has(p));
  const linked = (m: number, key: "w" | "l") =>
    games.find((g) => g.t1_from?.[key] === m || g.t2_from?.[key] === m);
  const openSlot = (g: SleeperBracketMatch) =>
    (g.t1 === null && !g.t1_from) || (g.t2 === null && !g.t2_from);

  /** Whether a game leads to the title. Null when that cannot be told. */
  const title = (g: SleeperBracketMatch): boolean | null => {
    if (g.p) return g.p === 1;
    const up = linked(g.m, "w");
    return up ? title(up) : null;
  };

  const memo = new Map<number, number[]>();
  const outcome = (g: SleeperBracketMatch, key: "w" | "l"): number[] => {
    const next = linked(g.m, key);
    if (next) return reach(next);
    const later = games.filter((x) => x.r > g.r && openSlot(x));
    if (later.length === 0) return open.length > 0 ? open : all;
    // Round one is always on the title path.
    const onTitle = g.r === 1 ? true : title(g);
    if (onTitle === null || later.some((x) => title(x) === null)) return all;
    const want = onTitle && key === "w";
    const out = later.filter((x) => title(x) === want).flatMap(reach);
    if (key === "l") out.push(...open);
    return out.length > 0 ? out : all;
  };
  const reach = (g: SleeperBracketMatch): number[] => {
    const seen = memo.get(g.m);
    if (seen) return seen;
    memo.set(g.m, all);
    const places = g.p ? [g.p, g.p + 1] : [...outcome(g, "w"), ...outcome(g, "l")];
    memo.set(g.m, places);
    return places;
  };

  const out = new Map<number, Set<number>>();
  for (const id of ids) {
    const own = games
      .filter((g) => g.t1 === id || g.t2 === id)
      .sort((a, b) => b.r - a.r)[0];
    let places: number[];
    if (own.w === null || own.l === null) places = reach(own);
    else if (own.p) places = [own.w === id ? own.p : own.p + 1];
    else places = outcome(own, own.w === id ? "w" : "l");
    out.set(id, new Set(places));
  }

  // k teams that share the same k places own them, so nobody else can.
  const key = (s: Set<number>) => [...s].sort((a, b) => a - b).join();
  let changed = true;
  while (changed) {
    changed = false;
    for (const places of [...out.values()]) {
      const same = [...out].filter(([, other]) => key(other) === key(places));
      if (same.length !== places.size) continue;
      for (const [id, other] of out) {
        if (same.some(([sameId]) => sameId === id)) continue;
        for (const p of places) if (other.delete(p)) changed = true;
      }
    }
  }

  return new Map(
    [...out].map(([id, places]) => {
      const kept = [...places].filter((p) => p <= ids.length).sort((a, b) => a - b);
      // Only contradictory stored results can empty a range: claim nothing then.
      return [id, kept.length > 0 ? kept : all] as const;
    }),
  );
}

/** A losers bracket's local place as a league place (LEAGUE PLACES above). */
export function losersLeaguePlace(
  local: number,
  playoffType: number | undefined,
  winnersCount: number,
  teamCount: number,
): number {
  return playoffType === 1 ? winnersCount + local : teamCount - local + 1;
}

/**
 * Both brackets in league places.
 *
 * `winners` is null when the winners bracket is not stored or is empty, and
 * then neither bracket is read (W is unknown). `losers` is null when the losers
 * bracket is not stored, or cannot be true: it shares a roster with the winners
 * bracket, or the two hold more teams than the league. An empty losers bracket
 * is an empty map.
 */
export function bracketRanges(
  winners: readonly SleeperBracketMatch[] | null | undefined,
  losers: readonly SleeperBracketMatch[] | null | undefined,
  playoffType: number | undefined,
  teamCount: number,
): { winners: TeamPlaces | null; losers: TeamPlaces | null } {
  if (!winners || winners.length === 0) return { winners: null, losers: null };
  const top = localPlaces(winners);
  if (!losers) return { winners: top, losers: null };
  const ids = bracketRosters(losers);
  if (ids.some((id) => top.has(id)) || top.size + ids.length > teamCount) {
    return { winners: top, losers: null };
  }
  const toLeague = (local: number) => losersLeaguePlace(local, playoffType, top.size, teamCount);
  return {
    winners: top,
    losers: new Map(
      [...localPlaces(losers)].map(([id, places]) => [
        id,
        places.map(toLeague).sort((a, b) => a - b),
      ]),
    ),
  };
}
