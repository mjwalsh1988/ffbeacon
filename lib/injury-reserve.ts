/**
 * Which injured players are left out of waiver recommendations, and the words
 * that say why. Pure: no database, no clock.
 *
 * A player on a reserve list is shown as a pickup only when he is expected back:
 * his stored row for the week reads "projected" with points above zero. A row
 * marked "out" holds a zero and is not a projection, so having a row is not the
 * test.
 *
 * Out, Doubtful, Questionable, Sus and COV are never hidden. They are week to
 * week designations, not reserve lists, so this set is narrower than
 * LONG_TERM_INJURY_STATUSES in lib/power-pulse/project.ts.
 *
 * The test is the Sleeper injury status. players.status is roster state and is
 * never a relevance filter (see the header of lib/player-search.ts).
 */

import { LONG_TERM_INJURY_STATUSES } from "@/lib/power-pulse/project";

export const RESERVE_STATUSES: ReadonlySet<string> = new Set(["IR", "PUP", "NA", "DNR"]);

/** One player's stored row for the week in question. */
export type ReserveProjection = {
  availability: string | null;
  points: number | null;
};

/**
 * A stored weekly row read as the projection the rule needs. Points are the best
 * of the three stored scorings. A defender has none of them and is never scored
 * from them, so a projected line with a defensive stat on it counts instead.
 */
export function reserveProjectionFromRow(
  row:
    | {
        availability?: string | null;
        ppr: number | null;
        halfPpr: number | null;
        std: number | null;
        statLine?: Record<string, unknown> | null;
      }
    | null
    | undefined,
  defender = false,
): ReserveProjection | null {
  if (!row) return null;
  const availability = row.availability ?? null;
  if (!defender) {
    return { availability, points: Math.max(row.ppr ?? 0, row.halfPpr ?? 0, row.std ?? 0) };
  }
  const hasLine = Object.entries(row.statLine ?? {}).some(
    ([key, value]) => key.startsWith("idp_") && Number(value) > 0,
  );
  return { availability, points: hasLine ? 1 : 0 };
}

function normalize(status: string | null | undefined): string {
  return (status ?? "").trim().toUpperCase();
}

export function isOnReserve(status: string | null | undefined): boolean {
  return RESERVE_STATUSES.has(normalize(status));
}

/** True when a player on a reserve list has no real projection for the week. */
export function hiddenAsReserve(
  status: string | null | undefined,
  projection: ReserveProjection | null | undefined,
): boolean {
  if (!isOnReserve(status)) return false;
  return !(projection?.availability === "projected" && (projection.points ?? 0) > 0);
}

/**
 * The status in words, for display beside a name. Null for a healthy player or
 * a status we have no words for. `projected` adds the expected return to a
 * reserve status.
 */
export function injuryWords(
  status: string | null | undefined,
  week: number,
  projected: boolean,
): string | null {
  const back = projected ? `, projected to play in week ${week}` : "";
  switch (normalize(status)) {
    case "IR":
      return `On injured reserve${back}`;
    case "PUP":
      return `On the physically unable to perform list${back}`;
    case "NA":
    case "DNR":
      return `Not on the active roster${back}`;
    case "OUT":
      return "Listed as out";
    case "DOUBTFUL":
      return "Listed as doubtful";
    case "QUESTIONABLE":
      return "Listed as questionable";
    case "SUS":
      return "Suspended";
    case "COV":
      return "On the COVID list";
    default:
      return null;
  }
}

/**
 * The status words for a player who is not playing: Out, or one of the
 * designations in LONG_TERM_INJURY_STATUSES. Null when he is available, which
 * includes Questionable, Doubtful, no status and a status we do not know.
 */
export function notPlayingWords(status: string | null | undefined): string | null {
  const s = normalize(status);
  if (s !== "OUT" && !LONG_TERM_INJURY_STATUSES.has(s)) return null;
  return injuryWords(s, 0, false);
}

/** Stands in for a status when the reason a player is left out is having no team. */
export const NO_TEAM_STATUS = "NO TEAM";

/**
 * The clause that follows a player's name, e.g. "is on injured reserve". Only
 * meaningful for a reserve status, a suspension or NO_TEAM_STATUS.
 */
export function reserveClause(status: string | null | undefined): string {
  switch (normalize(status)) {
    case "PUP":
      return "is on the physically unable to perform list";
    case "NA":
    case "DNR":
      return "is not on an active roster";
    case "SUS":
      return "is suspended";
    case NO_TEAM_STATUS:
      return "has no team";
    default:
      return "is on injured reserve";
  }
}

/** Why there is no bid for a reserve player with no projection. */
export function reserveRefusal(
  name: string,
  status: string | null | undefined,
  week: number,
): string {
  return `${name} ${reserveClause(status)} and has no projection for week ${week}, so there is no bid to recommend.`;
}
