import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { LEAGUE_CORE_COLUMNS, pulseLeagueCore, pulseLeagueDerived } from "@/lib/league-pulse";
import { LeagueLoadError } from "@/components/league-load-error";
import { resolveSleeperViewer } from "@/lib/sleeper-handle/resolve";
import { viewerLinkUsername } from "@/lib/sleeper-handle/types";
import { formatTeamLabel } from "@/lib/team-label";
import { resolveSourceSlug } from "@/lib/preferences";
import { resolveLeagueContext } from "@/lib/league-format-resolution";
import { loadLeagueTeamCards } from "@/lib/league-view-data";
import { loadPowerPulseView } from "@/lib/league-power-pulse-data";
import { loadLeagueReadiness } from "@/lib/league-readiness";
import { loadLeagueHeaderActions } from "@/lib/league-header-data";
import type { SleeperLeague } from "@/lib/sleeper";
import { TeamCard } from "@/components/team-card";
import { PicksToggle } from "@/components/picks-toggle";
import { LeagueShell } from "@/components/league-shell";
import { leagueMastheadProps } from "@/lib/league-masthead";
import { leagueHref as buildLeagueHref, leaguePath } from "@/lib/league-links";
import { whoShouldIStartHref } from "@/lib/who-should-i-start-href";
import { refuseLeagueView } from "@/components/league-view-refused";
import { ChoppedState } from "@/components/league-season/chopped-state";
import { loadChoppedOutTeam } from "@/lib/chopped/reader-out";
import { matchViewerRoster } from "@/lib/league-viewer";
import { ShareStrip } from "@/components/share-strip";
import {
  leagueReaderSignedIn,
  missingLeagueMetadata,
  storedLeagueForMetadata,
} from "@/lib/league-reader";
import { TeamNotFound } from "@/components/team-not-found";
import { LeagueSignInPanel } from "@/components/league-sign-in-panel";

export const dynamic = "force-dynamic";

type Params = Promise<{ league_id: string; roster_id: string }>;
type Search = Promise<{ source?: string; username?: string; picks?: string }>;

/**
 * The core sync and the league row, once per request.
 *
 * This page used to read the leagues row without syncing, so a league nobody
 * had opened yet was a 404 here and a league opened last week served last
 * week's roster. It now goes through the same core sync every other section
 * route uses. Cached (React's per-request `cache()`, not the Next data cache).
 * The page body only: generateMetadata reads the stored row and never syncs.
 * Returns `{ ok: false }` for a failed sync, so the body can show the branded
 * retry state rather than a 404 for what may be a Sleeper outage.
 */
const getSyncedLeague = cache(async (sleeperLeagueId: string) => {
  const pulse = await pulseLeagueCore(createAdminClient(), sleeperLeagueId);
  if (!pulse.ok) return { ok: false as const };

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
  return { ok: true as const, league: league ?? null, cached: pulse.cached };
});

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Search;
}): Promise<Metadata> {
  const { league_id, roster_id } = await params;
  const missing = await missingLeagueMetadata(league_id);
  if (missing) return missing;
  const { source: sourceParam, picks: picksParam } = await searchParams;
  const supabase = await createClient();
  // Stored rows only: the body is the one thing that syncs.
  const league = await storedLeagueForMetadata(league_id);
  if (!league) return { title: "Team", robots: { index: false, follow: true } };
  const { data: roster } = await supabase
    .from("rosters")
    .select("id, owner_user_id")
    .eq("league_id", league.id)
    .eq("sleeper_roster_id", Number(roster_id))
    .maybeSingle();
  if (!roster) return { title: "Team not found", robots: { index: false, follow: true } };
  const { data: user } = roster.owner_user_id
    ? await supabase
        .from("league_users")
        .select("display_name, team_name")
        .eq("league_id", league.id)
        .eq("sleeper_user_id", roster.owner_user_id)
        .maybeSingle()
    : { data: null };
  const teamName = formatTeamLabel({
    teamName: user?.team_name,
    username: user?.display_name,
    sleeperRosterId: roster_id,
  });
  const title = `${teamName}, ${league.name}`;
  const description = `Roster, draft picks, and value breakdown for ${teamName} in ${league.name}.`;
  // The share image carries the reader's resolved source (and the picks
  // decision), the same query the card's own copy-image link builds in
  // components/team-card.tsx, so the preview matches the page it came from.
  const resolvedSource = await resolveSourceSlug(supabase, sourceParam);
  const ogQuery = new URLSearchParams();
  if (resolvedSource.slug) ogQuery.set("source", resolvedSource.slug);
  if (picksParam === "off") ogQuery.set("picks", "off");
  const ogSuffix = ogQuery.toString();
  const ogPath = `/api/og/team/${league_id}/${roster_id}${ogSuffix ? `?${ogSuffix}` : ""}`;
  return {
    title,
    description,
    // Never indexed: relevant only to the people in this league. See
    // app/leagues/[league_id]/page.tsx and section 7 of
    // docs/seo/who-should-i-start-and-site-seo-plan.md.
    robots: { index: false, follow: true },
    openGraph: {
      title,
      description,
      images: [{ url: ogPath, width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogPath],
    },
  };
}

export default async function TeamDetailPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Search;
}) {
  const { league_id: sleeperLeagueId, roster_id } = await params;
  // The league page budget (lib/league-view-gate.ts). First, before any read.
  const refused = await refuseLeagueView(sleeperLeagueId);
  if (refused) return refused;
  // A team's roster is public. Its values, ranks and status tag need an
  // account (lib/league-locked-pages.ts), so a signed-out reader takes the
  // same path as a league with no value coverage: names and records only.
  const signedIn = await leagueReaderSignedIn();
  const {
    source: sourceParam,
    username: usernameParam,
    picks: picksParam,
  } = await searchParams;
  const sleeperRosterId = Number(roster_id);
  if (!Number.isFinite(sleeperRosterId)) notFound();

  const supabase = await createClient();

  // Who this page is acting for: the ?username= handle when there is one,
  // otherwise the reader's own saved handle (lib/sleeper-handle/resolve.ts).
  // `linkUsername` is what a link built here may carry, which is the handle
  // only when the reader arrived on one.
  const viewer = await resolveSleeperViewer(supabase, usernameParam);
  const linkUsername = viewerLinkUsername(viewer);
  const adminClient = createAdminClient();

  // Same core sync as every other section route.
  // A failed sync is the branded retry state, not a 404: Sleeper answers a
  // missing league and an outage the same way (components/league-load-error.tsx).
  const synced = await getSyncedLeague(sleeperLeagueId);
  if (!synced.ok) return <LeagueLoadError />;
  const league = synced.league;
  if (!league) notFound();

  // The derived half: transaction history, the trade-value rankings the team
  // card's rank reads, and Power Pulse, whose status tag this page shows.
  // includePositionalWar: false, because nothing on this page renders a curve.
  // Coalesced and TTL-gated, so a warm league pays a few cheap checks.
  await pulseLeagueDerived(adminClient, league.id, {
    resynced: !synced.cached,
    includePositionalWar: false,
  });

  // Source respects the user's selection; format is derived from the
  // league's actual Sleeper settings, NOT the user's global format toggle.
  // See CLAUDE.md → League Pulse Format Resolution.
  const resolvedSource = await resolveSourceSlug(supabase, sourceParam);
  const sleeperLeague = (league.metadata ?? {}) as unknown as SleeperLeague;
  const context = await resolveLeagueContext(
    adminClient,
    sleeperLeague,
    resolvedSource.slug,
  );

  const formatConfigId =
    !signedIn || context.coverage === "none" ? null : context.formatConfigId;
  const effectiveSourceSlug =
    !signedIn || context.coverage === "none" ? null : context.sourceSlug;

  // Draft picks only carry value in dynasty leagues, so the "Include draft
  // picks" toggle is dynasty-only and matches the league overview. Default ON;
  // `?picks=off` shows player value only. Redraft forces picks off.
  const isDynasty = context.derived.league_type === "dynasty";
  const includePicks = signedIn && isDynasty ? picksParam !== "off" : false;
  const showPicksToggle = signedIn && isDynasty && context.coverage !== "none";

  // Single shared loader: the league inline view uses this for N teams,
  // we use it for one team. Same code path → identical visuals.
  const allTeams = await loadLeagueTeamCards(
    supabase,
    league.id,
    formatConfigId,
    effectiveSourceSlug,
    league.season != null ? String(league.season) : null,
    league.status ?? null,
    includePicks,
  );
  const team = allTeams.find((t) => t.sleeperRosterId === sleeperRosterId);
  // The league is real, so say which half of the address is wrong.
  if (!team) return <TeamNotFound leagueId={sleeperLeagueId} />;

  // Contender / Loaded / Bubble / Rebuilder, the same tag this team wears
  // on the league list, the rankings table, and the Power Pulse tab. Skipped
  // entirely for a league that has not drafted, where there is nothing to call.
  const readiness = await loadLeagueReadiness(
    supabase,
    league.id,
    Number(league.season ?? 0),
    league.status ?? null,
  );
  const pulseView =
    !signedIn || readiness.preDraft || league.season == null
      ? null
      : await loadPowerPulseView(
          supabase,
          league.id,
          Number(league.season),
          formatConfigId,
          effectiveSourceSlug,
        );
  const teamStatus =
    pulseView?.teams.find((t) => t.rosterRowId === team.rosterRowId)?.status ?? null;

  // A chopped team keeps its roster and points, which are history. Its rank,
  // status and the links that plan a next game are left out.
  const choppedOut = await loadChoppedOutTeam(
    adminClient,
    league.id,
    sleeperRosterId,
    league.metadata,
  );
  const ownTeam =
    choppedOut !== null &&
    matchViewerRoster(
      allTeams.map((t) => ({
        sleeperRosterId: t.sleeperRosterId,
        ownerSleeperUsername: t.ownerSleeperUsername,
        ownerSleeperUserId: t.ownerSleeperUserId,
        coOwnerIds: t.coOwnerIds,
        coOwnerUsernames: t.coOwnerUsernames,
      })),
      viewer?.username ?? null,
      null,
      viewer?.sleeperUserId ?? null,
    ) === sleeperRosterId;
  const emptied = choppedOut !== null && team.players.length === 0;

  // Shared header action data (in-view switcher + admin refresh gate).
  const { otherLeagues } = await loadLeagueHeaderActions(
    supabase,
    league.id,
    sleeperLeagueId,
    viewer,
    league.season != null ? String(league.season) : null,
  );

  // Back-links forward the handle only for a reader who arrived on one, so
  // the switcher and overview context survive a shared link without a saved
  // reader publishing their own handle. The copy link stays clean either way.
  const homeHref = linkUsername
    ? `/tools/league-pulse?username=${encodeURIComponent(linkUsername)}`
    : "/tools/league-pulse";
  const leagueHref = buildLeagueHref(sleeperLeagueId, "", linkUsername);
  const backToTeamsHref = `${buildLeagueHref(sleeperLeagueId, "?tab=teams", linkUsername)}#team-${sleeperRosterId}`;

  // The same masthead every other League Pulse section carries. A team page is
  // still a view of one league, so it opens on the league's identity and the
  // team's own card follows underneath as an h2. The coverage and pick-source
  // notes that used to sit in this page's header are part of the masthead now,
  // so they read identically here and on every other section.
  const mastheadProps = leagueMastheadProps(league, context, synced.cached);

  // The same picture the card's own share icons use, so the box and the
  // icons can never copy two different images.
  const teamShareQuery = new URLSearchParams();
  if (effectiveSourceSlug) teamShareQuery.set("source", effectiveSourceSlug);
  if (!includePicks) teamShareQuery.set("picks", "off");
  const teamShareImageHref = `/api/og/team/${sleeperLeagueId}/${sleeperRosterId}${
    teamShareQuery.size > 0 ? `?${teamShareQuery.toString()}` : ""
  }`;

  return (
    <LeagueShell
      sleeperLeagueId={sleeperLeagueId}
      activeTab="teams"
      offerRosterId={choppedOut ? null : sleeperRosterId}
      viewer={viewer}
      homeHref={homeHref}
      crumbs={[{ label: league.name, href: leagueHref }, { label: team.teamName }]}
      copyHref={leaguePath(sleeperLeagueId, `/teams/${roster_id}`)}
      copyAriaLabel="Copy link to this team"
      otherLeagues={otherLeagues}
      masthead={mastheadProps}
    >
      <div className="space-y-6">
        {choppedOut && (
          <ChoppedState week={choppedOut.week} teamName={team.teamName} own={ownTeam}>
            {emptied ? (
              <p className="mt-2 max-w-[65ch] text-sm leading-relaxed text-ink-muted">
                No players are left on this roster. The record and points below are from before
                the chop.
              </p>
            ) : null}
          </ChoppedState>
        )}
        {showPicksToggle && !emptied && (
          <div className="flex justify-start">
            <PicksToggle includePicks={includePicks} />
          </div>
        )}
        {signedIn ? null : (
          <LeagueSignInPanel
            sleeperLeagueId={sleeperLeagueId}
            title="Sign in for player and team values"
            body="This roster is open to everyone. Player values, the team's rank and its status tag need a free FF Beacon account."
            returnPath={leaguePath(sleeperLeagueId, `/teams/${sleeperRosterId}`)}
          />
        )}
        <TeamCard
          data={choppedOut ? { ...team, displayOverallRank: null, cacheRow: null } : team}
          // Nothing but empty position columns to show once the players are gone.
          expanded={emptied ? false : undefined}
          sleeperLeagueId={sleeperLeagueId}
          showViewTeamPageLink={false}
          headingLevel="h2"
          valueIsBeacon={effectiveSourceSlug === "ffbeacon"}
          teamStatus={choppedOut ? null : teamStatus}
          sourceSlug={effectiveSourceSlug}
          isDynasty={isDynasty}
        />

        <ShareStrip
          id="team-share"
          imageHref={teamShareImageHref}
          imageDescription={`The ${team.teamName} roster card for ${league.name}.`}
          imageAriaLabel={`Copy image: the ${team.teamName} roster card, as a picture on the clipboard`}
          imageLinkAriaLabel={`Copy image link: a web address for the ${team.teamName} roster picture`}
          pageHref={leaguePath(sleeperLeagueId, `/teams/${sleeperRosterId}`)}
          pageNoun="Roster link"
          pageAriaLabel={`Copy page link: a web address for the ${team.teamName} roster page`}
        />

        {/* Head-to-head, with this league already attached. The Breakdown reads
            the league and roster straight off the URL, so the comparison it runs
            is scored under this league's own rules and measured against this
            roster's remaining weeks rather than a generic format. */}
        {!choppedOut && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6">
          <Link
            href={whoShouldIStartHref({ sleeperLeagueId, sleeperRosterId })}
            className="ss-btn ss-btn-sm"
          >
            Who should I start from this roster?
          </Link>
          <Link
            href={buildLeagueHref(sleeperLeagueId, `/game-plan?roster=${sleeperRosterId}`, linkUsername)}
            className="ss-btn ss-btn-outline ss-btn-sm"
          >
            Open Game Plan
          </Link>
          <p className="text-xs text-ink-subtle">
            Opens the Beacon Breakdown with this league connected, so it prices both players
            against this roster.
          </p>
        </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={backToTeamsHref}
            className="ss-btn ss-btn-outline ss-btn-sm"
            aria-label="Back to league with all teams side-by-side"
          >
            <span aria-hidden="true">←</span>
            Back to league
          </Link>
          <p className="text-xs text-ink-subtle">
            Browse and compare every team side-by-side from the league view.
          </p>
        </div>
      </div>
    </LeagueShell>
  );
}
