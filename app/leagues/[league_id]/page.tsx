import type { Metadata } from "next";
import { Suspense, cache, type ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import {
  LEAGUE_CORE_COLUMNS,
  pulseLeagueCore,
  pulseLeagueDerived,
} from "@/lib/league-pulse";
import { resolveSourceSlug } from "@/lib/preferences";
import { resolveLeagueContext } from "@/lib/league-format-resolution";
import { loadLeagueTeamCards } from "@/lib/league-view-data";
import { loadPowerPulseView, buildPulseLeaders } from "@/lib/league-power-pulse-data";
import { loadTransactionVolume } from "@/lib/league-transaction-volume";
import { loadViewerCandidates } from "@/lib/league-positional-war-data";
import { matchViewerRoster } from "@/lib/league-viewer";
import { loadRosters } from "@/lib/power-pulse/load";
import { loadOfferState } from "@/lib/commerce/offer";
import { ReviewStrip } from "@/components/commerce/review-strip";
import { reviewSectionHref } from "@/components/commerce/review-href";
import { loadBlueprintCtaFigure } from "@/lib/league-blueprint/cta-data";
import { FFBEACON_SOURCE_SLUG } from "@/lib/signal-check/format";
import { BlueprintCta } from "@/components/league-blueprint/blueprint-cta";
import { LockedGamePlanCta } from "@/components/membership/locked-game-plan-cta";
import { MemberGamePlanCta } from "@/components/membership/member-game-plan-cta";
import { loadGamePlanReader } from "@/lib/membership/game-plan-reader";
import { ownRosterId } from "@/lib/membership/own-team";
import {
  loadAdReader,
  loadAdWindow,
  loadCheapestReview,
  loadMonthlyCents,
  type AdWindow,
} from "@/lib/membership/ad-state";
import { OverviewReviewRow } from "@/components/membership/overview-review-row";
import { PlusOverviewBlock } from "@/components/membership/plus-overview-block";
import { resolveSleeperViewer } from "@/lib/sleeper-handle/resolve";
import {
  viewerLinkUsername,
} from "@/lib/sleeper-handle/types";
import { TransactionVolumePanel } from "@/components/league-overview/transaction-volume-panel";
import { PulseLeaders } from "@/components/power-pulse/pulse-leaders";
import { loadLeagueReadiness, type LeagueReadiness } from "@/lib/league-readiness";
import type { TeamStatus } from "@/lib/league-team-status";
import { PreDraftNotice } from "@/components/power-pulse/pre-draft-notice";
import { readDraftRoomHref } from "@/components/league-shell/draft-room-href";
import type { DraftJobLeague } from "@/components/league-shell/draft-job";
import { type SleeperLeague } from "@/lib/sleeper";
import { isChoppedLeague as isChoppedSettings } from "@/lib/chopped/league";
import { blueprintBlock } from "@/lib/commerce/team-eligibility";
import { loadLeagueHeaderActions } from "@/lib/league-header-data";
import { TeamFilter } from "@/components/team-filter";
import { LeagueLoadError } from "@/components/league-load-error";
import { LeagueShell } from "@/components/league-shell";
import { guardPanel } from "@/lib/guard-league-panel";
import { WarRailSection } from "@/components/league-war/positional-war-section";
import { PulseFavoriteCard } from "@/components/league-rail/pulse-favorite-card";
import { oddsSummary } from "@/components/power-pulse/odds-format";
import { ChampionCard } from "@/components/league-season/champion-card";
import { FinalStandings } from "@/components/league-schedule/final-standings";
import { BracketStrip } from "@/components/league-schedule/bracket-strip";
import { overviewStandingsView } from "@/lib/league-schedule/final-standings";
import { loadFinalStandingsData } from "@/lib/league-schedule/final-standings-data";
import { FrozenValuesNote } from "@/components/league-season/frozen-values-note";
import { ChopCard } from "@/components/league-season/chop-card";
import { ChoppedState } from "@/components/league-season/chopped-state";
import { loadLeagueSeasonView } from "@/lib/league-season/load";
import { lastKickoffByWeek, resolveTradeDeadline } from "@/lib/league-season/trade-deadline";
import { TradeDeadlineNotice } from "@/components/league-season/trade-deadline-notice";
import { loadSeasonScheduleCached } from "@/lib/season-schedule";
import { loadPulseFavorite } from "@/lib/league-pulse-favorite";
import { PowerRankingsRow } from "@/components/power-rankings-row";
import { LeagueActivityPanel } from "@/components/league-activity/activity-panel";
import {
  ACTIVITY_DEFAULT_DAYS,
  ACTIVITY_PANEL_ROWS,
  loadLeagueActivity,
  parseRosterId,
  parseWindowDays,
} from "@/lib/league-activity/load";
import { isActivityCategory, type ActivityCategory } from "@/lib/league-activity/types";
import { PicksToggle } from "@/components/picks-toggle";
import { RankModeToggle, type RankMode } from "@/components/power-pulse/rank-mode-toggle";
import { Panel } from "@/components/dashboard-panel";
import { leagueMastheadProps } from "@/lib/league-masthead";
import { leagueHref, leagueHrefWithParams, leaguePath } from "@/lib/league-links";
import Link from "next/link";
import {
  Users,
  ArrowLeftRight,
  ArrowRight,
  Handshake,
  CalendarDays,
  TrendingDown,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import { loadLeaderboardsCached } from "@/lib/league-leaderboards/load";
import { WeekLeadersCard } from "@/components/league-leaderboards/week-leaders-card";
import { leaderboardsHref } from "@/components/league-leaderboards/range-nav";
import { refuseLeagueView } from "@/components/league-view-refused";
import { ShareStrip } from "@/components/share-strip";
import {
  leagueReaderSignedIn,
  missingLeagueMetadata,
} from "@/lib/league-reader";
import { PublicStandings } from "@/components/league-overview/public-standings";
import { LeagueSignInPanel } from "@/components/league-sign-in-panel";

export const dynamic = "force-dynamic";

/** One roster read per request, shared by the sections that need it. */
const loadRostersOnce = cache((leagueRowId: string) =>
  loadRosters(createAdminClient(), leagueRowId),
);

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ league_id: string }>;
  searchParams: Promise<{ name?: string }>;
}): Promise<Metadata> {
  const { league_id } = await params;
  const missing = await missingLeagueMetadata(league_id);
  if (missing) return missing;
  const { name: nameParam } = await searchParams;
  const supabase = await createClient();
  const { data: league } = await supabase
    .from("leagues")
    .select("name, season")
    .eq("sleeper_league_id", league_id)
    .maybeSingle();

  // On a league's first open the row doesn't exist yet (the sync runs in the
  // page body, under the loader). Fall back to the name passed from the
  // previous page via ?name= so the title is correct on first load; the DB
  // name takes over once the row exists. "League not found" is said above only
  // when Sleeper says so; a failed sync is the page's branded retry state.
  const fallbackName =
    typeof nameParam === "string" && nameParam.trim() ? nameParam.trim() : null;
  const displayName = league?.name ?? fallbackName;

  const ogPath = `/api/og/league/${league_id}`;
  const title = displayName
    ? league?.season != null
      ? `${displayName} (${league.season})`
      : displayName
    : "League Pulse";
  const description = displayName
    ? `League overview, rosters, transactions, and power rankings for ${displayName}.`
    : "League overview, rosters, transactions, and power rankings.";
  return {
    title,
    description,
    // Never indexed: a league's pages are relevant only to the people in that
    // league, an opaque id, unbounded and per third party. `follow: true`
    // keeps internal link equity flowing to /tools/league-pulse and the
    // player pages. Kept out of the sitemap too (lib/sitemap/sections.ts).
    // Every route under /leagues/[league_id]/** carries the same pair; see
    // section 7 of docs/seo/who-should-i-start-and-site-seo-plan.md for the
    // owner's reasoning.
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

// Inline-rendered tabs on this page. Transactions is its own full page, so
// it's not in this union (the redirect below sends ?tab=transactions there).
type InlineTabId = "overview" | "teams";

export default async function LeagueDeepViewPage({
  params,
  searchParams,
}: {
  params: Promise<{ league_id: string }>;
  searchParams: Promise<{
    tab?: string;
    source?: string;
    username?: string;
    roster?: string;
    picks?: string;
    rank?: string;
    adays?: string;
    acat?: string;
    ateam?: string;
  }>;
}) {
  const { league_id: sleeperLeagueId } = await params;
  // The league page budget (lib/league-view-gate.ts). First, before any read.
  const refused = await refuseLeagueView(sleeperLeagueId);
  if (refused) return refused;
  // The overview is public, but its computed panels need an account
  // (lib/league-locked-pages.ts). A signed-out reader gets the league's
  // identity, standings, activity and rosters, and one sign-in panel where
  // the rankings and projections would be.
  const signedIn = await leagueReaderSignedIn();
  const plusWindow = await loadAdWindow();
  const {
    tab: tabParam,
    source: sourceParam,
    username: usernameParam,
    roster: rosterParam,
    picks: picksParam,
    rank: rankParam,
    adays: activityDaysParam,
    acat: activityCategoryParam,
    ateam: activityTeamParam,
  } = await searchParams;
  // Who this page is acting for: the ?username= handle when there is one,
  // otherwise the reader's own saved handle. `linkUsername` is what a link
  // built on this page may carry, which is the handle only when the reader
  // arrived on one.
  const supabase = await createClient();
  const adminClient = createAdminClient();

  // WAVE ONE. None of these three needs any of the others, and each is a round
  // trip of its own, so they run together. Before this they were awaited on
  // their own lines with seven more behind them, which is how the league name
  // took 400 to 500 ms to appear on a warm cache
  // (docs/performance/site-speed-audit-and-plan.md, 4.7).
  //
  // The core sync is in this wave rather than behind the legacy-tab redirect
  // below. A redirecting request now starts the sync it used to skip, but that
  // sync is coalesced and cached, so what it actually does is warm the league
  // the reader is being sent to.
  const [viewer, pulseResult, resolvedSource] = await Promise.all([
    // Who this page is acting for: the ?username= handle when there is one,
    // otherwise the reader's own saved handle.
    resolveSleeperViewer(supabase, usernameParam),
    // First-touch pulse, split in two. The core is the league, its rosters, and
    // its members: everything the header and the tabs need, and nothing else.
    // The derived work (transaction history, trade values, Power Pulse) runs
    // inside the Suspense boundaries below, so a cold league paints its name
    // and shape immediately instead of holding a blank loader for the whole
    // sync.
    pulseLeagueCore(adminClient, sleeperLeagueId),
    // Source preference. Format is NOT user-controlled inside a league view
    // (CLAUDE.md: League Pulse Format Resolution rule).
    resolveSourceSlug(supabase, sourceParam),
  ]);

  // `linkUsername` is what a link built on this page may carry, which is the
  // handle only when the reader arrived on one.
  const searchedUsername = viewer?.username ?? null;
  const linkUsername = viewerLinkUsername(viewer);

  // Transactions is its own full page now, not an inline tab. The tab nav
  // links straight there; this redirect catches legacy ?tab=transactions
  // links (and any bookmarks) so nobody lands on a blank tab.
  if (tabParam === "transactions") {
    const qs = new URLSearchParams();
    if (linkUsername) qs.set("username", linkUsername);
    if (typeof sourceParam === "string" && sourceParam) qs.set("source", sourceParam);
    redirect(leagueHrefWithParams(sleeperLeagueId, "/transactions", qs));
  }

  const activeTab: InlineTabId = tabParam === "teams" ? "teams" : "overview";
  const focusedRosterId = (() => {
    if (typeof rosterParam !== "string" || !rosterParam.trim()) return null;
    const n = Number.parseInt(rosterParam, 10);
    return Number.isFinite(n) ? n : null;
  })();

  if (!pulseResult.ok) {
    // Sync failed (missing league or a transient Sleeper outage; the API
    // can't distinguish them). Show a branded retry state rather than 404.
    return <LeagueLoadError />;
  }

  // The row the core already read, rather than a second read of the same one.
  // The fallback is not dead code: the core's contract allows a null row, and a
  // page that assumed otherwise would 500 instead of rendering.
  const league =
    pulseResult.league ??
    (
      await supabase
        .from("leagues")
        .select(LEAGUE_CORE_COLUMNS)
        .eq("sleeper_league_id", sleeperLeagueId)
        .maybeSingle()
    ).data;

  if (!league) notFound();

  // WAVE TWO. The format resolution derives the league's natural format from
  // its Sleeper settings and maps it to the closest format the chosen source
  // supports; the header actions read the searched user's OTHER leagues for the
  // in-view switcher. Both need the league row and neither needs the other.
  const sleeperLeague = (league.metadata ?? {}) as unknown as SleeperLeague;
  const [context, { otherLeagues }] = await Promise.all([
    resolveLeagueContext(adminClient, sleeperLeague, resolvedSource.slug),
    // The Refresh button is public, so there is no per-viewer refresh gate to
    // compute. Shared with every other deep-view surface.
    loadLeagueHeaderActions(
      supabase,
      league.id,
      sleeperLeagueId,
      viewer,
      league.season != null ? String(league.season) : null,
    ),
  ]);

  // Breadcrumb back-link. Forward the searched handle so the logo crumb lands
  // the user back on their own league results, not a blank search form.
  // No param for a saved viewer: /tools/league-pulse resolves the same handle
  // itself, and a clean link is the one worth copying.
  const backHref = linkUsername
    ? `/tools/league-pulse?username=${encodeURIComponent(linkUsername)}`
    : "/tools/league-pulse";

  // Value coverage + format/source, resolved once and shared by the info panel,
  // power rankings, and teams list. "none" means no source covers the league's
  // format, so the value-dependent surfaces get nulls and render name-only.
  const coverageOk = context.coverage !== "none";
  const formatSlug = coverageOk ? context.formatSlug : null;
  const sourceSlug = coverageOk ? context.sourceSlug : null;
  const formatDisplay = coverageOk ? context.formatDisplay : "N/A";
  const sourceDisplay = coverageOk ? context.sourceDisplay : "N/A";

  // Draft picks only carry value in dynasty leagues, so the "Include draft
  // picks in power rankings" toggle is dynasty-only. Default ON; `?picks=off`
  // ranks teams by players only. Redraft leagues force picks off and never
  // show the toggle or any picks column. When there's no value coverage there
  // is nothing to rank, so the toggle is hidden then too.
  const isDynasty = context.derived.league_type === "dynasty";
  const includePicks = isDynasty ? picksParam !== "off" : false;
  const showPicksToggle = isDynasty && coverageOk;

  // Power Pulse is the default ordering for the rankings table. `?rank=value`
  // restores the pure trade-value order for readers who want the asset view.
  const rankMode: RankMode = rankParam === "value" ? "value" : "pulse";

  // Activity log state. The window defaults to a fortnight and climbs a ladder
  // from there; the category and team narrow it. All three live in the URL so a
  // filtered view is a link somebody can send to their league.
  const activityDays = parseWindowDays(activityDaysParam);
  const activityCategory: ActivityCategory | null = isActivityCategory(activityCategoryParam)
    ? activityCategoryParam
    : null;
  const activityRosterId = parseRosterId(activityTeamParam);

  // In-view links. The handle rides along only for a reader who arrived on
  // one; a saved reader hops on clean URLs and still lands on their own team,
  // because the deep views match the Sleeper user id their identity carries.
  const teamsHref = leagueHref(sleeperLeagueId, "?tab=teams", linkUsername);
  const transactionsHref = leagueHref(sleeperLeagueId, "/transactions", linkUsername);
  const powerPulseHref = leagueHref(sleeperLeagueId, "/power-pulse", linkUsername);
  const tradeIdeasHref = leagueHref(sleeperLeagueId, "/trade-ideas", linkUsername);
  const scheduleHref = leagueHref(sleeperLeagueId, "/matchups", linkUsername);
  const positionalWarHref = leagueHref(sleeperLeagueId, "/positional-war", linkUsername);

  // The masthead is identical on every League Pulse section, so its inputs are
  // assembled once here and handed to the shell, which renders it above
  // whatever this section shows.
  const mastheadProps = leagueMastheadProps(league, context, pulseResult.cached);

  // A chopped league (Sleeper's name for a guillotine league) plays by rules
  // nothing else on this page explains, so the header offers the guide that
  // does. Read straight off the raw Sleeper object already in `league.metadata`
  // (settings.type: 0 redraft, 1 keeper, 2 dynasty, 3 chopped), so this costs
  // no query and triggers no compute.
  const isChoppedLeague = Number(sleeperLeague.settings?.type) === 3;

  return (
    <LeagueShell
      sleeperLeagueId={sleeperLeagueId}
      activeTab={activeTab}
      viewer={viewer}
      homeHref={backHref}
      crumbs={[{ label: league.name }]}
      copyHref={leaguePath(sleeperLeagueId)}
      copyAriaLabel="Copy link to this league"
      otherLeagues={otherLeagues}
      masthead={mastheadProps}
      alert={
        <>
          {league.pulse_status === "error" && league.pulse_error ? (
            <p
              role="alert"
              className="mb-4 text-sm text-signal-danger"
            >
              The last refresh of this league failed, so what you see may be out of date.
            </p>
          ) : null}
          {isChoppedLeague ? (
            <p className="mb-4 text-sm text-ink-muted">
              New to chopped leagues?{" "}
              <Link
                href="/guides/chopped-league-strategy"
                className="font-medium text-ink underline underline-offset-2 hover:text-ink/80 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                Read the chopped league strategy guide
              </Link>
              .
            </p>
          ) : null}
        </>
      }
    >
      {activeTab === "overview" ? (
        // Overview: rankings take the main column, the secondary panels sit in
        // a right rail. The rail used to be on the left so the league identity
        // landed above the rankings on a phone; the masthead does that job for
        // every section now, so what is left in the rail is genuinely
        // supplementary and belongs after the table in DOM order.
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0 space-y-6">
            {/* The trade deadline leads, from three weeks out to the end of the
                season. A stored setting and a cached slate, so it computes
                nothing, and no skeleton because many leagues have no notice. */}
            <Suspense fallback={null}>
              <TradeDeadlineSection
                leagueRowId={league.id}
                season={league.season != null ? Number(league.season) : null}
                settings={sleeperLeague.settings ?? null}
                tradeIdeasHref={tradeIdeasHref}
              />
            </Suspense>

            {/* Share next, where it is on every league section: the picture a
                reader sends to the league chat, and the link to this page. */}
            <ShareStrip
              id="league-share"
              imageHref={`/api/og/league/${sleeperLeagueId}`}
              imageDescription={`The league card for ${league.name}${league.season != null ? `, ${league.season} season` : ""}.`}
              imageAriaLabel={`Copy image: the league card for ${league.name}, as a picture on the clipboard`}
              imageLinkAriaLabel={`Copy image link: a web address for the league card picture for ${league.name}`}
              pageHref={leagueHref(sleeperLeagueId, "", linkUsername)}
              pageNoun="League link"
              pageAriaLabel={`Copy page link: a web address for the ${league.name} league page`}
            />
            {/*
              THE LOG LEADS THE REST OF THE COLUMN. The only thing above it
              is the result of the season, which is not "what did I miss" but
              "it is over", and which is absent for most leagues most of the
              time. This is the answer to "what did I miss",
              which is the question a reader has on the way in; the rankings
              answer "where do I stand", which is the question they have once
              they are oriented. It also has to sit above the table because it
              is the only surface on the page that reports a scoring or roster
              change, and both of those change what the table below it means.

              Its own boundary and its own reads: one indexed query against
              league_activity, no valuation, no projection. The rankings do not
              wait on it and it does not wait on the rankings.
            */}
            {/*
              THE RESULT LEADS, WHEN THERE IS ONE. A champion and a chop are
              both the largest thing that has happened in the league, and until
              now the overview reported neither: a finished league opened on a
              live-season page and a guillotine league reported an elimination
              the same way it reports a waiver claim.

              Its own boundary, and cheap reads against tables the sync has
              already written. Nothing here computes and nothing can trigger a
              compute, which is why it can sit above everything without holding
              anything up.

              The fallback is null rather than a skeleton ON PURPOSE. Most
              leagues have no card here at all, so reserving height would push
              the column down and then pull it back up again for the majority,
              which is a worse shift than the one it would prevent.
            */}
            <Suspense fallback={null}>
              <SeasonResultSection
                leagueRowId={league.id}
                season={league.season != null ? Number(league.season) : null}
                searchedUsername={searchedUsername}
                viewerSleeperUserId={viewer?.sleeperUserId ?? null}
              />
            </Suspense>

            {/* The Team Blueprint call to action (plan 20.1), above the
                activity panel. One stored row, awaited inside its own
                boundary so the card renders once, with or without a figure. */}
            {signedIn || plusWindow ? (
            <Suspense fallback={null}>
              <BlueprintCtaSection
                plus={plusWindow}
                signedIn={signedIn}
                leagueRowId={league.id}
                sleeperLeagueId={sleeperLeagueId}
                season={league.season != null ? String(league.season) : null}
                sourceSlug={FFBEACON_SOURCE_SLUG}
                linkUsername={linkUsername}
                searchedUsername={searchedUsername}
                focusedRosterId={focusedRosterId}
                viewerSleeperUserId={viewer?.sleeperUserId ?? null}
                settings={sleeperLeague.settings ?? null}
              />
            </Suspense>
            ) : null}

            {/* With Beacon Plus on sale the review is one row inside the
                Game Plan block above. */}
            {plusWindow ? null : (
            <Suspense fallback={null}>
              <ReviewStripSection
                leagueRowId={league.id}
                settings={sleeperLeague.settings ?? null}
                sleeperLeagueId={sleeperLeagueId}
                linkUsername={linkUsername}
                searchedUsername={searchedUsername}
                focusedRosterId={focusedRosterId}
                viewerSleeperUserId={viewer?.sleeperUserId ?? null}
              />
            </Suspense>
            )}

            {/* From the start of the playoffs, a strip pointing at the bracket;
                once every place is final, the final standings too. Public like the log
                below it, and nothing otherwise. */}
            <Suspense fallback={null}>
              <FinalStandingsSection
                leagueRowId={league.id}
                sleeperLeagueId={sleeperLeagueId}
                linkUsername={linkUsername}
                searchedUsername={searchedUsername}
                viewerSleeperUserId={viewer?.sleeperUserId ?? null}
                resynced={!pulseResult.cached}
              />
            </Suspense>

            <Suspense fallback={<ActivitySkeleton />}>
              <ActivitySection
                leagueRowId={league.id}
                sleeperLeagueId={sleeperLeagueId}
                linkUsername={linkUsername}
                days={activityDays}
                category={activityCategory}
                rosterId={activityRosterId}
                sourceParam={typeof sourceParam === "string" ? sourceParam : null}
                rankParam={rankParam === "value" ? "value" : null}
                picksParam={picksParam === "off" ? "off" : null}
                skipHref={signedIn ? "#pr-title" : "#standings-title"}
              />
            </Suspense>

            {signedIn ? (
            <>
            <Suspense fallback={<RankingsSkeleton />}>
              <PowerRankingsSection
                leagueRowId={league.id}
                sleeperLeagueId={sleeperLeagueId}
                formatSlug={formatSlug}
                sourceSlug={sourceSlug}
                formatDisplay={formatDisplay}
                sourceDisplay={sourceDisplay}
                draftLeague={mastheadProps.draftLeague}
                leagueSeason={league.season != null ? String(league.season) : null}
                leagueStatus={league.status ?? null}
                linkUsername={linkUsername}
                includePicks={includePicks}
                showPicksToggle={showPicksToggle}
                rankMode={rankMode}
                powerPulseHref={powerPulseHref}
                resynced={!pulseResult.cached}
              />
            </Suspense>

            {/*
              The latest settled week's leaders, a taste of the Leaderboards
              section. Its own boundary and nothing at all until a week has
              settled, for the same reason the season result card above
              reserves no height.
            */}
            <Suspense fallback={null}>
              <WeekLeadersSection
                leagueRowId={league.id}
                sleeperLeagueId={sleeperLeagueId}
                linkUsername={linkUsername}
                searchedUsername={searchedUsername}
                viewerSleeperUserId={viewer?.sleeperUserId ?? null}
                focusedRosterId={focusedRosterId}
                resynced={!pulseResult.cached}
              />
            </Suspense>

            {/*
              TWO READINGS OF THE SAME LEAGUE, SIDE BY SIDE. Who keeps making
              moves, and what the ranking table above cannot say. Both are
              league-wide findings rather than navigation, which is why they sit
              in the main column under the table instead of in the rail.

              Its own boundary, and its own reads. The rankings table above does
              not need either of these to paint, and neither of these should
              wait on the table.
            */}
            <Suspense fallback={null}>
              <OverviewInsights
                leagueRowId={league.id}
                leagueSeason={league.season != null ? String(league.season) : null}
                formatSlug={formatSlug}
                sourceSlug={sourceSlug}
                searchedUsername={searchedUsername}
                viewerSleeperUserId={viewer?.sleeperUserId ?? null}
                focusedRosterId={focusedRosterId}
                transactionsHref={transactionsHref}
                resynced={!pulseResult.cached}
              />
            </Suspense>
            </>
            ) : (
              <>
                <Suspense fallback={<RankingsSkeleton />}>
                  <PublicStandingsSection
                    leagueRowId={league.id}
                    sleeperLeagueId={sleeperLeagueId}
                    linkUsername={linkUsername}
                    resynced={!pulseResult.cached}
                  />
                </Suspense>
                <LeagueSignInPanel sleeperLeagueId={sleeperLeagueId} />
              </>
            )}
          </div>

          <aside
            aria-label="League findings and links"
            className="space-y-6 xl:sticky xl:top-4 xl:self-start"
          >
            {/*
              TWO FINDINGS, THEN THE LINKS. A finding outranks a navigation
              list, so both cards sit above "Explore this league", and the one
              that answers the question readers arrive with, "who wins my
              league", leads.

              Each renders nothing at all when its data is not there yet: an
              empty finding card is worse than no card, and both of the pages
              they link to carry the honest reason.

              THE FULL Positional WAR CHART IS STILL NOT ON THIS PAGE. The
              thirty-six rank chart, the scatterplot, the player table and the
              upgrade what-if all live at /leagues/[id]/positional-war. What
              the rail carries is a condensed reading of that page's first
              chart, in the space a rail has, with a link onward.

              Separate boundaries, because they read different tables and
              neither should hold the other up. The Positional WAR card owns
              its own compute (see WarRailSection); the Power Pulse card reads
              rows pulseLeagueDerived has already written.
            */}
            {signedIn ? (
            <>
            <Suspense fallback={null}>
              <PulseFavoriteSection
                leagueRowId={league.id}
                season={Number(league.season ?? 0)}
                powerPulseHref={powerPulseHref}
              />
            </Suspense>

            <Suspense fallback={null}>
              <WarRailSection
                supabase={supabase}
                leagueRowId={league.id}
                season={Number(league.season ?? 0)}
                searchedUsername={searchedUsername}
                viewerSleeperUserId={viewer?.sleeperUserId ?? null}
                focusedRosterId={focusedRosterId}
                positionalWarHref={positionalWarHref}
              />
            </Suspense>
            </>
            ) : null}

            <Panel eyebrow="Go deeper" title="Explore this league">
              <ul className="space-y-2">
                <li>
                  <ExploreLink
                    href={`${teamsHref}#league-section-nav`}
                    samePath
                    icon={Users}
                    label="Teams and rosters"
                    hint="Compare every roster side by side"
                  />
                </li>
                <li>
                  <ExploreLink
                    href={scheduleHref}
                    icon={CalendarDays}
                    label="Matchups"
                    hint="Every week, every matchup, both lineups"
                  />
                </li>
                <li>
                  <ExploreLink
                    href={leaderboardsHref(sleeperLeagueId, null, linkUsername)}
                    icon={Trophy}
                    label="Leaderboards"
                    hint="Top scorers, best weeks, biggest games"
                  />
                </li>
                <li>
                  <ExploreLink
                    href={positionalWarHref}
                    icon={TrendingDown}
                    label="Positional WAR"
                    hint="Which positions are hard to replace here"
                  />
                </li>
                <li>
                  <ExploreLink
                    href={tradeIdeasHref}
                    icon={Handshake}
                    label="Trade Ideas"
                    hint="Deals worth offering, and any deal you want checked"
                  />
                </li>
                <li>
                  <ExploreLink
                    href={transactionsHref}
                    icon={ArrowLeftRight}
                    label="Trades & Transactions"
                    hint="Trades, waivers, and FAAB moves"
                  />
                </li>
              </ul>
            </Panel>
          </aside>
        </div>
      ) : (
        // Teams: no rail at all. The masthead already carries the league
        // identity, so the rosters get the full dashboard width.
        <Suspense fallback={<RankingsSkeleton />}>
          <TeamsPanel
            leagueRowId={league.id}
            sleeperLeagueId={sleeperLeagueId}
            // Signed out: rosters only. No format and no source means the
            // cards carry no value, the same path a league with no value
            // coverage takes.
            formatSlug={signedIn ? formatSlug : null}
            sourceSlug={signedIn ? sourceSlug : null}
            searchedUsername={searchedUsername}
            viewerSleeperUserId={viewer?.sleeperUserId ?? null}
            linkUsername={linkUsername}
            focusedRosterId={focusedRosterId}
            leagueSeason={league.season != null ? String(league.season) : null}
            leagueStatus={league.status ?? null}
            includePicks={signedIn ? includePicks : false}
            showPicksToggle={signedIn && showPicksToggle}
            isDynasty={isDynasty}
            resynced={!pulseResult.cached}
            signedIn={signedIn}
            draftLeague={mastheadProps.draftLeague}
          />
        </Suspense>
      )}
    </LeagueShell>
  );
}

/**
 * Placeholder for a panel that is still loading. Announced politely so a screen
 * reader hears that work is in progress rather than sitting on silence, and
 * replaced in place the moment the real panel streams in.
 */
async function PulseFavoriteSection(props: Parameters<typeof loadPulseFavoriteSection>[0]) {
  return guardPanel({ id: "pulse-favorite", title: "Power Pulse favorite" }, () => loadPulseFavoriteSection(props));
}

/**
 * The Power Pulse favorite card, with its own read, inside its own boundary.
 *
 * Opens its own cookie-bound client rather than taking one as a prop, so the
 * card can sit inside a Suspense boundary that resolves independently of
 * everything else in the rail. loadPulseFavorite is React-cached and keyed on
 * primitives, so a render that mounts this twice still issues one set of
 * queries.
 *
 * READ ONLY. Power Pulse is recomputed on demand through pulseLeague, gated by
 * its own TTL (CLAUDE.md), and DerivedWork on this page already runs that. This
 * component never computes; it renders whatever the last run wrote, or nothing.
 */
async function loadPulseFavoriteSection({
  leagueRowId,
  season,
  powerPulseHref,
}: {
  leagueRowId: string;
  season: number;
  powerPulseHref: string;
}) {
  const supabase = await createClient();
  const favorite = await loadPulseFavorite(supabase, leagueRowId, season);
  if (!favorite) return null;
  return <PulseFavoriteCard favorite={favorite} powerPulseHref={powerPulseHref} />;
}

async function TradeDeadlineSection(props: Parameters<typeof loadTradeDeadlineSection>[0]) {
  return guardPanel({ id: "trade-deadline", title: "Trade deadline" }, () => loadTradeDeadlineSection(props));
}

/**
 * The trade deadline notice. lib/league-season/trade-deadline.ts decides
 * whether there is one; a finished league has none, because the champion card
 * has taken its place.
 */
async function loadTradeDeadlineSection({
  leagueRowId,
  season,
  settings,
  tradeIdeasHref,
}: {
  leagueRowId: string;
  season: number | null;
  settings: Record<string, unknown> | null;
  tradeIdeasHref: string;
}) {
  if (season === null) return null;
  const supabase = await createClient();
  const [view, schedule] = await Promise.all([
    loadLeagueSeasonView(supabase, leagueRowId),
    loadSeasonScheduleCached(season),
  ]);
  if (!view) return null;
  const state = resolveTradeDeadline({
    phase: view.phase,
    chopped: view.chopped,
    settings,
    kickoffs: lastKickoffByWeek(schedule.kickoffs),
    nowMs: Date.now(),
  });
  return state ? <TradeDeadlineNotice state={state} tradeIdeasHref={tradeIdeasHref} /> : null;
}

async function SeasonResultSection(props: Parameters<typeof loadSeasonResultSection>[0]) {
  return guardPanel({ id: "season-result", title: "Season result" }, () => loadSeasonResultSection(props));
}

/**
 * The champion, or the most recent chop, at the top of the overview.
 *
 * ONE OR THE OTHER, NEVER BOTH. A finished chopped league has a champion and
 * a last chop, and they are the same event described twice: the final
 * elimination is what crowned the survivor. Showing both would report one
 * result as two, so the champion wins.
 *
 * Renders nothing in an ordinary league mid-season, which is every league most
 * of the time. An empty card at the top of the page is worse than no card.
 */
async function loadSeasonResultSection({
  leagueRowId,
  season,
  searchedUsername,
  viewerSleeperUserId,
}: {
  leagueRowId: string;
  season: number | null;
  searchedUsername: string | null;
  viewerSleeperUserId: string | null;
}) {
  const supabase = await createClient();
  const view = await loadLeagueSeasonView(supabase, leagueRowId);
  if (!view) return null;

  // The reader's own chop leads, above the league's result. Only a chopped
  // league pays for the two reads.
  let ownChop: ReactNode = null;
  if (view.chopped) {
    try {
      const [candidates, rosters] = await Promise.all([
        loadViewerCandidates(supabase, leagueRowId),
        loadRostersOnce(leagueRowId),
      ]);
      // No focused roster: ?roster= may name somebody else's team.
      const ownId = matchViewerRoster(candidates, searchedUsername, null, viewerSleeperUserId);
      const own = rosters.find((r) => r.sleeperRosterId === ownId);
      if (own?.eliminatedWeek != null) {
        ownChop = <ChoppedState week={own.eliminatedWeek} teamName={own.teamName} own />;
      }
    } catch (error) {
      // The league's result still shows without the reader's own notice.
      console.error("[league] season result roster read failed", error);
    }
  }
  const result = seasonResultCard(view, season);
  return (
    <>
      {ownChop}
      {result}
    </>
  );
}

function seasonResultCard(
  view: NonNullable<Awaited<ReturnType<typeof loadLeagueSeasonView>>>,
  season: number | null,
) {
  if (view.champion) {
    return (
      <ChampionCard
        champion={view.champion}
        runnerUp={view.runnerUp}
        source={view.championSource}
        season={season}
      />
    );
  }

  if (view.chopped && view.latestChop) {
    return (
      <ChopCard
        chop={view.latestChop}
        thisWeek={view.latestChop.thisWeek}
        aliveCount={view.aliveCount}
        choppedCount={view.choppedCount}
      />
    );
  }

  return null;
}

async function OverviewInsights(props: Parameters<typeof loadOverviewInsights>[0]) {
  return guardPanel({ id: "league-insights", title: "Transactions and awards" }, () => loadOverviewInsights(props));
}

/**
 * The two-up findings row under the power rankings table.
 *
 * Transactions by team on the left, the Power Pulse superlatives on the right,
 * fifty-fifty from lg up and stacked below it. When only one of the two has
 * anything to say it takes the full width rather than leaving a hole, and when
 * neither does the row does not render at all: a league that has made no moves
 * and has no Power Pulse rows yet is better served by the table above it alone
 * than by two panels explaining their own emptiness.
 *
 * WHY IT AWAITS pulseLeagueDerived. The awards read rows that the derived pass
 * writes, and this boundary starts at the same moment the rankings one does. On
 * a league's first open the cache is empty until that pass finishes, so without
 * this await the panel would decide the league has no leaders and render
 * nothing on exactly the load where the reader is watching. pulseLeagueDerived
 * coalesces per league in-process, so this shares the rankings table's
 * execution rather than starting a second sync.
 *
 * includePositionalWar: false, for the same reason every other caller on this
 * page passes it: the curve belongs to the rail card's boundary, which owns
 * that compute.
 */
async function loadOverviewInsights({
  leagueRowId,
  leagueSeason,
  formatSlug,
  sourceSlug,
  searchedUsername,
  viewerSleeperUserId,
  focusedRosterId,
  transactionsHref,
  resynced,
}: {
  leagueRowId: string;
  leagueSeason: string | null;
  formatSlug: string | null;
  sourceSlug: string | null;
  searchedUsername: string | null;
  /** The viewer's Sleeper user id. matchViewerRoster tries it before the
   *  handle, because a saved handle is a username while the candidates carry
   *  display names, and the two are allowed to differ. */
  viewerSleeperUserId: string | null;
  focusedRosterId: number | null;
  transactionsHref: string;
  resynced: boolean;
}) {
  await pulseLeagueDerived(createAdminClient(), leagueRowId, {
    resynced,
    includePositionalWar: false,
  });

  const supabase = await createClient();

  const formatConfigId = formatSlug
    ? ((await supabase.from("format_configs").select("id").eq("slug", formatSlug).maybeSingle())
        .data?.id ?? null)
    : null;

  const [volume, candidates, pulseView] = await Promise.all([
    loadTransactionVolume(supabase, leagueRowId),
    loadViewerCandidates(supabase, leagueRowId),
    leagueSeason
      ? loadPowerPulseView(supabase, leagueRowId, Number(leagueSeason), formatConfigId, sourceSlug)
      : Promise.resolve(null),
  ]);

  const leaders = buildPulseLeaders(pulseView?.teams ?? []);
  // A league can hold transactions and no roster rows for a moment during a
  // cold sync, and a bar chart with no bars is not a chart.
  const showVolume = volume.leagueTotal > 0 && volume.teams.length > 0;
  const showLeaders = leaders.length > 0;
  if (!showVolume && !showLeaders) return null;

  const both = showVolume && showLeaders;

  return (
    // items-start, so the shorter panel keeps its own height instead of
    // stretching to match the taller one and ending in dead space.
    <div className={both ? "grid items-start gap-6 lg:grid-cols-2" : "grid gap-6"}>
      {showVolume && (
        <TransactionVolumePanel
          volume={volume}
          viewerRosterId={matchViewerRoster(
            candidates,
            searchedUsername,
            focusedRosterId,
            viewerSleeperUserId,
          )}
          transactionsHref={transactionsHref}
        />
      )}
      {showLeaders && (
        <Panel
          eyebrow="Superlatives"
          title="Season Awards & Outlooks"
          helper="The things a rankings table cannot tell you."
        >
          {/* One card per row once this panel is sharing the column. The
              default three-across assumes the full width of the Power Pulse
              tab's main column, which is roughly four times what it gets
              here. */}
          <PulseLeaders
            leaders={leaders}
            columnsClassName={both ? "sm:grid-cols-2 lg:grid-cols-1" : "sm:grid-cols-2 xl:grid-cols-3"}
          />
        </Panel>
      )}
    </div>
  );
}

async function WeekLeadersSection(props: Parameters<typeof loadWeekLeadersSection>[0]) {
  return guardPanel({ id: "week-leaders", title: "Week leaders" }, () => loadWeekLeadersSection(props));
}

/**
 * The latest settled week's leaders, linking on to the Leaderboards section.
 *
 * Awaits pulseLeagueDerived for the reason OverviewInsights gives: the matchup
 * rows it reads are written by that pass, and it coalesces per league, so this
 * shares the rankings table's execution rather than starting a second sync.
 * A week with nothing to show renders nothing. A failed read shows the panel
 * that could not be loaded.
 */
async function loadWeekLeadersSection({
  leagueRowId,
  sleeperLeagueId,
  linkUsername,
  searchedUsername,
  viewerSleeperUserId,
  focusedRosterId,
  resynced,
}: {
  leagueRowId: string;
  sleeperLeagueId: string;
  linkUsername: string | null;
  searchedUsername: string | null;
  viewerSleeperUserId: string | null;
  focusedRosterId: number | null;
  resynced: boolean;
}) {
  const admin = createAdminClient();
  await pulseLeagueDerived(admin, leagueRowId, { resynced, includePositionalWar: false });
  const supabase = await createClient();
  const [view, candidates] = await Promise.all([
    loadLeaderboardsCached(leagueRowId, "latest").catch((error) => {
      console.error("[overview] week leaders failed", error);
      return null;
    }),
    loadViewerCandidates(supabase, leagueRowId),
  ]);
  if (!view || view.week === null) return null;
  return (
    <WeekLeadersCard
      view={view}
      sleeperLeagueId={sleeperLeagueId}
      linkUsername={linkUsername}
      viewerRosterId={matchViewerRoster(candidates, searchedUsername, focusedRosterId, viewerSleeperUserId)}
      href={leaderboardsHref(sleeperLeagueId, view.week, linkUsername)}
    />
  );
}

async function FinalStandingsSection(props: Parameters<typeof loadFinalStandingsSection>[0]) {
  return guardPanel({ id: "final-standings", title: "Playoffs" }, () => loadFinalStandingsSection(props));
}

/**
 * The strip that leads to the bracket, from the start of the playoffs on, and
 * the final standings once every place is final. It awaits pulseLeagueDerived, which captures
 * the brackets it reads; the call coalesces with the other sections' own.
 */
async function loadFinalStandingsSection({
  leagueRowId,
  sleeperLeagueId,
  linkUsername,
  searchedUsername,
  viewerSleeperUserId,
  resynced,
}: {
  leagueRowId: string;
  sleeperLeagueId: string;
  linkUsername: string | null;
  searchedUsername: string | null;
  viewerSleeperUserId: string | null;
  resynced: boolean;
}) {
  const admin = createAdminClient();
  await pulseLeagueDerived(admin, leagueRowId, { resynced, includePositionalWar: false });
  const standings = await loadFinalStandingsData(
    admin,
    leagueRowId,
    undefined,
    loadRostersOnce(leagueRowId),
  );
  const shown = overviewStandingsView(standings.state, standings.byRecord);
  if (shown === null) return null;
  const candidates = await loadViewerCandidates(await createClient(), leagueRowId);
  // No focused roster: ?roster= may name somebody else's team.
  const ownRosterId = matchViewerRoster(candidates, searchedUsername, null, viewerSleeperUserId);
  return (
    <>
      {shown !== "block" && (
        <BracketStrip
          standings={standings}
          ownRosterId={ownRosterId}
          sleeperLeagueId={sleeperLeagueId}
          linkUsername={linkUsername}
        />
      )}
      {shown !== "strip" && <FinalStandings standings={standings} ownRosterId={ownRosterId} />}
    </>
  );
}

async function ActivitySection(props: Parameters<typeof loadActivitySection>[0]) {
  return guardPanel({ id: "league-activity", title: "League activity" }, () => loadActivitySection(props));
}

/**
 * The activity log. THE ONLY ONE: capped and scrolling, right here.
 *
 * It used to have a full-length route of its own at `/leagues/[id]/activity`,
 * rendering this same panel from this same loader. The only thing the page
 * added was the per-team filter, and that now renders here, so the route was a
 * second URL for one filter and it is gone (next.config.ts keeps a permanent
 * 308 for links already published to it).
 *
 * The row cap is what is left of the difference, and the panel already handles
 * it honestly: with no full page to escape to, a truncated view offers to
 * NARROW the window instead, which genuinely reveals different entries rather
 * than returning the same forty.
 *
 * Every filter link points back at this page and carries the params that must
 * survive the hop (`username`, `source`), plus the fragment that lands focus on
 * the panel heading rather than merely scrolling to it.
 */
async function loadActivitySection({
  leagueRowId,
  sleeperLeagueId,
  linkUsername,
  days,
  category,
  rosterId,
  sourceParam,
  rankParam,
  picksParam,
  skipHref,
}: {
  /** The heading that follows the log: the rankings, or the public standings. */
  skipHref: string;
  leagueRowId: string;
  sleeperLeagueId: string;
  /** The handle every link in and around the panel should carry, or null.
   *  The log is not filtered by it; it only rides the links. */
  linkUsername: string | null;
  days: number;
  category: ActivityCategory | null;
  rosterId: number | null;
  sourceParam: string | null;
  rankParam: string | null;
  picksParam: string | null;
}) {
  const supabase = await createClient();
  const loaded = await loadLeagueActivity(supabase, {
    leagueRowId,
    sleeperLeagueId,
    days,
    category,
    rosterId,
    limit: ACTIVITY_PANEL_ROWS,
    // Link building only: ActivityContext.searchedUsername is read by
    // writeup.ts withUsername() and by nothing else, so it takes the gated
    // value rather than the viewer's handle.
    searchedUsername: linkUsername,
  });

  // EVERY PARAM THE PAGE READS HAS TO SURVIVE A FILTER CLICK. `rank` and `picks`
  // belong to the rankings table below, and dropping them meant pressing an
  // activity chip silently re-sorted that table under the reader, unannounced,
  // with focus already moved up to the panel heading.
  const carry: Record<string, string> = {};
  if (linkUsername) carry.username = linkUsername;
  if (sourceParam) carry.source = sourceParam;
  if (rankParam) carry.rank = rankParam;
  if (picksParam) carry.picks = picksParam;
  if (days !== ACTIVITY_DEFAULT_DAYS) carry.adays = days === 0 ? "all" : String(days);
  if (rosterId != null) carry.ateam = String(rosterId);
  if (category) carry.acat = category;

  return (
    <LeagueActivityPanel
      id="league-activity"
      loaded={loaded}
      days={days}
      scrollable
      // The rankings panel is what follows the log on this page. Its heading is
      // focusable, so the skip link moves focus rather than only scrolling.
      skipHref={skipHref}
      filters={{
        basePath: leaguePath(sleeperLeagueId),
        carry,
        anchor: "#league-activity-title",
        category,
        available: loaded.availableCategories,
        rosterId,
        teams: loaded.teams,
        // The team chips live here now, because there is no longer a full
        // page for them to live on. Collapsed behind a disclosure rather
        // than rendered flat: twelve of them would double the height of a
        // filter bar sitting on top of the panel whose job is to show
        // entries, and a reader who wants one team goes looking for the
        // control rather than scanning past it.
        showTeams: true,
        collapseTeams: true,
      }}
    />
  );
}

function ActivitySkeleton() {
  // `role="status"` with hidden text, not `aria-hidden`. A pulsing box tells a
  // sighted reader that something is coming and a screen-reader user nothing at
  // all, so without this they find a gap where the feed should be.
  return (
    <div
      role="status"
      className="h-64 animate-pulse motion-reduce:animate-none bg-wash"
    >
      <span className="sr-only">Loading league activity</span>
    </div>
  );
}

function RankingsSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
    >
      <p className="text-sm text-ink-muted">Loading rankings</p>
      <div aria-hidden="true" className="mt-4 space-y-2">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-9 animate-pulse motion-reduce:animate-none bg-wash" />
        ))}
      </div>
    </div>
  );
}

function ExploreLink({
  href,
  icon: Icon,
  label,
  hint,
  samePath = false,
}: {
  href: string;
  icon: LucideIcon;
  label: string;
  hint: string;
  /** Only the query changes: a next/link for that fetched the page and did
   *  not show it, so this one is a plain anchor. */
  samePath?: boolean;
}) {
  const Anchor = samePath ? "a" : Link;
  return (
    <Anchor
      href={href}
      className="ss-row-edge group flex min-h-11 items-center gap-3 border-b border-line-soft py-3 transition-colors hover:bg-wash focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <span
        aria-hidden="true"
        className="flex h-8 w-8 shrink-0 items-center justify-center text-ink"
      >
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-ink">{label}</span>
        <span className="block truncate text-xs text-ink-subtle">{hint}</span>
      </span>
      <ArrowRight
        aria-hidden="true"
        className="h-4 w-4 shrink-0 text-ink-subtle transition-colors group-hover:text-ink"
      />
    </Anchor>
  );
}

async function TeamsPanel(props: Parameters<typeof loadTeamsPanel>[0]) {
  return guardPanel({ id: "teams", title: "Teams" }, () => loadTeamsPanel(props));
}

async function loadTeamsPanel({
  leagueRowId,
  sleeperLeagueId,
  formatSlug,
  sourceSlug,
  searchedUsername,
  viewerSleeperUserId,
  linkUsername,
  focusedRosterId,
  leagueSeason,
  leagueStatus,
  includePicks,
  showPicksToggle,
  isDynasty,
  resynced,
  signedIn,
  draftLeague,
}: {
  draftLeague: DraftJobLeague | undefined;
  /** False for a signed-out reader, who gets rosters with no values. */
  signedIn: boolean;
  leagueRowId: string;
  sleeperLeagueId: string;
  formatSlug: string | null;
  sourceSlug: string | null;
  searchedUsername: string | null;
  viewerSleeperUserId: string | null;
  linkUsername: string | null;
  focusedRosterId: number | null;
  leagueSeason: string | null;
  leagueStatus: string | null;
  includePicks: boolean;
  showPicksToggle: boolean;
  /** Derived from the league's own Sleeper settings, never the global format
   * toggle. Decides which players the roster cut mark is willing to name. */
  isDynasty: boolean;
  /** True when the core sync just contacted Sleeper, so history needs a pull. */
  resynced: boolean;
}) {
  // Values, rankings, and the schedule land here, not in the page shell. The
  // header is already on screen while this runs.
  // includePositionalWar: false. The Teams tab renders no Positional WAR at
  // all, so a curve computed here is work nothing on this tab reads.
  await pulseLeagueDerived(createAdminClient(), leagueRowId, {
    resynced,
    includePositionalWar: false,
  });

  const supabase = await createClient();

  // Readiness reads the synced schedule, so it has to be resolved after the
  // derived pass rather than alongside the page shell.
  const readiness = await loadLeagueReadiness(
    supabase,
    leagueRowId,
    Number(leagueSeason ?? 0),
    leagueStatus,
  );

  const formatConfigId = formatSlug
    ? (await supabase.from("format_configs").select("id").eq("slug", formatSlug).maybeSingle()).data?.id ?? null
    : null;

  const [teams, pulseView] = await Promise.all([
    loadLeagueTeamCards(
      supabase,
      leagueRowId,
      formatConfigId,
      sourceSlug,
      leagueSeason,
      leagueStatus,
      includePicks,
    ),
    readiness.preDraft || !leagueSeason || !signedIn
      ? Promise.resolve(null)
      : loadPowerPulseView(
          supabase,
          leagueRowId,
          Number(leagueSeason),
          formatConfigId,
          sourceSlug,
        ),
  ]);
  if (teams.length === 0) {
    return (
      <p className="text-sm text-ink-muted">
        No rosters synced yet. Try refreshing in a moment.
      </p>
    );
  }

  // Contender / Loaded / Bubble / Rebuilder per roster, so a team card
  // carries the same tag the rankings table and the league list show.
  const statusByRoster: Record<string, TeamStatus> = {};
  for (const t of pulseView?.teams ?? []) {
    if (t.status) statusByRoster[t.rosterRowId] = t.status;
  }

  const draftRoomHref = readiness.preDraft
    ? await readDraftRoomHref(sleeperLeagueId, draftLeague, linkUsername)
    : null;

  return (
    <section aria-labelledby="teams-heading" className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="teams-heading" className="ss-display text-[28px] sm:text-[32px]">
          Teams ({teams.length})
        </h2>
        {searchedUsername && (
          <p className="text-xs text-ink-subtle">
            Defaulting to <span className="font-medium text-ink">@{searchedUsername}</span>.
            Tap other team chips to compare side-by-side.
          </p>
        )}
      </div>
      {readiness.preDraft && (
        <PreDraftNotice
          readiness={readiness}
          teams={[]}
          season={leagueSeason}
          variant="inline"
          draftRoomHref={draftRoomHref}
        />
      )}
      {showPicksToggle && (
        <div className="flex justify-start">
          <PicksToggle includePicks={includePicks} />
        </div>
      )}
      {signedIn ? null : (
        <LeagueSignInPanel
          sleeperLeagueId={sleeperLeagueId}
          title="Sign in for player and team values"
          headingLevel={3}
          body="Every roster in this league is open to everyone. Player values, team ranks and status tags need a free FF Beacon account."
          returnPath={leaguePath(sleeperLeagueId, "?tab=teams")}
        />
      )}
      <TeamFilter
        teams={teams}
        sleeperLeagueId={sleeperLeagueId}
        searchedUsername={searchedUsername}
        viewerSleeperUserId={viewerSleeperUserId}
        linkUsername={linkUsername}
        focusedRosterId={focusedRosterId}
        valueIsBeacon={sourceSlug === "ffbeacon"}
        statusByRoster={statusByRoster}
        sourceSlug={sourceSlug}
        isDynasty={isDynasty}
      />
    </section>
  );
}

/**
 * The signed-out standings, inside their own boundary.
 *
 * It still awaits the derived pass, for one reason: that pass is also what
 * pulls the league's transaction history, and the activity log and the
 * Transactions page (both public) read it. Without this a league that only
 * signed-out readers open would never get its history. The pass is gated by
 * its own freshness checks and the page budget, and Positional WAR is off.
 */
async function PublicStandingsSection({
  leagueRowId,
  sleeperLeagueId,
  linkUsername,
  resynced,
}: {
  leagueRowId: string;
  sleeperLeagueId: string;
  linkUsername: string | null;
  resynced: boolean;
}) {
  await pulseLeagueDerived(createAdminClient(), leagueRowId, {
    resynced,
    includePositionalWar: false,
  });
  return (
    <PublicStandings
      leagueRowId={leagueRowId}
      sleeperLeagueId={sleeperLeagueId}
      linkUsername={linkUsername}
    />
  );
}

async function PowerRankingsSection(props: Parameters<typeof loadPowerRankingsSection>[0]) {
  return guardPanel({ id: "pr", title: "Power Rankings" }, () => loadPowerRankingsSection(props));
}

async function loadPowerRankingsSection({
  leagueRowId,
  sleeperLeagueId,
  formatSlug,
  sourceSlug,
  formatDisplay,
  sourceDisplay,
  leagueSeason,
  leagueStatus,
  linkUsername,
  includePicks,
  showPicksToggle,
  rankMode,
  powerPulseHref,
  resynced,
  draftLeague,
}: {
  draftLeague: DraftJobLeague | undefined;
  leagueRowId: string;
  sleeperLeagueId: string;
  formatSlug: string | null;
  sourceSlug: string | null;
  formatDisplay: string;
  sourceDisplay: string;
  leagueSeason: string | null;
  leagueStatus: string | null;
  /** The handle each row link should carry, or null. */
  linkUsername: string | null;
  includePicks: boolean;
  showPicksToggle: boolean;
  /** Requested row order. Falls back to value when Power Pulse has no rows. */
  rankMode: RankMode;
  /** Link to the full Power Pulse tab, with the searched handle forwarded. */
  powerPulseHref: string;
  /** True when the core sync just contacted Sleeper, so history needs a pull. */
  resynced: boolean;
}) {
  // Values, rankings, and the schedule land here, not in the page shell. The
  // header is already on screen while this runs.
  //
  // includePositionalWar: false. THIS is the boundary that shows the rankings
  // table, and a cold curve costs about ten seconds. The flag and the comment
  // explaining it have been sitting on TeamsPanel since the feature shipped,
  // which renders no rankings table and no curve, so the call that actually
  // needed the flag never had it and the overview's primary content waited on
  // a Positional WAR compute on every cold fingerprint. The rail card owns
  // that compute now, behind its own boundary; see
  // components/league-war/positional-war-section.tsx WarRailSection.
  await pulseLeagueDerived(createAdminClient(), leagueRowId, {
    resynced,
    includePositionalWar: false,
  });

  const supabase = await createClient();

  // Readiness reads the synced schedule, so it has to be resolved after the
  // derived pass rather than alongside the page shell. Pre-draft leagues get a
  // listing with a warning, not a ranking.
  const readiness = await loadLeagueReadiness(
    supabase,
    leagueRowId,
    Number(leagueSeason ?? 0),
    leagueStatus,
  );

  if (readiness.preDraft) {
    return (
      <PreDraftRoster
        leagueRowId={leagueRowId}
        leagueSeason={leagueSeason}
        leagueStatus={leagueStatus}
        readiness={readiness}
        draftRoomHref={await readDraftRoomHref(sleeperLeagueId, draftLeague, linkUsername)}
      />
    );
  }

  if (!sourceSlug || !formatSlug) {
    return (
      <p className="text-sm text-ink-muted">
        No values available for this league's format.
      </p>
    );
  }

  const { data: formatRow } = await supabase
    .from("format_configs")
    .select("id")
    .eq("slug", formatSlug)
    .maybeSingle();

  if (!formatRow) {
    return (
      <p className="text-sm text-ink-muted">
        Unknown format <span className="font-mono">{formatSlug}</span>.
      </p>
    );
  }

  // A finished league's values are frozen (see powerRankingsAreStale in
  // lib/league-pulse.ts), so the table says when they stopped. It needs only
  // the format and the source already resolved above, so it rides in the wave
  // below rather than costing a round trip after it, and for a live league it
  // is not a query at all.
  const seasonComplete = (leagueStatus ?? "").toLowerCase() === "complete";

  // Reuse the same loader the Teams tab uses. It already computes per-position
  // ranks across the league, so the table can render them directly without
  // re-fetching or re-deriving.
  const [teams, pulseView, frozenRow] = await Promise.all([
    loadLeagueTeamCards(
      supabase,
      leagueRowId,
      formatRow.id,
      sourceSlug,
      leagueSeason,
      leagueStatus,
      includePicks,
    ),
    leagueSeason
      ? loadPowerPulseView(supabase, leagueRowId, Number(leagueSeason), formatRow.id, sourceSlug)
      : Promise.resolve(null),
    seasonComplete
      ? supabase
          .from("league_power_rankings_cache")
          .select("generated_at")
          .eq("league_id", leagueRowId)
          .eq("format_config_id", formatRow.id)
          .eq("source", sourceSlug)
          .order("generated_at", { ascending: false })
          .limit(1)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const frozenAt = frozenRow.data?.generated_at ?? null;

  // Power Pulse, keyed by roster row id so it can decorate the value rows.
  const pulseByRoster = new Map(
    (pulseView?.teams ?? []).map((t) => [t.rosterRowId, t]),
  );
  const pulseAvailable = pulseByRoster.size > 0;
  // Power Pulse is the default ordering: a "power ranking" should rank by who
  // wins games. `?rank=value` restores the pure trade-value ordering, which is
  // still a question people legitimately want answered.
  const effectiveMode: RankMode = rankMode === "value" || !pulseAvailable ? "value" : "pulse";

  const ranked = teams
    .filter((t) => t.displayOverallRank != null)
    .sort((a, b) => {
      if (effectiveMode === "pulse") {
        const ap = pulseByRoster.get(a.rosterRowId)?.pulseRank ?? Number.MAX_SAFE_INTEGER;
        const bp = pulseByRoster.get(b.rosterRowId)?.pulseRank ?? Number.MAX_SAFE_INTEGER;
        if (ap !== bp) return ap - bp;
      }
      return (
        (a.displayOverallRank ?? Number.MAX_SAFE_INTEGER) -
        (b.displayOverallRank ?? Number.MAX_SAFE_INTEGER)
      );
    });

  if (ranked.length === 0) {
    return (
      <Panel
        id="pr"
        headingFocusable
        eyebrow="Standings"
        title="Power Rankings"
        helper={`${formatDisplay}, ${sourceDisplay}`}
      >
        <p className="text-sm text-ink-muted">
          Power rankings for this league are not ready yet. Refresh the page in a minute.
        </p>
      </Panel>
    );
  }

  const teamCount = teams.length;
  const valueRankByRoster = new Map(
    ranked
      .slice()
      .sort(
        (a, b) =>
          (a.displayOverallRank ?? Number.MAX_SAFE_INTEGER) -
          (b.displayOverallRank ?? Number.MAX_SAFE_INTEGER),
      )
      .map((t, i) => [t.rosterRowId, i + 1]),
  );

  // Short on purpose. The table's own columns and the sr-only caption below
  // carry the detail; this line only has to say what the order means and where
  // the numbers came from.
  const helper =
    effectiveMode === "pulse"
      ? `Expected performance from here, in this league's scoring. Team value ${includePicks ? "with" : "without"} picks, via ${sourceDisplay}.`
      : `Ranked by team value${includePicks ? "" : ", picks excluded"}. ${formatDisplay}, ${sourceDisplay}.`;

  return (
    <Panel
      id="pr"
      headingFocusable
      eyebrow="Standings"
      title="Power Rankings"
      helper={helper}
      bodyClassName="p-0"
      action={
        pulseAvailable ? (
          // Small on purpose, and sitting across from the heading rather than
          // under it. A 44px-tall pill here was the widest thing in the panel
          // header on a phone and pushed the table down for it.
          //
          // The visible pill is about 24px tall; the transparent ::after
          // stretches the tap target back to 44 without adding any bulk to the
          // layout. The header padding above and below is empty, so the larger
          // target has nothing to steal a tap from.
          <Link
            href={powerPulseHref}
            className="relative inline-flex items-center gap-1 border border-line bg-wash px-2 py-1 text-xs font-semibold text-ink transition-colors after:absolute after:inset-x-0 after:-inset-y-3 after:content-[''] hover:bg-wash focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus sm:px-3 sm:py-2 sm:after:hidden"
          >
            Full Power Pulse
            <span aria-hidden="true">→</span>
          </Link>
        ) : undefined
      }
    >
      {/* One row, never two. The rank toggle takes the full width on its own,
          and splits it in half with the draft picks switch when that is on
          screen.

          Draft picks only matter to the value ordering. Power Pulse is a
          competitive score that never counts a pick, so the switch would be a
          control with nothing to do while that mode is selected. It appears
          when the reader switches to team value. */}
      <div className="flex items-stretch gap-2 border-b border-line-soft px-4 py-3 sm:flex-wrap sm:items-center sm:gap-3 sm:px-5">
        <RankModeToggle mode={effectiveMode} pulseAvailable={pulseAvailable} />
        {showPicksToggle && effectiveMode === "value" && (
          <PicksToggle includePicks={includePicks} />
        )}
      </div>
      {seasonComplete && (
        <div className="border-b border-line-soft px-4 py-3 sm:px-5">
          <FrozenValuesNote generatedAt={frozenAt} />
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">
            League power rankings, ordered by{" "}
            {effectiveMode === "pulse" ? "Power Pulse" : "team value"}. Columns:
            rank, team, Power Pulse score, title and playoff odds or playoff
            result, outlook, position ranks{includePicks ? ", Picks" : ""}, and
            team value{includePicks ? "" : " counting players only"}. The top
            three and bottom three at each position are marked.
          </caption>
          <thead className="bg-ground text-left text-xs font-semibold uppercase tracking-wide text-ink-subtle">
            <tr>
              <th scope="col" className="w-px whitespace-nowrap px-2 py-3 text-center">
                Rank
              </th>
              <th scope="col" className="px-3 py-3">
                Team
              </th>
              <th scope="col" className="px-2 py-3 text-center">
                Pulse
              </th>
              <th scope="col" className="px-2 py-3 text-left">
                Odds
              </th>
              <th scope="col" className="hidden px-3 py-3 text-left md:table-cell">
                Outlook
              </th>
              <th scope="col" className="hidden px-3 py-3 text-center md:table-cell">
                QB
              </th>
              <th scope="col" className="hidden px-3 py-3 text-center md:table-cell">
                RB
              </th>
              <th scope="col" className="hidden px-3 py-3 text-center md:table-cell">
                WR
              </th>
              <th scope="col" className="hidden px-3 py-3 text-center md:table-cell">
                TE
              </th>
              {includePicks && (
                <th scope="col" className="hidden px-4 py-3 text-center md:table-cell">
                  Picks
                </th>
              )}
              <th scope="col" className="hidden px-4 py-3 text-right md:table-cell">
                Value
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line-soft">
            {ranked.map((t, i) => (
              <PowerRankingsRow
                key={t.rosterRowId}
                sleeperLeagueId={sleeperLeagueId}
                linkUsername={linkUsername}
                teamCount={teamCount}
                valueIsBeacon={sourceSlug === "ffbeacon"}
                showPicks={includePicks}
                data={{
                  rosterRowId: t.rosterRowId,
                  sleeperRosterId: t.sleeperRosterId,
                  teamName: t.teamName,
                  ownerHandle: t.ownerSleeperUsername,
                  ownerAvatarId: t.ownerAvatarId,
                  // The leading rank column follows whichever mode is active.
                  overallRank:
                    effectiveMode === "pulse"
                      ? pulseByRoster.get(t.rosterRowId)?.pulseRank ?? i + 1
                      : t.displayOverallRank,
                  powerPulse: pulseByRoster.get(t.rosterRowId)?.powerPulse ?? null,
                  pulseRank: pulseByRoster.get(t.rosterRowId)?.pulseRank ?? null,
                  valueRank: valueRankByRoster.get(t.rosterRowId) ?? null,
                  status: pulseByRoster.get(t.rosterRowId)?.status ?? null,
                  odds: (() => {
                    const pulseTeam = pulseByRoster.get(t.rosterRowId);
                    return pulseTeam
                      ? oddsSummary(pulseTeam, pulseView?.playoffPhase ?? null)
                      : null;
                  })(),
                  positionRanks: {
                    QB: t.positionRanks.QB,
                    RB: t.positionRanks.RB,
                    WR: t.positionRanks.WR,
                    TE: t.positionRanks.TE,
                    PICKS: t.statRanks.picks,
                  },
                  record: {
                    wins: t.record.wins,
                    losses: t.record.losses,
                    ties: t.record.ties,
                  },
                  totalValue: t.displayTotalValue,
                }}
              />
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}


/**
 * The overview's stand-in for the rankings table before a league has drafted.
 *
 * The teams are still listed, which is what the reader came for, but nothing
 * is ranked and the notice above says so in as many words. Sorting by name
 * rather than by any cached number is deliberate: an alphabetical list cannot
 * be mistaken for a standings table the way a numbered one can.
 */
async function PreDraftRoster({
  leagueRowId,
  leagueSeason,
  leagueStatus,
  readiness,
  draftRoomHref,
}: {
  leagueRowId: string;
  leagueSeason: string | null;
  leagueStatus: string | null;
  readiness: LeagueReadiness;
  draftRoomHref: string | null;
}) {
  const supabase = await createClient();
  const teams = await loadLeagueTeamCards(
    supabase,
    leagueRowId,
    null,
    null,
    leagueSeason,
    leagueStatus,
    false,
  );

  return (
    <div className="space-y-6">
      <PreDraftNotice
        readiness={readiness}
        teams={[]}
        season={leagueSeason}
        variant="inline"
        draftRoomHref={draftRoomHref}
      />
      <Panel
        id="pr"
        headingFocusable
        eyebrow="Standings"
        title="Power Rankings"
        helper="Listed alphabetically. There is no ranking to show until the draft finishes and the schedule posts."
        bodyClassName="p-0"
      >
        {teams.length === 0 ? (
          <p className="px-4 py-4 text-sm text-ink-muted sm:px-5">
            No rosters synced yet. Try refreshing in a moment.
          </p>
        ) : (
          <ul role="list" className="divide-y divide-line-soft">
            {[...teams]
              .sort((a, b) => a.teamName.localeCompare(b.teamName))
              .map((t) => (
                <li
                  key={t.rosterRowId}
                  className="flex items-center gap-3 px-4 py-3 sm:px-5"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink">
                      {t.teamName}
                    </span>
                    {t.ownerSleeperUsername && (
                      <span className="block truncate text-xs text-ink-subtle">
                        @{t.ownerSleeperUsername}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 font-mono text-xs tabular-nums text-ink-subtle">
                    {t.record.wins}-{t.record.losses}
                    {t.record.ties ? `-${t.record.ties}` : ""}
                  </span>
                </li>
              ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

/**
 * True when either roster has no Blueprint: the one the panel is about
 * (`?roster=` included) or the reader's own. Nothing is then offered.
 */
function noBlueprintFor(
  settings: SleeperLeague["settings"] | null,
  rosters: Awaited<ReturnType<typeof loadRostersOnce>>,
  rosterIds: Array<number | null>,
): boolean {
  const chopped = isChoppedSettings(settings, rosters.map((r) => r.eliminatedWeek ?? null));
  return rosters.some(
    (r) =>
      rosterIds.includes(r.sleeperRosterId) &&
      blueprintBlock(chopped, {
        eliminatedWeek: r.eliminatedWeek,
        playerCount: r.playerSleeperIds.length,
      }) !== null,
  );
}

async function ReviewStripSection(props: Parameters<typeof loadReviewStripSection>[0]) {
  return guardPanel(null, () => loadReviewStripSection(props));
}

/** The Personal Team Review strip, under the Blueprint call to action. */
async function loadReviewStripSection({
  leagueRowId,
  sleeperLeagueId,
  linkUsername,
  searchedUsername,
  focusedRosterId,
  viewerSleeperUserId,
  settings,
}: {
  leagueRowId: string;
  sleeperLeagueId: string;
  linkUsername: string | null;
  searchedUsername: string | null;
  focusedRosterId: number | null;
  viewerSleeperUserId: string | null;
  settings: SleeperLeague["settings"] | null;
}) {
  const offer = await loadOfferState(createAdminClient());
  if (!offer.settings.placements.overviewStrip) return null;
  const [candidates, rosters] = await Promise.all([
    loadViewerCandidates(await createClient(), leagueRowId),
    // A failed read offers nothing.
    loadRostersOnce(leagueRowId).catch(() => null),
  ]);
  if (!rosters) return null;
  const rosterId = matchViewerRoster(candidates, searchedUsername, focusedRosterId, viewerSleeperUserId);
  const ownId = matchViewerRoster(candidates, searchedUsername, null, viewerSleeperUserId);
  if (noBlueprintFor(settings, rosters, [rosterId, ownId])) return null;
  return (
    <ReviewStrip
      offer={offer}
      placement="league-overview"
      sleeperLeagueId={sleeperLeagueId}
      rosterId={rosterId}
      linkUsername={linkUsername}
      detailHref={reviewSectionHref({ sleeperLeagueId, rosterId, linkUsername })}
    />
  );
}

async function BlueprintCtaSection(props: Parameters<typeof loadBlueprintCtaSection>[0]) {
  return guardPanel(null, () => loadBlueprintCtaSection(props));
}

async function loadBlueprintCtaSection({
  leagueRowId,
  sleeperLeagueId,
  season,
  sourceSlug,
  linkUsername,
  searchedUsername,
  focusedRosterId,
  viewerSleeperUserId,
  settings,
  plus,
  signedIn,
}: {
  /** Set only while Beacon Plus is on sale. */
  plus: AdWindow | null;
  /** A signed-out reader is shown no grade. */
  signedIn: boolean;
  leagueRowId: string;
  sleeperLeagueId: string;
  season: string | null;
  sourceSlug: string;
  linkUsername: string | null;
  searchedUsername: string | null;
  focusedRosterId: number | null;
  viewerSleeperUserId: string | null;
  settings: SleeperLeague["settings"] | null;
}) {
  const supabase = await createClient();
  const admin = createAdminClient();
  const [candidates, rosters, reader] = await Promise.all([
    loadViewerCandidates(supabase, leagueRowId),
    // A failed read offers nothing.
    loadRostersOnce(leagueRowId).catch((error: unknown) => {
      console.error("[league] blueprint roster read failed", error);
      return null;
    }),
    loadGamePlanReader(leagueRowId),
  ]);
  if (!rosters) return null;
  // Once the paywall is in force a member opens their own team only, so the
  // block is about that team whatever the address is looking at.
  const memberTeam = reader.kind === "member" ? reader.team : null;
  const viewerRosterId = memberTeam
    ? ownRosterId(memberTeam)
    : matchViewerRoster(candidates, searchedUsername, focusedRosterId, viewerSleeperUserId);
  const ownId = memberTeam ? viewerRosterId : matchViewerRoster(candidates, searchedUsername, null, viewerSleeperUserId);
  if (noBlueprintFor(settings, rosters, [viewerRosterId, ownId])) return null;
  const viewerTeamName =
    viewerRosterId != null ? (rosters.find((r) => r.sleeperRosterId === viewerRosterId)?.teamName ?? null) : null;
  const figure =
    signedIn && viewerRosterId != null && season && sourceSlug
      ? await loadBlueprintCtaFigure(admin, leagueRowId, viewerRosterId, season, sourceSlug)
      : null;
  const review = plus ? await loadCheapestReview("league-overview") : null;
  const reviewRow = review ? (
    <OverviewReviewRow
      review={review}
      sleeperLeagueId={sleeperLeagueId}
      rosterId={viewerRosterId}
      linkUsername={linkUsername}
    />
  ) : null;
  if (memberTeam && viewerRosterId === null) {
    return (
      <MemberGamePlanCta
        known={memberTeam.status === "known"}
        readFailed={memberTeam.status === "unknown" && memberTeam.reason === "failed"}
      >
        {reviewRow}
      </MemberGamePlanCta>
    );
  }
  if (reader.kind === "not-member") {
    const gamePlanHref = leagueHref(
      sleeperLeagueId,
      viewerRosterId != null ? `/game-plan?roster=${viewerRosterId}` : "/game-plan",
      linkUsername,
    );
    // A failed membership read sells nothing: they may be a member.
    const checkFailed = reader.checkFailed === true;
    if (plus && !checkFailed) {
      const [reader, monthlyCents] = await Promise.all([loadAdReader(), loadMonthlyCents()]);
      if (reader === "sell" && monthlyCents !== null) {
        return (
          <PlusOverviewBlock
            variant="after"
            startDate={plus.startDate}
            monthlyCents={monthlyCents}
            teamName={viewerTeamName}
            grade={figure ? figure.overall.toFixed(1) : null}
            gradedAt={figure?.generatedAt ?? null}
            gamePlanHref={gamePlanHref}
          >
            {reviewRow}
          </PlusOverviewBlock>
        );
      }
    }
    return (
      <LockedGamePlanCta
        teamName={viewerTeamName}
        figure={figure}
        gamePlanHref={gamePlanHref}
        showPlusLink={!plus}
        checkFailed={checkFailed}
      >
        {reviewRow}
      </LockedGamePlanCta>
    );
  }
  // Before the paywall date a reader who may be sold to is told when it ends.
  const freeUntil = plus?.state === "before" && (await loadAdReader()) === "sell" ? plus.startDate : undefined;
  return (
    <BlueprintCta
      freeUntil={freeUntil}
      sleeperLeagueId={sleeperLeagueId}
      linkUsername={linkUsername}
      viewerRosterId={viewerRosterId}
      viewerTeamName={viewerTeamName}
      figure={figure}
    >
      {reviewRow}
    </BlueprintCta>
  );
}
