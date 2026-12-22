/**
 * What a league in the address changes about a start/sit board: the pair that
 * prices it and the scoring that projects it. One loader for the page, its
 * share image metadata and app/api/og/start-sit, so a shared card cannot show
 * a different figure from the board it links to.
 *
 * Reads the stored leagues row only: no Sleeper request. The row is public
 * (leagues_select_public), and nothing here returns the league's name.
 */

import { SLEEPER_ID_PATTERN } from "@/lib/breakdown/league-mode";
import { resolveLeagueContext } from "@/lib/league-format-resolution";
import type { ScoringSettings } from "@/lib/league-scoring";
import { FFBEACON_SOURCE_SLUG } from "@/lib/signal-check/format";
import type { SleeperLeague } from "@/lib/sleeper";
import { pickStartSitValueInputs } from "@/lib/start-sit-league-values";
import type { createAdminClient } from "@/lib/supabase/server";

export async function loadStartSitLeagueInputs(
  admin: ReturnType<typeof createAdminClient>,
  sleeperLeagueId: string | null | undefined,
  header: { formatSlug: string; sourceSlug: string | null },
) {
  const { data: row, error } =
    sleeperLeagueId && SLEEPER_ID_PATTERN.test(sleeperLeagueId)
      ? await admin
          .from("leagues")
          .select("id, metadata, scoring_settings")
          .eq("sleeper_league_id", sleeperLeagueId)
          .maybeSingle()
      : { data: null, error: null };
  const leagueContext = row
    ? await resolveLeagueContext(admin, row.metadata as unknown as SleeperLeague, FFBEACON_SOURCE_SLUG)
    : null;

  return {
    /** True when the row could not be read, which is not the same as no such league. */
    failed: Boolean(error),
    found: Boolean(row),
    leagueContext,
    // The league's own rules score the points whenever its row was found, even
    // when a coverage gap left the header's format pricing the board.
    leagueScoring: (row?.scoring_settings ?? null) as ScoringSettings | null,
    valueInputs: pickStartSitValueInputs({
      league: leagueContext
        ? { coverage: leagueContext.coverage, formatSlug: leagueContext.formatSlug }
        : null,
      headerFormatSlug: header.formatSlug,
      readerSourceSlug: header.sourceSlug,
    }),
  };
}
