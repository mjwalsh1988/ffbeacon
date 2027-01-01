/**
 * The words for a player's injury flag and card section (mock draft plan
 * 12.15, 12.16; design spec section 9). Pure: the caller may pass the clock.
 * Owns the level names, the reason sentence, the current status sentence and
 * the joined sentence a screen reader hears. The status wording itself belongs
 * to injuryWords in lib/injury-reserve.ts.
 */

import { formatEasternDate, formatEasternShortDate } from "@/lib/datetime";
import { HISTORY_SEASONS } from "@/lib/injury-history/levels";
import { injuryWords } from "@/lib/injury-reserve";
import type { InjuryInfo, InjuryLevel } from "./types";

export const INJURY_LEVEL_NAMES: Record<InjuryLevel, string> = {
  1: "Hurt now",
  2: "Repeat injuries",
  3: "High risk",
};

/** Statuses that keep a player out but are not injuries. */
const NOT_INJURIES: ReadonlySet<string> = new Set(["SUS", "NA", "DNR", "COV"]);

const DAY_MS = 86_400_000;

function isHurtNow(status: string | null): status is string {
  return status !== null && !NOT_INJURIES.has(status.trim().toUpperCase());
}

/** "Knee - ACL" reads "knee - ACL": only ordinary capitalized words change. */
function lowerWords(value: string): string {
  return value.replace(/\b[A-Z][a-z]+\b/g, (word) => word.toLowerCase());
}

function listedSince(startedOn: string, now: Date): string | null {
  // Noon UTC is the same calendar day in New York. A bare date would not be.
  const iso = `${startedOn}T12:00:00Z`;
  if (Number.isNaN(Date.parse(iso))) return null;
  // A date that does not exist rolls over (Feb 31 reads as Mar 3).
  if (new Date(iso).toISOString().slice(0, 10) !== startedOn) return null;
  const started = formatEasternDate(iso);
  const today = formatEasternDate(now.toISOString());
  const days = Math.round((Date.parse(today) - Date.parse(started)) / DAY_MS);
  if (days < 0) return null;
  if (days <= 7) return "Listed this week.";
  const sameYear = started.slice(-4) === today.slice(-4);
  return `Listed since ${sameYear ? formatEasternShortDate(iso) : started}.`;
}

/**
 * The status today, for the card: null when none is reported. A status that is
 * not an injury is the words alone.
 */
export function currentInjuryText(injury: InjuryInfo, now: Date = new Date()): string | null {
  const { status, bodyPart, startedOn } = injury;
  if (!status) return null;
  const words = injuryWords(status, 0, false) ?? status;
  if (!isHurtNow(status)) return `${words}.`;
  const main = bodyPart ? `${words}, ${lowerWords(bodyPart)}.` : `${words}.`;
  const since = startedOn ? listedSince(startedOn, now) : null;
  return since ? `${main} ${since}` : main;
}

function reason(injury: InjuryInfo, level: InjuryLevel): string {
  if (level === 1) {
    return injury.limitedHistory ? "Limited injury history." : "No pattern of missed games.";
  }
  const seasons = [...(injury.missedBySeason ?? [])].sort((a, b) => a.season - b.season);
  const total = seasons.reduce((sum, s) => sum + s.gamesMissed, 0);
  if (total === 0) return `Missed games to injury over the last ${HISTORY_SEASONS} seasons.`;
  const games = total === 1 ? "game" : "games";
  if (level === 3) {
    return injury.seasonsMissed >= HISTORY_SEASONS
      ? `Missed games in each of the last ${HISTORY_SEASONS} seasons, ${total} in total.`
      : `Missed ${total} ${games} to injury over the last ${HISTORY_SEASONS} seasons.`;
  }
  // A counted season always has more missed games than one that is not, so the
  // server's count picks them out with no threshold here.
  const counted = [...seasons]
    .sort((a, b) => b.gamesMissed - a.gamesMissed)
    .slice(0, injury.seasonsMissed)
    .filter((s) => s.gamesMissed > 0);
  const missed = seasons.filter((s) => s.gamesMissed > 0);
  const list = (rows: typeof seasons) =>
    [...rows]
      .sort((a, b) => a.season - b.season)
      .map((s) => `${s.gamesMissed} in ${s.season}`)
      .join(", ");
  // Naming only the counted seasons would deny the games in the others.
  if (missed.length > counted.length) {
    return `Missed ${total} ${games} over the last ${HISTORY_SEASONS} seasons: ${list(missed)}.`;
  }
  return `Missed games in ${counted.length} of the last ${HISTORY_SEASONS} seasons: ${list(counted)}.`;
}

/** Level name, reason, current status. Null when there is no flag to show. */
export function injurySentence(injury: InjuryInfo, now: Date = new Date()): string | null {
  const { level } = injury;
  if (level === null) return null;
  const current = isHurtNow(injury.status) ? currentInjuryText(injury, now) : "Not hurt now.";
  return `${INJURY_LEVEL_NAMES[level]}. ${reason(injury, level)} ${current}`;
}
