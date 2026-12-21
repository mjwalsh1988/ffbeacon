import { FFBEACON_SOURCE_SLUG } from "@/lib/signal-check/format";

/**
 * Who Should I Start is a decision tool. Owner rule, 2026-12-21: with a league
 * in context it always prices on FF Beacon values and on that league's own
 * format (the closest format FF Beacon publishes when it does not publish the
 * league's exact scoring). The format and source chosen in the site header
 * apply only when no league is in context.
 *
 * `league` is the resolved league context (null when no league is in the
 * address or its stored row is missing). With coverage "none" there is no
 * league format to use, so the header's format stays, still on FF Beacon values.
 * Pure: no reads, so the rule is testable without rendering the page.
 */
export type StartSitValueInputs = {
  formatSlug: string;
  sourceSlug: string | null;
  /** True when a league decided the pair, so the header choices were ignored. */
  leagueForced: boolean;
};

export function pickStartSitValueInputs({
  league,
  headerFormatSlug,
  readerSourceSlug,
}: {
  league: { coverage: "exact" | "fallback" | "none"; formatSlug: string | null } | null;
  headerFormatSlug: string;
  readerSourceSlug: string | null;
}): StartSitValueInputs {
  if (!league) {
    return { formatSlug: headerFormatSlug, sourceSlug: readerSourceSlug, leagueForced: false };
  }
  const formatSlug =
    league.coverage !== "none" && league.formatSlug ? league.formatSlug : headerFormatSlug;
  return { formatSlug, sourceSlug: FFBEACON_SOURCE_SLUG, leagueForced: true };
}
