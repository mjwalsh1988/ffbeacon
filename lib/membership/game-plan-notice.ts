/**
 * The notice on a feature still free that it becomes part of Beacon Plus. It shows
 * while memberships are on sale and the start date is still ahead, to everyone
 * but a reader whose membership already covers that date. A season pass that
 * starts in a later month does not cover it, so its holder is still told.
 */

import type { MembershipSettings } from "./default-settings";
import { programStart } from "./features";
import type { FeatureKey, MembershipPeriod } from "./types";

/** The start date to announce, or null for no notice. */
export function gamePlanNoticeStart(input: {
  settings: MembershipSettings;
  /** The reader's periods; null when they could not be read, so nothing is sold. */
  periods: MembershipPeriod[] | null;
  now: Date;
  feature?: FeatureKey;
}): Date | null {
  const { settings, periods, now, feature = "game-plan" } = input;
  const startsAt = programStart(settings);
  if (!settings.sales.enabled || !settings.features[feature].premium) return null;
  if (now >= startsAt || periods === null) return null;
  const covered = periods.some(
    (p) => !p.revokedAt && new Date(p.startsAt) <= startsAt && startsAt < new Date(p.endsAt),
  );
  return covered ? null : startsAt;
}
