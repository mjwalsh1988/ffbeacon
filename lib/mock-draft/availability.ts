/**
 * How a player's injuries change what he is worth to a computer team.
 *
 * Owns sorting a player into one injury class and picking the share of his worth
 * that is left (the numbers are in each mode's profile). Three facts count: how he is
 * listed now, whether that injury takes most of a year, and his injury level from the
 * last three seasons. The lower share wins, they do not add up, because our value has
 * already moved for some of it.
 *
 * A short injury late in a season heals long before the next one, so it hardly
 * counts then. Which listings those are is settled once, when the draft starts, and
 * kept on the entry as injury.shortTerm (addInjuries), so a draft replays the same.
 *
 * Unknown is not healthy. A room does not start when the injury read fails
 * (start-room.ts). When one player's injuries were not in the answer, his entry says
 * so and he is marked down a little, gets no bonus for falling, and is not counted
 * as out. Pure.
 */

import { isHurtStatus, isMissedGameStatus } from "@/lib/injury-history/levels";
import { seasonWeekOneOpen, usualSeasonStart } from "@/lib/relays/week";
import type { CpuModeProfile } from "./cpu-modes";
import type { InjuryInfo, PlayerEntry, PoolEntry } from "./types";

export type InjuryClass = "severe" | "out" | "minor" | "unknown" | null;

/** Injuries that usually take most of a year. */
const SEVERE_PARTS = /\bacl\b|achilles|patell|lisfranc|spin(e|al)/i;
/**
 * "Neck" may be a stinger or surgery, and the data does not say which. He counts as out
 * whatever the week, but not as if he had torn a ligament.
 */
const NEVER_SHORT = /\bneck\b/i;
/** Reasons to miss a game that say nothing about his body next season. */
const NOT_AN_INJURY = /personal|illness|\brest\b|coach|suspen/i;

/** A long injury costs an older player more. Running backs count as older sooner. */
const OLDER_FROM = 27;
const OLDER_FROM_RB = 25;

/**
 * True from the draft kind's late season week until the next season's first week opens.
 * The site's clock says week 1 all summer, so the calendar settles when week 1 has
 * really come.
 */
export function shortInjuriesHeal(
  clock: { season: number | null; currentWeek: number },
  now: Date,
  lateSeasonWeek: number,
): boolean {
  if (clock.currentWeek >= lateSeasonWeek) return true;
  if (clock.season === null || clock.currentWeek > 1) return false;
  const opens = seasonWeekOneOpen(usualSeasonStart(clock.season));
  return opens !== null && now.getTime() < opens;
}

/**
 * The pool with each player's injuries on his entry. Left off a player with nothing to
 * say, which keeps the pool small. A player the read did not answer for is marked
 * unknown, because nobody may take him for healthy.
 */
export function addInjuries(
  entries: readonly PoolEntry[],
  injuries: ReadonlyMap<string, InjuryInfo>,
  shortHeal: boolean,
): PoolEntry[] {
  return entries.map((entry) => {
    if (entry.kind !== "player") return entry;
    const injury = injuries.get(entry.playerId);
    if (!injury) return { ...entry, injuryUnknown: true as const };
    // A short history is a fact of its own: the player card says so.
    const reported =
      injury.status !== null || injury.level !== null || injury.missedBySeason !== null || injury.limitedHistory;
    if (!reported) return entry;
    const part = injury.bodyPart ?? "";
    const short =
      shortHeal && isMissedGameStatus(injury.status) && !SEVERE_PARTS.test(part) && !NEVER_SHORT.test(part);
    return { ...entry, injury: short ? { ...injury, shortTerm: true as const } : injury };
  });
}

/** Null for a player with nothing listed, and for a rookie pick. */
export function injuryClass(entry: PoolEntry): InjuryClass {
  if (entry.kind !== "player") return null;
  if (entry.injuryUnknown) return "unknown";
  const { status = null, bodyPart = null, shortTerm } = entry.injury ?? {};
  if (NOT_AN_INJURY.test(bodyPart ?? "")) return null;
  if (isMissedGameStatus(status)) {
    if (SEVERE_PARTS.test(bodyPart ?? "")) return "severe";
    return shortTerm ? "minor" : "out";
  }
  return isHurtStatus(status) ? "minor" : null;
}

/** Listed IR, Out or PUP with an injury that still matters for the season being drafted. */
export function isOutNow(entry: PoolEntry): boolean {
  const now = injuryClass(entry);
  return now === "severe" || now === "out";
}

/** An age we do not know is not held against him. */
function isOlder({ position, ageDecimal }: PlayerEntry): boolean {
  return ageDecimal !== null && ageDecimal >= (position === "RB" ? OLDER_FROM_RB : OLDER_FROM);
}

/** The share of his worth left for a team with this profile, from 0 to 1. */
export function availabilityShare(entry: PoolEntry, { availability }: CpuModeProfile): number {
  if (entry.kind !== "player") return 1;
  const now = injuryClass(entry);
  const { level = null } = entry.injury ?? {};
  const history = level === 3 ? availability.highRisk : level === 2 ? availability.repeat : 1;
  const listed = now === "severe" && isOlder(entry) ? availability.severeOlder : now ? availability[now] : 1;
  return Math.min(listed, history);
}

/**
 * Season points above replacement as a computer team reads them. They are a season's
 * total, so for a player whose injury heals before the next season they show the games
 * he missed and not how he plays. Those games are added back at his points per game.
 */
export function pointsWhenHealthy(entry: PoolEntry): number | null {
  if (entry.kind !== "player") return null;
  const { production, stats, injury } = entry;
  const points = production?.pointsAboveReplacement ?? null;
  if (points === null || !injury?.shortTerm || !stats || stats.pointsPerGame === null) return points;
  const missed = injury.missedBySeason?.find(({ season }) => season === production?.season)?.gamesMissed ?? 0;
  return stats.season === production?.season ? points + missed * stats.pointsPerGame : points;
}
