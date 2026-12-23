/**
 * Which features Beacon Plus gates, and from when.
 *
 * Adding a premium feature is one entry in the registry below (plus its default
 * in default-settings.ts) and one access check where the feature renders. No
 * feature owns any subscription logic.
 *
 * A feature is premium only when its switch is on AND the program has started:
 * midnight America/New_York on settings.programStartsOn, inclusive.
 */

import { easternEpoch } from "@/lib/relays/eastern-time";
import type { MembershipSettings } from "./default-settings";
import type { FeatureKey } from "./types";

export interface PremiumFeature {
  key: FeatureKey;
  name: string;
  summary: string;
}

export const PREMIUM_FEATURES: readonly PremiumFeature[] = [
  {
    key: "game-plan",
    name: "Game Plan",
    summary: "A report on your team in each league, with an overall grade and the moves to make next.",
  },
];

/** The instant the paywall starts. */
export function programStart(settings: MembershipSettings): Date {
  const [year, month, day] = settings.programStartsOn.split("-").map(Number);
  return new Date(easternEpoch(year, month, day));
}

export function isFeaturePremium(
  settings: MembershipSettings,
  key: FeatureKey,
  now: Date,
): boolean {
  return settings.features[key]?.premium === true && now >= programStart(settings);
}
