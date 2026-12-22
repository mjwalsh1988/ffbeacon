import type { Metadata } from "next";
import { cache } from "react";
import { after } from "next/server";
import type { DraftJobLeague } from "@/components/league-shell/draft-job";
import { isAccountSuspended } from "@/lib/account-tracking/suspension";
import { createClient } from "@/lib/supabase/server";
import type { LockedLeaguePage } from "@/lib/league-locked-pages";
import { allowLeagueReadCache } from "@/lib/league-read-cache";

/**
 * Who is reading a league page, and what a signed-out reader is told about a
 * page that needs an account (lib/league-locked-pages.ts).
 */

/**
 * The verified account id of the reader, or null. Once per request.
 *
 * getClaims, not getUser: the signature is checked locally against the
 * project's public key, so this is not a round trip (see
 * lib/supabase/middleware.ts). A token that does not verify yields no claims,
 * and the reader is treated as signed out.
 */
export const leagueReaderId = cache(async (): Promise<string | null> => {
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    const subject = data?.claims?.sub;
    return typeof subject === "string" && subject ? subject : null;
  } catch {
    // A broken session read is a signed-out reader, never a reason to open a
    // locked page or to skip the budget.
    return null;
  }
});

export async function leagueReaderSignedIn(): Promise<boolean> {
  return (await leagueReaderId()) !== null;
}

/** A stored league's name, and the facts that say where its Draft page is
 *  linked from (components/league-shell/draft-job.ts). */
export type StoredLeagueFacts = { name: string | null; draftLeague: DraftJobLeague };

/**
 * What the sign-in notice needs of a stored league, or null when we hold no
 * row (or the read failed). One indexed read of one row, and never a sync: a
 * signed-out request to a locked page must not be able to start one.
 */
export const storedLeagueFacts = cache(async (
  sleeperLeagueId: string,
): Promise<StoredLeagueFacts | null> => {
  if (!/^\d{1,32}$/.test(sleeperLeagueId)) return null;
  try {
    // A signed-out reader may be answered from memory, so a burst of requests
    // for one locked page is one read (lib/league-read-cache.ts).
    if (!(await leagueReaderId())) allowLeagueReadCache(sleeperLeagueId);
    const supabase = await createClient();
    const { data } = await supabase
      .from("leagues")
      .select(
        "name, status, draft_id:metadata->draft_id, last_scored_leg:metadata->settings->last_scored_leg",
      )
      .eq("sleeper_league_id", sleeperLeagueId)
      .maybeSingle();
    if (!data) return null;
    return {
      name: data.name ?? null,
      draftLeague: {
        status: data.status,
        draft_id: data.draft_id,
        settings: { last_scored_leg: data.last_scored_leg },
      },
    };
  } catch {
    return null;
  }
});

/** What a league page's title and share card need of a stored league. */
export type StoredMetadataLeague = {
  id: string;
  name: string;
  season: number;
  /** The league's Sleeper settings, as stored. */
  settings: Record<string, unknown> | null;
};

/**
 * The league a page's metadata names, or null when we hold no row, the id is
 * not an id, or the read failed. One select of one stored row, and never a
 * sync: metadata runs beside the page body without the body's refusals (a
 * suspended account, the league page budget) and also on a router prefetch, so
 * the body is the only thing that may start one.
 *
 * It claims nothing from the league page budget for the same reason.
 */
export const storedLeagueForMetadata = cache(async (
  sleeperLeagueId: string,
): Promise<StoredMetadataLeague | null> => {
  if (!/^\d{1,32}$/.test(sleeperLeagueId)) return null;
  try {
    // As storedLeagueFacts: a burst of signed-out requests is one read.
    if (!(await leagueReaderId())) allowLeagueReadCache(sleeperLeagueId);
    const supabase = await createClient();
    const { data } = await supabase
      .from("leagues")
      .select("id, name, season, settings:metadata->settings")
      .eq("sleeper_league_id", sleeperLeagueId)
      .maybeSingle();
    if (!data) return null;
    return {
      id: data.id,
      name: data.name,
      season: data.season,
      settings: (data.settings ?? null) as Record<string, unknown> | null,
    };
  } catch {
    return null;
  }
});

/**
 * Whether a locked page's metadata must come from stored values only: the
 * reader is signed out, or signed in on an account an admin suspended
 * (lib/account-tracking/suspension.ts). generateMetadata runs
 * beside the page body, so without this a suspended account refused by the body
 * could still start a league sync for the page title.
 *
 * It claims nothing from the league page budget: metadata also runs on a router
 * prefetch, which must not be counted (lib/league-view-gate.ts).
 */
async function storedMetadataOnly(): Promise<boolean> {
  const userId = await leagueReaderId();
  if (!userId) return true;
  return isAccountSuspended(userId, (task) => after(task));
}

/**
 * Metadata for a locked page when the reader is signed out or suspended, or
 * null when the page should build its own.
 *
 * A link preview crawler is a signed-out reader, and the preview is the part of
 * a locked page that still has to work for everyone: the title names the league
 * and the card carries the page's share image. Nothing here syncs or computes.
 */
export async function lockedLeagueMetadata(
  sleeperLeagueId: string,
  page: LockedLeaguePage,
  ogPath: string | null,
): Promise<Metadata | null> {
  if (!(await storedMetadataOnly())) return null;
  const name = (await storedLeagueFacts(sleeperLeagueId))?.name ?? null;
  const subject = page.id === "matchup" ? "Matchup" : page.label;
  const title = name ? `${name} ${subject}` : subject;
  const description = `${page.summary} Sign in with a free FF Beacon account to open it.`;
  return {
    title,
    description,
    // Never indexed: relevant only to the people in this league.
    robots: { index: false, follow: true },
    openGraph: {
      title,
      description,
      ...(ogPath ? { images: [{ url: ogPath, width: 1200, height: 630 }] } : {}),
    },
    twitter: ogPath
      ? { card: "summary_large_image", title, images: [ogPath] }
      : { card: "summary", title },
  };
}
