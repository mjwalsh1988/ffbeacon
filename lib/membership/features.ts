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
  /** The admin switch, in words. */
  switchLabel: string;
  switchHelp: string;
  /** What a visitor with no membership gets, for the admin's buyer view. */
  openText: (settings: MembershipSettings) => string;
  premiumText: (settings: MembershipSettings) => string;
}

export const PREMIUM_FEATURES: readonly PremiumFeature[] = [
  {
    key: "game-plan",
    name: "Game Plan",
    summary: "A report on your team in each league, with an overall grade and the moves to make next.",
    switchLabel: "Game Plan is premium",
    switchHelp: "When on, Game Plan is for members only from the paywall start date.",
    openText: () => "Free for everyone",
    premiumText: () => "For members only",
  },
  {
    // A limit, not a lock: lib/membership/board-limit.ts turns it into a number.
    key: "ranking-boards",
    name: "Ranking boards",
    summary: "More ranking boards in My Rankings than a free account can have.",
    switchLabel: "The free ranking board limit is on",
    switchHelp:
      "When on, a free account is held to the free limit below from the paywall start date, and My Rankings shows the limit and offers Beacon Plus. When off, everyone can have as many boards as a member.",
    openText: (s) => `Up to ${s.rankingBoards.memberLimit} for everyone`,
    premiumText: (s) =>
      `${s.rankingBoards.freeLimit} with a free account, up to ${s.rankingBoards.memberLimit} for members`,
  },
  {
    key: "mock-draft-boards",
    name: "Mock draft ranking boards",
    summary: "Draft from your own rankings, or a staff member's, in any mock draft.",
    switchLabel: "Ranking boards in mock drafts are premium",
    switchHelp:
      "When on, only members can use their own rankings or a staff member's as their player order in a mock draft, from the paywall start date.",
    openText: () => "Free for everyone",
    premiumText: () => "For members only",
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

/** "before" is a switch that is on while the start date is still ahead. */
export type FeatureState = "free" | "before" | "on";

export function featureState(settings: MembershipSettings, key: FeatureKey, now: Date): FeatureState {
  if (settings.features[key]?.premium !== true) return "free";
  return isFeaturePremium(settings, key, now) ? "on" : "before";
}
