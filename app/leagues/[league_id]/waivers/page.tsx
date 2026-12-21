import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";
import { notFound } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { resolveSleeperViewer } from "@/lib/sleeper-handle/resolve";
import { viewerLinkUsername } from "@/lib/sleeper-handle/types";
import { LEAGUE_CORE_COLUMNS, pulseLeagueCore } from "@/lib/league-pulse";
import { resolveFormatSlug, resolveSourceSlug } from "@/lib/preferences";
import { resolveLeagueContext } from "@/lib/league-format-resolution";
import { loadLeagueHeaderActions } from "@/lib/league-header-data";
import { leagueMastheadProps } from "@/lib/league-masthead";
import { LeagueShell } from "@/components/league-shell";
import { leagueHref as buildLeagueHref, leaguePath } from "@/lib/league-links";
import { refuseLeagueView } from "@/components/league-view-refused";
import { lockedLeaguePage } from "@/lib/league-locked-pages";
import { loadSiteLayout } from "@/lib/site-layout/settings";
import { lockedLeagueMetadata } from "@/lib/league-reader";
import { loadViewerCandidates } from "@/lib/league-positional-war-data";
import { matchViewerRoster } from "@/lib/league-viewer";
import { loadFaabSettings } from "@/lib/faab/settings";
import { leagueUsesFaab } from "@/lib/league-waivers/faab-budget";
import { WaiversPanel } from "@/components/faab/waivers-panel";

/**
 * `/leagues/[id]/waivers`: the cockpit's Waivers job (CK-T231).
 *
 * The league's free agents and a FAAB bid for the one the reader picks, priced
 * against the reader's own roster with no connect step. Every figure comes from
 * the standalone calculator's own actions (app/actions/waivers.ts hands off to
 * app/tools/faab/actions.ts), so the bid here is the bid /tools/faab gives for
 * the same league, roster and player.
 *
 * FORMAT IS THE LEAGUE'S, SOURCE IS THE READER'S. The page resolves the source
 * once and hands that same slug to `resolveLeagueContext` for the masthead and
 * to the panel for both actions, so the masthead, the list and the bid sit on
 * one board.
 *
 * WHOSE TEAM. The reader's own saved handle, matched against the stored rosters
 * with `matchViewerRoster`, the same rule the server action applies. A
 * `?username=` link changes the shell's viewer as on every sibling page, never
 * the roster a bid is priced for.
 *
 * Ships dark behind the admin switch `layout.cockpit.leagueJobs`.
 */

export const dynamic = "force-dynamic";

/** The core sync and the league row, once per request (as on Lineups). */
const getSyncedLeague = cache(async (sleeperLeagueId: string) => {
  const pulse = await pulseLeagueCore(createAdminClient(), sleeperLeagueId);
  if (!pulse.ok) return null;

  const league =
    pulse.league ??
    (
      await (
        await createClient()
      )
        .from("leagues")
        .select(LEAGUE_CORE_COLUMNS)
        .eq("sleeper_league_id", sleeperLeagueId)
        .maybeSingle()
    ).data;
  return league ? { league, cached: pulse.cached } : null;
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ league_id: string }>;
}): Promise<Metadata> {
  const { league_id } = await params;
  // Signed out: the preview card only, from the stored row, with no sync
  // (lib/league-locked-pages.ts).
  const lockedMetadata = await lockedLeagueMetadata(
    league_id,
    lockedLeaguePage("waivers"),
    `/api/og/league/${league_id}`,
  );
  if (lockedMetadata) return lockedMetadata;
  // Switch off: the page answers notFound, so no league sync for its title.
  if (!(await loadSiteLayout()).cockpit.leagueJobs) return {};
  const synced = await getSyncedLeague(league_id);
  if (!synced) return { title: "League not found" };
  const league = synced.league;

  const title = `${league.name} Waivers`;
  const description = `The free agents in ${league.name}, and a FAAB bid priced against your own roster.`;
  const ogPath = `/api/og/league/${league_id}`;
  return {
    title,
    description,
    // Never indexed: relevant only to the people in this league.
    robots: { index: false, follow: true },
    openGraph: {
      title,
      description,
      images: [{ url: ogPath, width: 1200, height: 630 }],
    },
    twitter: { card: "summary_large_image", title, images: [ogPath] },
  };
}

export default async function LeagueWaiversPage({
  params,
  searchParams,
}: {
  params: Promise<{ league_id: string }>;
  searchParams: Promise<{ username?: string; source?: string }>;
}) {
  const { league_id: sleeperLeagueId } = await params;
  // The league page budget (lib/league-view-gate.ts). First, before any read:
  // the guard test allows nothing to be awaited ahead of it, the switch
  // included. So with the switch off a signed-out reader still meets the
  // sign-in notice here, and the 404 comes after sign in.
  const refused = await refuseLeagueView(
    sleeperLeagueId,
    lockedLeaguePage("waivers"),
    searchParams,
  );
  if (refused) return refused;
  if (!(await loadSiteLayout()).cockpit.leagueJobs) notFound();

  const sp = await searchParams;
  const adminClient = createAdminClient();
  const synced = await getSyncedLeague(sleeperLeagueId);
  if (!synced) notFound();
  const { league, cached: pulseCached } = synced;

  const supabase = await createClient();

  // The shell's viewer (URL first, as on every sibling), the reader's own
  // saved handle (whose team a bid is priced for), and the source preference.
  const [viewer, ownViewer, resolvedSource] = await Promise.all([
    resolveSleeperViewer(supabase, sp.username),
    resolveSleeperViewer(supabase, undefined),
    resolveSourceSlug(supabase, sp.source),
  ]);
  const linkUsername = viewerLinkUsername(viewer);
  // The one source slug for the masthead and both actions.
  const sourceSlug = resolvedSource.slug;

  const sleeperLeague = league.metadata as unknown as Parameters<typeof resolveLeagueContext>[1];

  const [{ otherLeagues }, context, candidates, faabSettings, headerFormat] = await Promise.all([
    loadLeagueHeaderActions(
      supabase,
      league.id,
      sleeperLeagueId,
      viewer,
      league.season != null ? String(league.season) : null,
    ),
    resolveLeagueContext(adminClient, sleeperLeague, sourceSlug),
    loadViewerCandidates(supabase, league.id),
    loadFaabSettings(adminClient),
    resolveFormatSlug(supabase, undefined),
  ]);

  const mastheadProps = leagueMastheadProps(league, context, pulseCached);
  const leagueHref = buildLeagueHref(sleeperLeagueId, "", linkUsername);

  const ownRosterId = ownViewer
    ? matchViewerRoster(candidates, ownViewer.username, null, ownViewer.sleeperUserId)
    : null;
  const usesFaab = leagueUsesFaab(league.metadata);
  // The calculator's header format stands in only for a league with no board.
  const formatSlug = context.formatSlug ?? headerFormat.slug;
  const formatName = context.coverage !== "none" ? context.formatDisplay : "this league's format";

  return (
    <LeagueShell
      sleeperLeagueId={sleeperLeagueId}
      activeTab="waivers"
      viewer={viewer}
      homeHref={
        linkUsername
          ? `/tools/league-pulse?username=${encodeURIComponent(linkUsername)}`
          : "/tools/league-pulse"
      }
      crumbs={[{ label: league.name, href: leagueHref }, { label: "Waivers" }]}
      copyHref={leaguePath(sleeperLeagueId, "/waivers")}
      copyAriaLabel="Copy link to this league's waivers"
      otherLeagues={otherLeagues}
      masthead={mastheadProps}
    >
      {/* The masthead owns this page's h1 (the league name). */}
      <section aria-labelledby="waivers-heading">
        <p className="ss-kicker">FAAB Calculator</p>
        <h2 id="waivers-heading" className="ss-display mt-2 text-[28px] text-ink sm:text-[32px]">
          Waivers
        </h2>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-ink-muted">
          Pick a free agent and we price a bid against your roster: what to bid, your chance to
          win him and when to walk away.
        </p>

        {ownRosterId === null ? (
          <p className="mt-6 max-w-2xl text-base leading-normal text-ink">
            {ownViewer
              ? `We could not find a team owned by ${ownViewer.username} in this league, so there is no roster to price a bid against here. `
              : "Save your Sleeper username in your account and we can find your team in this league. "}
            <Link href="/tools/faab" className="ss-link">
              Price a bid by hand in the FAAB Calculator
            </Link>
            .
          </p>
        ) : !usesFaab ? (
          <p className="mt-6 max-w-2xl text-base leading-normal text-ink">
            This league does not use a FAAB budget, so there is no bid to price here.
          </p>
        ) : (
          <WaiversPanel
            sleeperLeagueId={sleeperLeagueId}
            formatSlug={formatSlug}
            formatName={formatName}
            sourceSlug={sourceSlug}
            leagueModeNotice={faabSettings.copy.leagueModeNotice}
          />
        )}

        <p className="mt-8 border-t border-line pt-4">
          <Link href="/tools/free-agent-finder" className="ss-link inline-flex min-h-11 items-center">
            Check one player across all my leagues
          </Link>
        </p>
      </section>
    </LeagueShell>
  );
}
