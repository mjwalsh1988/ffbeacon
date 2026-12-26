/**
 * Format + source resolution for Signal Check.
 *
 * V1 uses FF Beacon Values only (source slug "ffbeacon"). The supported manual
 * format list is the intersection of: FF Beacon's supported_format_slugs
 * (source_registry), active format_configs, and the admin disabled list. Picks
 * are dynasty-only: allowsPicks is derived purely from format_configs.league_type.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { ResolvedFormat, SignalCheckSettings } from "./types";
import type { FormatCandidate } from "@/lib/sleeper-to-format";

type Client = SupabaseClient<Database>;

export const FFBEACON_SOURCE_SLUG = "ffbeacon";
export const FFBEACON_SOURCE_DISPLAY = "FF Beacon";

export interface SupportedFormatOption {
  slug: string;
  display: string;
  leagueType: string;
  allowsPicks: boolean;
  displayOrder: number | null;
}

export interface FormatReadOptions {
  /**
   * Throw when a read fails. Without it a failed read answers like an empty one,
   * which a caller must never put in front of a reader as a fact.
   */
  throwOnReadError?: boolean;
}

function checkRead(
  error: { message: string } | null | undefined,
  options: FormatReadOptions | undefined,
): void {
  if (error && options?.throwOnReadError) {
    throw new Error(`format read failed: ${error.message}`);
  }
}

/**
 * Resolve a single format slug to a ResolvedFormat. Returns null when the slug
 * is unknown, inactive, or not supported by FF Beacon Values.
 */
export async function resolveFormat(
  supabase: Client,
  slug: string,
  options?: FormatReadOptions,
): Promise<ResolvedFormat | null> {
  const { data: fc, error } = await supabase
    .from("format_configs")
    .select("id, slug, display_name, league_type, is_active")
    .eq("slug", slug)
    .maybeSingle();
  checkRead(error, options);
  if (!fc || !fc.is_active) return null;

  const supported = await ffbeaconSupportedSlugs(supabase, options);
  if (supported && !supported.includes(fc.slug)) return null;

  return {
    slug: fc.slug,
    display: fc.display_name,
    configId: fc.id,
    leagueType: fc.league_type,
    allowsPicks: fc.league_type === "dynasty",
  };
}

/**
 * The supported, active, non-disabled formats as fallback candidates, carrying
 * the structural flags (scoring/superflex/TEP) the closeness picker scores
 * against. Used to approximate a Sleeper league whose exact format FF Beacon
 * does not publish values for yet.
 */
export async function supportedFormatCandidates(
  supabase: Client,
  settings: SignalCheckSettings,
  options?: FormatReadOptions,
): Promise<FormatCandidate[]> {
  const supported = await ffbeaconSupportedSlugs(supabase, options);
  const { data, error } = await supabase
    .from("format_configs")
    .select("slug, display_name, league_type, scoring_type, is_superflex, te_premium_bonus, display_order")
    .eq("is_active", true)
    .order("display_order", { ascending: true });
  checkRead(error, options);

  const disabled = new Set(settings.disabledFormatSlugs);
  return (data ?? [])
    .filter((fc) => (supported ? supported.includes(fc.slug) : true))
    .filter((fc) => !disabled.has(fc.slug))
    .map((fc) => ({
      slug: fc.slug,
      display: fc.display_name,
      league_type: fc.league_type,
      scoring_type: fc.scoring_type,
      is_superflex: fc.is_superflex,
      is_tep: fc.te_premium_bonus > 0,
      display_order: fc.display_order,
    }));
}

/** FF Beacon's supported_format_slugs (null means "all formats"). */
async function ffbeaconSupportedSlugs(
  supabase: Client,
  options?: FormatReadOptions,
): Promise<string[] | null> {
  const { data, error } = await supabase
    .from("source_registry")
    .select("supported_format_slugs")
    .eq("slug", FFBEACON_SOURCE_SLUG)
    .maybeSingle();
  checkRead(error, options);
  return (data?.supported_format_slugs as string[] | null) ?? null;
}

/**
 * The list of formats a user may pick in the manual builder: FF Beacon
 * supported, active, and not admin-disabled. Ordered by display_order.
 */
export async function supportedFormats(
  supabase: Client,
  settings: SignalCheckSettings,
): Promise<SupportedFormatOption[]> {
  const supported = await ffbeaconSupportedSlugs(supabase);
  const { data } = await supabase
    .from("format_configs")
    .select("slug, display_name, league_type, is_active, display_order")
    .eq("is_active", true)
    .order("display_order", { ascending: true });

  const disabled = new Set(settings.disabledFormatSlugs);
  return (data ?? [])
    .filter((fc) => (supported ? supported.includes(fc.slug) : true))
    .filter((fc) => !disabled.has(fc.slug))
    .map((fc) => ({
      slug: fc.slug,
      display: fc.display_name,
      leagueType: fc.league_type,
      allowsPicks: fc.league_type === "dynasty",
      displayOrder: fc.display_order,
    }));
}
