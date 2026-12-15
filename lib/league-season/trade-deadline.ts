/**
 * Where a league stands against its trade deadline.
 *
 * Sleeper stores the deadline as an NFL WEEK (`settings.trade_deadline`), not
 * a date, and trades close when the last game of that week ends. The stored
 * trades agree: in 2026 the last ones in week 11 leagues landed at 11:03 PM
 * Eastern on that week's Monday. So the date shown is the Eastern date of the
 * week's last kickoff, and the deadline counts as passed when that date ends,
 * which is the same rollover lib/nfl-week.ts uses for the live week.
 *
 * Pure: no I/O and no clock. The kickoffs and the current time are passed in.
 */

import { REGULAR_SEASON_WEEKS, weekRolloverMs } from "@/lib/nfl-week";
import type { LeaguePhase } from "./phase";

const DAY_MS = 24 * 60 * 60 * 1000;

/** The notice appears when the deadline is this many days away or fewer. */
export const DEADLINE_NOTICE_DAYS = 21;

export type TradeDeadlineState =
  | {
      kind: "upcoming";
      week: number;
      /** The last kickoff of the deadline week; its Eastern date is the deadline. */
      lastKickoffIso: string;
      /** Eastern calendar days from today to the deadline. 0 is today. */
      daysAway: number;
    }
  | {
      kind: "passed";
      week: number;
      lastKickoffIso: string;
      /** Null in a league with no playoffs. */
      playoffStartWeek: number | null;
      playoffsStarted: boolean;
    };

/** A whole NFL week number, or null. Sleeper writes 99 for "no deadline" and 0 for "no playoffs". */
function weekSetting(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const week = Number(value);
  return Number.isInteger(week) && week >= 1 && week <= REGULAR_SEASON_WEEKS ? week : null;
}

/** The latest kickoff of each week, from a slate keyed `${week}|${TEAM}`. */
export function lastKickoffByWeek(kickoffs: Readonly<Record<string, string>>): Map<number, string> {
  const out = new Map<number, string>();
  for (const [key, kickoff] of Object.entries(kickoffs)) {
    const week = Number(key.split("|")[0]);
    const prior = out.get(week);
    if (!prior || Date.parse(kickoff) > Date.parse(prior)) out.set(week, kickoff);
  }
  return out;
}

/**
 * Null when there is nothing to say: the league is not in season, has no
 * deadline, has trading turned off, is more than three weeks out, or has a
 * deadline week we hold no kickoffs for.
 */
export function resolveTradeDeadline({
  phase,
  chopped,
  settings,
  kickoffs,
  nowMs,
}: {
  phase: LeaguePhase;
  /** A chopped league has no bracket, whatever its playoff week setting says. */
  chopped: boolean;
  /** The raw Sleeper league `settings` object. */
  settings: Record<string, unknown> | null | undefined;
  /** The last kickoff of each week of THIS league's season. */
  kickoffs: ReadonlyMap<number, string>;
  nowMs: number;
}): TradeDeadlineState | null {
  if (phase !== "in_season" || !settings) return null;
  if (Number(settings.disable_trades ?? 0) === 1) return null;

  const week = weekSetting(settings.trade_deadline);
  const lastKickoffIso = week === null ? undefined : kickoffs.get(week);
  if (week === null || !lastKickoffIso) return null;
  const closesMs = weekRolloverMs(lastKickoffIso);
  if (closesMs === null) return null;

  if (nowMs >= closesMs) {
    const playoffStartWeek = chopped ? null : weekSetting(settings.playoff_week_start);
    const weekBefore = playoffStartWeek === null ? undefined : kickoffs.get(playoffStartWeek - 1);
    const playoffsFromMs = weekBefore ? weekRolloverMs(weekBefore) : null;
    return {
      kind: "passed",
      week,
      lastKickoffIso,
      playoffStartWeek,
      playoffsStarted: playoffsFromMs !== null && nowMs >= playoffsFromMs,
    };
  }

  // Midnight to midnight, rounded because a daylight saving change makes one
  // of the days in between 23 or 25 hours long.
  const tonightMs = weekRolloverMs(new Date(nowMs).toISOString());
  if (tonightMs === null) return null;
  const daysAway = Math.round((closesMs - tonightMs) / DAY_MS);
  if (daysAway > DEADLINE_NOTICE_DAYS) return null;
  return { kind: "upcoming", week, lastKickoffIso, daysAway };
}

function plural(count: number, unit: string): string {
  return `${count} ${unit}${count === 1 ? "" : "s"}`;
}

/** "today", "tomorrow", "in 5 days", "in 2 weeks", "in 2 weeks, 3 days". */
export function deadlineCountdown(daysAway: number): string {
  if (daysAway <= 0) return "today";
  if (daysAway === 1) return "tomorrow";
  const weeks = Math.floor(daysAway / 7);
  const days = daysAway % 7;
  if (weeks === 0) return `in ${plural(days, "day")}`;
  return `in ${plural(weeks, "week")}${days > 0 ? `, ${plural(days, "day")}` : ""}`;
}
