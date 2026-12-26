/**
 * One line on a feature still free (the Game Plan by default): when it becomes
 * part of Beacon Plus, and where to buy ahead. Who sees it is lib/membership/game-plan-notice.ts.
 */

import type { Route } from "next";
import Link from "next/link";
import { formatEasternLongDate } from "@/lib/datetime";
import { getMembershipAccess } from "@/lib/membership/access";
import { gamePlanCostSentence } from "@/lib/membership/copy";
import { gamePlanNoticeStart } from "@/lib/membership/game-plan-notice";
import { loadMembershipSettings } from "@/lib/membership/settings";
import { loadPeriods } from "@/lib/membership/store";
import type { FeatureKey, MembershipPeriod } from "@/lib/membership/types";
import { createAdminClient, createClient } from "@/lib/supabase/server";

/** The reader's own periods, through their session. Null when they cannot be read. */
async function readerPeriods(): Promise<MembershipPeriod[] | null> {
  try {
    const access = await getMembershipAccess();
    if (access.checkFailed) return null;
    return access.userId ? await loadPeriods(await createClient(), access.userId) : [];
  } catch (err) {
    console.error("[membership] game plan notice read failed", err instanceof Error ? err.message : err);
    return null;
  }
}

/** The date to print, or null for no notice. Reads the account only when it matters. */
export async function loadGamePlanNoticeDate(
  now: Date = new Date(),
  feature: FeatureKey = "game-plan",
): Promise<string | null> {
  const settings = await loadMembershipSettings(createAdminClient());
  if (!gamePlanNoticeStart({ settings, periods: [], now, feature })) return null;
  const startsAt = gamePlanNoticeStart({ settings, periods: await readerPeriods(), now, feature });
  return startsAt && formatEasternLongDate(startsAt.toISOString());
}

export function GamePlanAheadNotice({
  startDate,
  sentence = gamePlanCostSentence("before", startDate),
}: {
  startDate: string;
  sentence?: string;
}) {
  return (
    <div className="mt-6 border-y border-line py-3">
      <p className="max-w-[65ch] text-base leading-relaxed text-ink">
        {sentence}
      </p>
      <Link
        href={"/plus" as Route}
        className="inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-2"
      >
        Buy a membership ahead of time
      </Link>
    </div>
  );
}
