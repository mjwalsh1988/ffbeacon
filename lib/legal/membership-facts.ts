import "server-only";

/**
 * The Beacon Plus figures an admin can change, in words, for /terms and /privacy.
 * Null when the settings cannot be read: those pages then use wording that is
 * true without a figure, and never the code defaults.
 */

import { formatEasternLongDate } from "@/lib/datetime";
import { boardCostSentence, boardsKeptSentence, gamePlanCostSentence } from "@/lib/membership/copy";
import type { MembershipSettings } from "@/lib/membership/default-settings";
import { featureState, programStart } from "@/lib/membership/features";
import { reviewCodeLifeWords } from "@/lib/membership/review-code-life";
import { loadMembershipSettingsStrict } from "@/lib/membership/settings";
import { createAdminClient } from "@/lib/supabase/server";

export interface MembershipFacts {
  /** What the Game Plan costs today, and from when, as one or two sentences. */
  gamePlanCost: string;
  /** The ranking board limits and what happens over them. Null while everyone has the same limit. */
  rankingBoards: string | null;
  /**
   * Ranking boards in mock drafts. Null while everyone can use them there. The
   * caller shows it only while mock drafts are switched on.
   */
  mockBoards: string | null;
  /** "August 1" */
  seasonFirstDay: string;
  /** "January 31" */
  seasonLastDay: string;
  /** "October": the month the season pass price starts to come down. Null when it never does. */
  priceDropMonth: string | null;
  /** "7 days", or null when there are none. */
  graceDays: string | null;
  /** "24 hours" */
  confirmHours: string;
  /** When a review code expires, as the whole rule from review-code-life.ts. */
  reviewCodeLife: string;
}

const count = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

/** Any year does: the season falls on the same days every year. */
function monthDay(month: number, day: number): string {
  const noon = new Date(Date.UTC(2027, month - 1, day, 17)).toISOString();
  return formatEasternLongDate(noon).replace(/, \d{4}$/, "");
}

export function membershipFacts(settings: MembershipSettings, now: Date): MembershipFacts {
  const { season, graceDays } = settings;
  const starts = programStart(settings);
  const startDate = formatEasternLongDate(starts.toISOString());
  const boardState = featureState(settings, "ranking-boards", now);
  const boards = boardCostSentence(boardState, startDate, settings.rankingBoards);
  const mockState = featureState(settings, "mock-draft-boards", now);
  const mockBoards =
    mockState === "free"
      ? null
      : mockState === "before"
        ? `Mock drafts are free with an account. Until ${startDate}, any account can use its own ranking boards, or one offered by our staff, in a mock draft. From that date this is part of Beacon Plus.`
        : "Mock drafts are free with an account. Using your own ranking boards, or one offered by our staff, in a mock draft is part of Beacon Plus.";
  return {
    gamePlanCost: gamePlanCostSentence(featureState(settings, "game-plan", now), startDate),
    rankingBoards: boards && `${boards} ${boardsKeptSentence(settings.rankingBoards.freeLimit, boardState === "before" ? startDate : null)}`,
    mockBoards,
    seasonFirstDay: monthDay(season.startMonth, season.startDay),
    seasonLastDay: monthDay(season.endMonth, season.endDay),
    priceDropMonth:
      season.stepDownCents > 0 ? monthDay(season.stepFromMonth, 1).replace(/ \d+$/, "") : null,
    graceDays: graceDays > 0 ? count(graceDays, "day") : null,
    confirmHours: count(settings.manualActivationHours, "hour"),
    reviewCodeLife: reviewCodeLifeWords(settings, "full"),
  };
}

export async function loadMembershipFacts(): Promise<MembershipFacts | null> {
  try {
    return membershipFacts(await loadMembershipSettingsStrict(createAdminClient()), new Date());
  } catch (err) {
    console.error("[legal] membership facts", err instanceof Error ? err.message : err);
    return null;
  }
}
