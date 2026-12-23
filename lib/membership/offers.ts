/** Which ad each league page gets (docs/beacon-plus-design.md 4.8). Pure. */
import type { LeagueTabId } from "@/components/league-shell/nav-items";

export type PlusVariant = "before" | "after";

type TabOffer = {
  /** The membership ad for a non-member. `before` is whether it shows ahead of the paywall date. */
  membership?: { block: "overview" | "note"; before: boolean; heading: string; sentence: string };
  /** The team review note, and who sees it. */
  review?: { who: "everyone" | "members"; heading: string; sentence: string };
  /** A review row under whatever the page shows. */
  reviewRow?: boolean;
};

const note = (heading: string, sentence: string, before = false) => ({
  block: "note" as const,
  before,
  heading,
  sentence,
});

const WEAKEST = note("Find your weakest position", "A Game Plan grades every position on your team against this league.");
const LONGER = note("Look past this week", "A Game Plan names who on your roster to sell, keep and cut.");

export const LEAGUE_TAB_OFFERS: Partial<Record<LeagueTabId, TabOffer>> = {
  overview: { membership: { block: "overview", before: true, heading: "", sentence: "" }, reviewRow: true },
  "power-pulse": {
    membership: note("What to do about your ranking", "A Game Plan turns where you rank into three priorities for your roster.", true),
  },
  leaderboards: { membership: WEAKEST },
  "positional-war": { membership: WEAKEST },
  lineups: { membership: LONGER },
  matchups: { membership: LONGER },
  waivers: { membership: note("Some needs take a trade", "A Game Plan lists players on other rosters who fill your weakest spots.") },
  "trade-ideas": {
    membership: note("Know who to call first", "A Game Plan picks the two managers whose rosters fit yours and says why.", true),
    review: {
      who: "members",
      heading: "Not sure which deal to send?",
      sentence: "We read your roster and write back with the trades we would offer, and to whom.",
    },
  },
  teams: {
    review: {
      who: "everyone",
      heading: "Have a person read this team",
      sentence: "We read the roster and your league's values, then write you two or three trades to offer.",
    },
  },
  decisions: {
    review: {
      who: "everyone",
      heading: "Have a person look at your season",
      sentence: "We read your roster and your league's numbers, then write back with what to change.",
    },
  },
};

export type Offer = {
  membership: { block: "overview" | "note"; variant: PlusVariant; heading: string; sentence: string } | null;
  reviewNote: { heading: string; sentence: string } | null;
  reviewRow: boolean;
};

export function offerFor({
  tab,
  salesEnabled,
  premiumNow,
  isMember,
  hasPendingMembershipOrder,
}: {
  tab: LeagueTabId;
  salesEnabled: boolean;
  premiumNow: boolean;
  isMember: boolean;
  hasPendingMembershipOrder: boolean;
}): Offer {
  const entry = LEAGUE_TAB_OFFERS[tab];
  const variant: PlusVariant = premiumNow ? "after" : "before";
  const m = entry?.membership;
  const sells = salesEnabled && !isMember && !hasPendingMembershipOrder;
  const r = entry?.review;
  return {
    membership:
      m && sells && (premiumNow || m.before)
        ? { block: m.block, variant, heading: m.heading, sentence: m.sentence }
        : null,
    reviewNote: r && (r.who === "everyone" || isMember) ? { heading: r.heading, sentence: r.sentence } : null,
    reviewRow: entry?.reviewRow ?? false,
  };
}
