import type { Metadata } from "next";
import Link from "next/link";
import { cache, Suspense } from "react";
import { notFound } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { resolveSleeperViewer } from "@/lib/sleeper-handle/resolve";
import { viewerLinkUsername } from "@/lib/sleeper-handle/types";
import { LEAGUE_CORE_COLUMNS, pulseLeagueCore } from "@/lib/league-pulse";
import { resolveLeagueContext } from "@/lib/league-format-resolution";
import { FFBEACON_SOURCE_SLUG } from "@/lib/signal-check/format";
import { loadLeagueHeaderActions } from "@/lib/league-header-data";
import { leagueMastheadProps } from "@/lib/league-masthead";
import { LeagueShell } from "@/components/league-shell";
import { leagueHref as buildLeagueHref, leaguePath } from "@/lib/league-links";
import { refuseLeagueView } from "@/components/league-view-refused";
import { lockedLeaguePage } from "@/lib/league-locked-pages";
import { loadSiteLayout } from "@/lib/site-layout/settings";
import { lockedLeagueMetadata, storedLeagueForMetadata } from "@/lib/league-reader";
import { loadOnTheClockSettings } from "@/lib/on-the-clock/settings";
import { ffbeaconFormatCandidatesOrNull } from "@/lib/on-the-clock/format-detect";
import { loadViewerCandidates } from "@/lib/league-positional-war-data";
import { buildLeagueCard } from "@/lib/on-the-clock/league-card";
import { currentNflSeason, type SleeperLeague } from "@/lib/sleeper";
import { FeatureOffNotice } from "@/app/tools/on-the-clock/feature-off-notice";
import { loadRoomProps } from "@/app/tools/on-the-clock/load-room-props";
import { DraftRoom } from "./draft-room";
import { draftReaderIdentity, ownerIdForHandle } from "./reader-identity";

/**
 * `/leagues/[id]/draft`: the On The Clock draft room for this league's draft,
 * with no connect step and no league list (CK-T305).
 *
 * The room is the one /tools/on-the-clock renders. Its league card is built from
 * the stored Sleeper league object, the same mapping the tool's league lookup
 * uses, and it always prices on FF Beacon values (owner decision 2026-12-21),
 * so the masthead resolves on that source too.
 *
 * WHOSE TEAM. The reader's own saved handle, for the room and every link and
 * report it makes (./reader-identity.ts). A `?username=` link changes the
 * shell's viewer as on every sibling page.
 *
 * Ships dark behind the admin switch `layout.cockpit.draftTab`.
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
  // Switch off: the page answers notFound for everyone, so it gets no preview
  // card and no league sync for its title.
  if (!(await loadSiteLayout()).cockpit.draftTab) {
    return { title: "League not found", robots: { index: false, follow: true } };
  }
  // Signed out: the preview card only, from the stored row, with no sync
  // (lib/league-locked-pages.ts).
  const lockedMetadata = await lockedLeagueMetadata(
    league_id,
    lockedLeaguePage("draft"),
    `/api/og/league/${league_id}`,
  );
  if (lockedMetadata) return lockedMetadata;
  const league = await storedLeagueForMetadata(league_id);
  if (!league) return { title: "Draft", robots: { index: false, follow: true } };

  const title = `${league.name} Draft`;
  const description = `Live draft help for ${league.name}: with pick suggestions and the full board.`;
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

export default async function LeagueDraftPage({
  params,
  searchParams,
}: {
  params: Promise<{ league_id: string }>;
  searchParams: Promise<{ username?: string; view?: string }>;
}) {
  const { league_id: sleeperLeagueId } = await params;
  // The switch comes first (owner decision 2026-12-21): while it is off this
  // address does not exist for anyone, signed in or out.
  if (!(await loadSiteLayout()).cockpit.draftTab) notFound();
  // The league page budget (lib/league-view-gate.ts), before any league read.
  const refused = await refuseLeagueView(
    sleeperLeagueId,
    lockedLeaguePage("draft"),
    searchParams,
  );
  if (refused) return refused;

  const sp = await searchParams;
  const adminClient = createAdminClient();
  const synced = await getSyncedLeague(sleeperLeagueId);
  if (!synced) notFound();
  const { league, cached: pulseCached } = synced;

  const supabase = await createClient();

  // The shell's viewer (URL first, as on every sibling) and the reader's own
  // saved handle (whose team the room treats as theirs).
  const [viewer, ownViewer, settings] = await Promise.all([
    resolveSleeperViewer(supabase, sp.username),
    resolveSleeperViewer(supabase, undefined),
    loadOnTheClockSettings(adminClient),
  ]);
  const linkUsername = viewerLinkUsername(viewer);
  const sleeperLeague = league.metadata as unknown as SleeperLeague;

  const reader = draftReaderIdentity({
    sleeperLeagueId,
    ownViewer,
    linkUsername,
    requestedUsername: sp.username,
  });
  // Whether there is a room to show, known before any of its reads start.
  const showRoom =
    settings.feature.enabled &&
    typeof sleeperLeague.draft_id === "string" &&
    sleeperLeague.draft_id.length > 0;

  // A saved handle whose Sleeper id was never stored (saved before the id
  // column, backfill not yet run) would leave the room unable to tell which
  // team is the reader's. Only then, match the handle against the league's
  // stored owners, the rule every sibling page uses. Stored rows, no Sleeper.
  const needsOwnerLookup = showRoom && ownViewer !== null && !ownViewer.sleeperUserId;

  const [{ otherLeagues }, context, formatCandidates, roomProps, ownerCandidates] = await Promise.all([
    loadLeagueHeaderActions(
      supabase,
      league.id,
      sleeperLeagueId,
      viewer,
      league.season != null ? String(league.season) : null,
    ),
    resolveLeagueContext(adminClient, sleeperLeague, FFBEACON_SOURCE_SLUG),
    showRoom ? ffbeaconFormatCandidatesOrNull(adminClient) : null,
    showRoom ? loadRoomProps(adminClient, supabase, reader.roomUsername) : null,
    needsOwnerLookup ? loadViewerCandidates(supabase, league.id) : null,
  ]);
  const initialUserId =
    reader.initialUserId ??
    (ownerCandidates && ownViewer
      ? ownerIdForHandle(ownerCandidates, ownViewer.username)
      : null);

  const mastheadProps = leagueMastheadProps(league, context, pulseCached);
  const leagueHref = buildLeagueHref(sleeperLeagueId, "", linkUsername);

  const card = formatCandidates ? buildLeagueCard(sleeperLeague, formatCandidates) : null;
  // A failed format read is not "no format" and not "no draft": the room is
  // due, but the page could not load what it needs to open it.
  const formatsFailed = showRoom && formatCandidates === null;
  const draftHref = buildLeagueHref(sleeperLeagueId, "/draft", linkUsername);

  return (
    <LeagueShell
      sleeperLeagueId={sleeperLeagueId}
      activeTab="draft"
      viewer={viewer}
      homeHref={
        linkUsername
          ? `/tools/league-pulse?username=${encodeURIComponent(linkUsername)}`
          : "/tools/league-pulse"
      }
      crumbs={[{ label: league.name, href: leagueHref }, { label: "Draft" }]}
      copyHref={leaguePath(sleeperLeagueId, "/draft")}
      copyAriaLabel="Copy link to this league's draft"
      otherLeagues={otherLeagues}
      masthead={{ ...mastheadProps, sourceIsFixed: true, namesDraftRoomSource: showRoom }}
    >
      {/* The masthead owns this page's h1 (the league name). */}
      {!settings.feature.enabled ? (
        <FeatureOffNotice />
      ) : formatsFailed ? (
        <section aria-labelledby="draft-heading">
          <h2 id="draft-heading" className="ss-display text-[28px] text-ink sm:text-[32px]">
            The draft room could not load
          </h2>
          <p className="mt-4 max-w-2xl text-base leading-normal text-ink">
            We could not read the league formats just now. Your draft is not affected.
          </p>
          <p className="mt-4">
            <Link href={draftHref} className="ss-link inline-flex min-h-11 items-center">
              Try the draft room again
            </Link>
          </p>
        </section>
      ) : card && roomProps ? (
        <Suspense fallback={null}>
          <DraftRoom
            backHref={leagueHref}
            league={card}
            initialUserId={initialUserId}
            defaultSeason={currentNflSeason()}
            realtimeEnabled={settings.sync.realtimeEnabled}
            autoRefreshEnabled={settings.sync.autoRefreshEnabled}
            autoRefreshSeconds={settings.sync.autoRefreshSeconds}
            settings={settings}
            myTeamHref={reader.myTeamHref}
            {...roomProps}
          />
        </Suspense>
      ) : (
        <section aria-labelledby="draft-heading">
          <h2 id="draft-heading" className="ss-display text-[28px] text-ink sm:text-[32px]">
            No draft is scheduled for this league
          </h2>
          <p className="mt-4 max-w-2xl text-base leading-normal text-ink">
            Sleeper has no draft set up for this league yet.
          </p>
          <p className="mt-4">
            <Link href={leagueHref} className="ss-link inline-flex min-h-11 items-center">
              League overview
            </Link>
          </p>
        </section>
      )}
    </LeagueShell>
  );
}
