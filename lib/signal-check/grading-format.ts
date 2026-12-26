/**
 * The board a league's trade is graded on: its exact format when FF Beacon
 * prices it, else the closest one an admin has not disabled, never crossing
 * redraft and dynasty. Null when there is no such board.
 *
 * Throws when the format cannot be read, so an outage is never answered as "this
 * league has no board".
 *
 * One function for the calculator's league mode (which prices its running totals
 * on this board) and the grader, so the totals and the verdict cannot drift.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { SleeperLeague } from "@/lib/sleeper";
import {
  deriveLeagueFormat,
  mapToFormatSlug,
  pickClosestSupportedFormat,
} from "@/lib/sleeper-to-format";
import { resolveFormat, supportedFormatCandidates } from "./format";
import type { ResolvedFormat, SignalCheckSettings } from "./types";

export async function resolveGradingFormat(
  admin: SupabaseClient<Database>,
  sleeperLeague: SleeperLeague,
  /** Read only when the exact board is missing, for the disabled list. */
  loadSettings: () => Promise<SignalCheckSettings>,
): Promise<ResolvedFormat | null> {
  const derived = deriveLeagueFormat(sleeperLeague);
  const exactSlug = mapToFormatSlug(derived);
  const strict = { throwOnReadError: true };
  const exact = exactSlug ? await resolveFormat(admin, exactSlug, strict) : null;
  if (exact) return exact;
  const candidates = await supportedFormatCandidates(admin, await loadSettings(), strict);
  const closest = pickClosestSupportedFormat(derived, candidates);
  return closest ? resolveFormat(admin, closest.slug, strict) : null;
}
