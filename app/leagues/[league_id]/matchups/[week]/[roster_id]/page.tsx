import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, CalendarDays } from "lucide-react";
import { Suspense, cache } from "react";
import { notFound } from "next/navigation";
import { formatTeamLabel, ownerLine } from "@/lib/team-label";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { resolveSleeperViewer } from "@/lib/sleeper-handle/resolve";
import { viewerLinkUsername } from "@/lib/sleeper-handle/types";
import { pulseLeagueDerived } from "@/lib/league-pulse";
import { resolveSourceSlug } from "@/lib/preferences";
import { resolveLeagueContext } from "@/lib/league-format-resolution";
import { loadLeagueHeaderActions } from "@/lib/league-header-data";
import { leagueMastheadProps } from "@/lib/league-masthead";
import { LeagueShell } from "@/components/league-shell";
import { guardPanel } from "@/lib/guard-league-panel";
import { getSyncedLeague } from "@/lib/league-synced-page";
import { LeagueLoadError } from "@/components/league-load-error";
import { Panel } from "@/components/dashboard-panel";
import { SleeperAvatar } from "@/components/sleeper-avatar";
import { MAX_MATCHUP_WEEK } from "@/lib/league-matchups";
import {
  loadMatchupDetail,
  loadScheduleBoard,
  resolveScheduleWeek,
} from "@/lib/league-schedule/data";
import type {
  MatchupSide,
  MatchupView,
  ScheduleBoard,
} from "@/lib/league-schedule/types";
import { MatchupTable } from "@/components/league-schedule/matchup-table";
import { ShareStrip as SharedShareStrip } from "@/components/share-strip";
import {
  buildShareCard,
  decidingScore,
  describeShareCard,
  roundNote,
} from "@/lib/league-schedule/share-card";
import { WinProbBar } from "@/components/league-schedule/win-prob-bar";
import { BenchUpgrades } from "@/components/league-schedule/bench-upgrades";
import { ChoppedState } from "@/components/league-season/chopped-state";
import { matchViewerRoster } from "@/lib/league-viewer";
import { ScheduleEmpty } from "@/components/league-schedule/schedule-empty";
import {
  CHIP,
  fmtPoints,
  recordLabel,
} from "@/components/league-schedule/format";
import { leagueHref as buildLeagueHref, leaguePath } from "@/lib/league-links";
import { resolvePlayoffWeekStart } from "@/lib/power-pulse/playoff-defaults";
import { refuseLeagueView } from "@/components/league-view-refused";
import { lockedMatchupPage } from "@/lib/league-locked-pages";
import { lockedLeagueMetadata, storedLeagueForMetadata } from "@/lib/league-reader";
import { eliminatedWeek, isChoppedLeague } from "@/lib/chopped/league";
import { choppedOutWeek, isOutForWeek } from "@/lib/chopped/team-state";
import { matchupDescription } from "@/lib/league-schedule/matchup-description";
import { unpairedReason } from "@/lib/league-schedule/notices";
import { SCHEDULE_UNREAD_NOTICE } from "@/lib/nfl-opponent";

export const dynamic = "force-dynamic";

/**
 * The largest roster number this route will look up.
 *
 * Sleeper roster ids are 1-based and dense, and the biggest league anybody
 * actually plays is well under this. The bound is not about the cost of one
 * lookup, which is two indexed queries resolved in memory. It is that
 * /api/og/matchup shares this key space and answers with `s-maxage=3600`, so an
 * unbounded id lets anyone mint an unlimited number of distinct URLs and park a
 * 404 image at each of them for an hour.
 */
const MAX_ROSTER_ID = 64;

/**
 * Both team names for the tab title and the share card.
 *
 * Narrow reads rather than the full detail loader, because a title needs a few
 * strings and the loader projects sixty players. Every step is allowed to come
 * back empty: this route is the one people paste into a group chat, so a link
 * to a week that does not exist still has to produce a page rather than a crash
 * inside generateMetadata.
 *
 * Stored rows only, never a sync. Null when we hold no league row.
 *
 * Cached on its three primitives. generateMetadata is the only caller today,
 * but Next.js is free to invoke it more than once per request while it streams
 * metadata, and four queries per extra invocation is four too many.
 */
const loadMatchupTitle = cache(
  async (
    sleeperLeagueId: string,
    week: number,
    sleeperRosterId: number,
  ): Promise<{
    leagueName: string;
    home: string;
    away: string | null;
    /** The week each side was chopped, when that is before this week. */
    homeOutWeek: number | null;
    awayOutWeek: number | null;
  } | null> => {
    const supabase = await createClient();
    const league = await storedLeagueForMetadata(sleeperLeagueId);
    if (!league) return null;

    const { data: rows } = await supabase
      .from("league_matchups")
      .select("sleeper_roster_id, matchup_id")
      .eq("league_id", league.id)
      .eq("season", Number(league.season))
      .eq("week", week);

    const homeRow = (rows ?? []).find(
      (r) => Number(r.sleeper_roster_id) === sleeperRosterId,
    );
    if (!homeRow)
      return {
        leagueName: league.name,
        home: `Roster ${sleeperRosterId}`,
        away: null,
        homeOutWeek: null,
        awayOutWeek: null,
      };

    const awayRow =
      homeRow.matchup_id == null
        ? null
        : ((rows ?? []).find(
            (r) =>
              r.matchup_id === homeRow.matchup_id &&
              Number(r.sleeper_roster_id) !== sleeperRosterId,
          ) ?? null);

    const [rostersRes, usersRes] = await Promise.all([
      supabase
        .from("rosters")
        .select("sleeper_roster_id, owner_user_id, eliminated:metadata->settings->eliminated")
        .eq("league_id", league.id),
      supabase
        .from("league_users")
        .select("sleeper_user_id, display_name, team_name")
        .eq("league_id", league.id),
    ]);

    const usersById = new Map(
      (usersRes.data ?? []).map((u) => [u.sleeper_user_id, u] as const),
    );
    const nameOf = (rosterId: number): string => {
      const roster = (rostersRes.data ?? []).find(
        (r) => Number(r.sleeper_roster_id) === rosterId,
      );
      const user = roster?.owner_user_id
        ? usersById.get(roster.owner_user_id)
        : null;
      return formatTeamLabel({
        teamName: user?.team_name,
        username: user?.display_name,
        sleeperRosterId: rosterId,
      });
    };

    const eliminatedByRoster = new Map(
      (rostersRes.data ?? []).map((r) => [
        Number(r.sleeper_roster_id),
        eliminatedWeek({ eliminated: (r as { eliminated?: unknown }).eliminated }),
      ]),
    );
    const chopped = isChoppedLeague(
      league.settings ?? undefined,
      [...eliminatedByRoster.values()],
    );
    const outWeekOf = (rosterId: number): number | null => {
      const out = choppedOutWeek(chopped, eliminatedByRoster.get(rosterId));
      return isOutForWeek(out, week) ? out : null;
    };
    const awayId = awayRow ? Number(awayRow.sleeper_roster_id) : null;

    return {
      leagueName: league.name,
      home: nameOf(sleeperRosterId),
      away: awayId === null ? null : nameOf(awayId),
      homeOutWeek: outWeekOf(sleeperRosterId),
      awayOutWeek: awayId === null ? null : outWeekOf(awayId),
    };
  },
);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ league_id: string; week: string; roster_id: string }>;
}): Promise<Metadata> {
  const { league_id, week: weekParam, roster_id } = await params;
  const week = intOrNull(weekParam);
  const rosterId = intOrNull(roster_id);
  // Same bounds the page enforces. A title is not a reason to run four queries
  // for a roster number nobody could have.
  if (
    week === null ||
    week < 1 ||
    week > MAX_MATCHUP_WEEK ||
    rosterId === null ||
    rosterId < 1 ||
    rosterId > MAX_ROSTER_ID
  ) {
    return { title: "Matchup not found", robots: { index: false, follow: true } };
  }

  // Signed out: the preview card only, from the stored row, with no sync
  // (lib/league-locked-pages.ts).
  const lockedMetadata = await lockedLeagueMetadata(
    league_id,
    lockedMatchupPage(String(week), String(rosterId)),
    `/api/og/matchup/${league_id}/${week}/${rosterId}`,
  );
  if (lockedMetadata) return lockedMetadata;

  const names = await loadMatchupTitle(league_id, week, rosterId);
  if (!names) return { title: "Matchup", robots: { index: false, follow: true } };

  const title = names.away
    ? `${names.home} vs ${names.away}, week ${week}`
    : `${names.home}, week ${week}`;
  const description = matchupDescription({
    week,
    leagueName: names.leagueName,
    home: { name: names.home, outWeek: names.homeOutWeek },
    away: names.away === null ? null : { name: names.away, outWeek: names.awayOutWeek },
  });
  const ogPath = `/api/og/matchup/${league_id}/${week}/${rosterId}`;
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
    twitter: { card: "summary_large_image", title, images: [ogPath] },
  };
}

export default async function LeagueMatchupPage({
  params,
  searchParams,
}: {
  params: Promise<{ league_id: string; week: string; roster_id: string }>;
  searchParams: Promise<{ username?: string; source?: string }>;
}) {
  const {
    league_id: sleeperLeagueId,
    week: weekParam,
    roster_id: rosterParam,
  } = await params;
  // The league page budget (lib/league-view-gate.ts). First, before any read.
  const refused = await refuseLeagueView(
    sleeperLeagueId,
    lockedMatchupPage(weekParam, rosterParam),
    searchParams,
  );
  if (refused) return refused;
  const sp = await searchParams;

  // A route segment is whatever somebody typed. Anything that is not a real
  // week or a real roster number is a 404 before a single query runs, rather
  // than a query with a NaN in it. Both ends are bounded: an unbounded roster
  // number is an endless supply of distinct URLs, and the share card for this
  // route carries an hour of CDN cache, so every one of them would be a
  // separate stored 404 image.
  const week = intOrNull(weekParam);
  const sleeperRosterId = intOrNull(rosterParam);
  if (week === null || week < 1 || week > MAX_MATCHUP_WEEK) notFound();
  if (
    sleeperRosterId === null ||
    sleeperRosterId < 1 ||
    sleeperRosterId > MAX_ROSTER_ID
  ) {
    notFound();
  }

  const adminClient = createAdminClient();
  const synced = await getSyncedLeague(sleeperLeagueId);
  if (synced.status === "failed") return <LeagueLoadError />;
  if (synced.status !== "ok") notFound();
  const { league, cached: pulseCached } = synced;

  const supabase = await createClient();
  const sleeperLeague = league.metadata as unknown as Parameters<
    typeof resolveLeagueContext
  >[1];

  // WAVE ONE. Who this page is acting for (the ?username= handle when there is
  // one, otherwise the reader's own saved handle,
  // lib/sleeper-handle/resolve.ts) and the source preference are independent
  // reads, neither consuming the other's result. Every link below carries the
  // handle only when the reader arrived on one, so a saved reader's copied
  // link resolves to the RECIPIENT's identity.
  const [viewer, resolvedSource] = await Promise.all([
    resolveSleeperViewer(supabase, sp.username),
    resolveSourceSlug(supabase, sp.source),
  ]);
  const linkUsername = viewerLinkUsername(viewer);

  // WAVE TWO. The header actions need the viewer resolved above; the format
  // resolution needs the source slug resolved above. Neither needs the
  // other's result, so they run together rather than one after another.
  const [{ otherLeagues }, context] = await Promise.all([
    loadLeagueHeaderActions(
      supabase,
      league.id,
      sleeperLeagueId,
      viewer,
      league.season != null ? String(league.season) : null,
    ),
    resolveLeagueContext(adminClient, sleeperLeague, resolvedSource.slug),
  ]);

  const homeHref = linkUsername
    ? `/tools/league-pulse?username=${encodeURIComponent(linkUsername)}`
    : "/tools/league-pulse";
  const leagueHref = buildLeagueHref(sleeperLeagueId, "", linkUsername);
  const scheduleHref = buildLeagueHref(
    sleeperLeagueId,
    `/matchups?view=week&week=${week}`,
    linkUsername,
  );

  const mastheadProps = leagueMastheadProps(league, context, pulseCached);

  return (
    <LeagueShell
      sleeperLeagueId={sleeperLeagueId}
      activeTab="matchups"
      noOffer
      viewer={viewer}
      homeHref={homeHref}
      crumbs={[
        { label: league.name, href: leagueHref },
        { label: "Matchups", href: scheduleHref },
        { label: `Week ${week}` },
      ]}
      copyHref={leaguePath(sleeperLeagueId, `/matchups/${week}/${sleeperRosterId}`)}
      copyAriaLabel={`Copy link to this week ${week} matchup`}
      otherLeagues={otherLeagues}
      masthead={mastheadProps}
    >
      <Suspense fallback={<MatchupSkeleton week={week} />}>
        <MatchupBody
          leagueRowId={league.id}
          sleeperLeagueId={sleeperLeagueId}
          season={Number(league.season)}
          playoffWeekStart={resolvePlayoffWeekStart(league.metadata)}
          week={week}
          sleeperRosterId={sleeperRosterId}
          resynced={!pulseCached}
          linkUsername={linkUsername}
          searchedUsername={viewer?.username ?? null}
          viewerSleeperUserId={viewer?.sleeperUserId ?? null}
          scheduleHref={scheduleHref}
          leagueName={league.name}
        />
      </Suspense>
    </LeagueShell>
  );
}

async function MatchupBody(props: Parameters<typeof loadMatchupBody>[0]) {
  return guardPanel({ id: "matchup-body", title: "This matchup" }, () => loadMatchupBody(props));
}

/**
 * The matchup itself, behind the derived sync.
 *
 * `resolveScheduleWeek` is called exactly once here and threaded into both
 * loaders. It wraps Sleeper's state endpoint, and calling it per loader would
 * make one page render two network requests for a number that cannot change
 * between them.
 */
async function loadMatchupBody({
  leagueRowId,
  sleeperLeagueId,
  season,
  playoffWeekStart,
  week,
  sleeperRosterId,
  resynced,
  linkUsername,
  searchedUsername,
  viewerSleeperUserId,
  scheduleHref,
  leagueName,
}: {
  leagueRowId: string;
  sleeperLeagueId: string;
  season: number;
  playoffWeekStart: number;
  week: number;
  sleeperRosterId: number;
  resynced: boolean;
  linkUsername: string | null;
  searchedUsername: string | null;
  viewerSleeperUserId: string | null;
  scheduleHref: string;
  /** Named on the share card, which travels without the page around it. */
  leagueName: string;
}) {
  const admin = createAdminClient();
  // includePositionalWar: false. A matchup page renders no curve.
  // The week is resolved alongside the derived pulse, not after it.
  const [, currentWeek] = await Promise.all([
    pulseLeagueDerived(admin, leagueRowId, {
      resynced,
      includePositionalWar: false,
    }),
    resolveScheduleWeek(season, playoffWeekStart),
  ]);

  const supabase = await createClient();

  const [result, board] = await Promise.all([
    loadMatchupDetail(supabase, admin, {
      leagueRowId,
      season,
      week,
      sleeperRosterId,
      currentWeek,
    }),
    // The rail's two league-wide panels come from the same board the Matchups
    // page renders, which is four queries and no arithmetic. Deriving a season
    // series and a form line from it costs nothing beyond that one read.
    loadScheduleBoard(
      supabase,
      { leagueRowId, season, playoffWeekStart, currentWeek },
      admin,
    ),
  ]);

  if (!result.ok) {
    return (
      <div className="space-y-6">
        {result.reason === "no-data" ? (
          <ScheduleEmpty kind="no-schedule" season={season} />
        ) : (
          // Named, not a generic 404: a reader who followed a shared link needs
          // to be told what is missing and where to go next.
          <Panel
            eyebrow="Matchups"
            title={`No game stored for roster ${sleeperRosterId} in week ${week}`}
          >
            <div className="space-y-2 text-sm leading-relaxed text-ink-muted">
              <p>
                Sleeper has no game for this team in week {week} of {season}. The
                link may be wrong, or the week may not be posted yet.
              </p>
              <p>
                <Link
                  href={scheduleHref}
                  className="font-semibold text-ink underline underline-offset-2 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  Back to the week {week} matchups
                </Link>
              </p>
            </div>
          </Panel>
        )}
      </div>
    );
  }

  const view = result.view;
  const sides = view.away === null ? [view.home] : [view.home, view.away];
  // A side chopped before this week has no lineup to show, only why.
  const aliveSides = sides.filter((side) => side.outWeek == null);
  const ownRosterId = matchViewerRoster(
    board.teams.map((t) => ({
      sleeperRosterId: t.sleeperRosterId,
      ownerSleeperUsername: t.ownerHandle,
      ownerSleeperUserId: t.ownerUserId,
      coOwnerIds: t.coOwnerIds,
      coOwnerUsernames: t.coOwnerUsernames,
    })),
    searchedUsername,
    null,
    viewerSleeperUserId,
  );
  const tableView: MatchupView | null =
    aliveSides.length === sides.length
      ? view
      : aliveSides.length === 0
        ? null
        : { ...view, home: aliveSides[0], away: null, homeWinProb: null };

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-6">
        {/* GETTING BACK OUT, without walking the breadcrumb.
            The crumb trail above says Matchups, and a crumb is a small target
            in a row of small targets that a reader has to go looking for. These
            two are the moves somebody actually wants from a matchup: back to the
            week they came from, or straight to one of these two teams' own
            seasons. Both carry the week and the roster, so neither lands on a
            default the reader has to correct. */}
        <nav aria-label="Back to the matchups" className="flex flex-wrap gap-2">
          <Link
            href={scheduleHref}
            className="inline-flex min-h-11 items-center gap-2 border border-line bg-ground px-3 py-2 text-sm font-semibold text-ink transition-colors hover:border-ink hover:text-ink focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4 text-ink" />
            All week {week} matchups
          </Link>
          <Link
            href={buildLeagueHref(
              sleeperLeagueId,
              `/matchups?view=team&roster=${view.home.sleeperRosterId}`,
              linkUsername,
            )}
            className="inline-flex min-h-11 items-center gap-2 border border-line  px-3 py-2 text-sm font-semibold text-ink-muted transition-colors hover:border-ink hover:text-ink focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <CalendarDays aria-hidden="true" className="h-4 w-4" />
            {view.home.teamName} season
          </Link>
          {view.away !== null && (
            <Link
              href={buildLeagueHref(
                sleeperLeagueId,
                `/matchups?view=team&roster=${view.away.sleeperRosterId}`,
                linkUsername,
              )}
              className="inline-flex min-h-11 items-center gap-2 border border-line  px-3 py-2 text-sm font-semibold text-ink-muted transition-colors hover:border-ink hover:text-ink focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <CalendarDays aria-hidden="true" className="h-4 w-4" />
              {view.away.teamName} season
            </Link>
          )}
        </nav>

        <MatchupHeader
          view={view}
          chopped={board.chopped}
          isPlayoffWeek={week >= playoffWeekStart && !board.chopped}
        />

        <ShareStrip
          view={view}
          leagueName={leagueName}
          sleeperLeagueId={sleeperLeagueId}
          week={week}
          sleeperRosterId={sleeperRosterId}
          linkUsername={linkUsername}
        />

        {sides.map((side) =>
          side.outWeek == null ? null : (
            <ChoppedState
              key={side.sleeperRosterId}
              week={side.outWeek}
              teamName={side.teamName}
              own={side.sleeperRosterId === ownRosterId}
            />
          ),
        )}

        {view.scheduleUnread && (
          <p className="border-t border-line-soft pt-4 text-sm text-ink-muted">{SCHEDULE_UNREAD_NOTICE}</p>
        )}

        {tableView !== null && (
          <Panel
            eyebrow="The lineups"
            title="Slot by slot"
            helper={
              view.resultsVisible
                ? "What each slot scored. Tap any player for the full numbers."
                : "Projected points in this league's scoring. Tap any player for the full numbers."
            }
           
          >
            {/* The display order lives inside MatchupTable, which groups the
                paired rows by position block and sorts on the league's own slot
                order within each block. orderSlotsForDisplay is NOT applied here
                as well: sorting a list that is about to be regrouped changes
                nothing except the chance the two disagree. */}
            <MatchupTable
              view={tableView}
              opponentChopped={aliveSides.length < sides.length}
              playoffs={week >= playoffWeekStart && !board.chopped}
            />
          </Panel>
        )}

        {/* NOT WHILE THE GAMES ARE ON. Every figure in these two panels is
            graded by `gradePoints`, which waits for `isFinal`, so during a live
            week they would offer a manager waiver-shaped advice about a lineup
            that is already being played, using projections for players who have
            finished and for players who have not started. The table above says
            in a sentence why they are absent, which is the same call CLAUDE.md
            makes for the Lineups optimizer panel. */}
        {!(view.resultsVisible && !view.isFinal) &&
          aliveSides.map((side) => (
            <BenchUpgrades
              key={side.sleeperRosterId}
              side={side}
              isFinal={view.isFinal}
              week={view.week}
            />
          ))}
      </div>

      <aside
        aria-label="Matchup history and methodology"
        className="min-w-0 space-y-6 xl:sticky xl:top-4 xl:self-start"
      >
        <SeasonSeriesPanel
          view={view}
          board={board}
          sleeperLeagueId={sleeperLeagueId}
          linkUsername={linkUsername}
        />
        <RecentFormPanel view={view} board={board} />
        <SourcesPanel />
      </aside>
    </div>
  );
}

/**
 * The two ways this matchup leaves the page.
 *
 * THE IMAGE IS THE PRIMARY CONTROL, deliberately, because it is what the moment
 * actually calls for: somebody wants the scoreboard IN the group chat, not a
 * link to it. Most places people paste render a PNG inline and a URL as a blue
 * word. The link is offered beside it for the other intent, which is "go and
 * look at this page".
 *
 * The image button carries the scoreboard as a SENTENCE
 * (`describeShareCard`), so the confirmation a screen reader hears names the
 * score rather than only saying that something was copied. A picture is the one
 * thing a reader cannot check for themselves after the fact.
 *
 * The card is built here rather than in the button because it is one pure
 * function over a view this component already holds: doing it on the client
 * would mean shipping the whole matchup a second time as props.
 */
function ShareStrip({
  view,
  leagueName,
  sleeperLeagueId,
  week,
  sleeperRosterId,
  linkUsername,
}: {
  view: MatchupView;
  leagueName: string;
  sleeperLeagueId: string;
  week: number;
  sleeperRosterId: number;
  linkUsername: string | null;
}) {
  const card = buildShareCard(view, leagueName);
  const imageHref = `/api/og/matchup/${sleeperLeagueId}/${week}/${sleeperRosterId}/share`;
  const pageHref = buildLeagueHref(
    sleeperLeagueId,
    `/matchups/${week}/${sleeperRosterId}`,
    linkUsername,
  );
  const teams = view.away
    ? `${view.home.teamName} against ${view.away.teamName}`
    : view.home.teamName;

  return (
    <SharedShareStrip
      id="matchup-share"
      imageHref={imageHref}
      imageDescription={describeShareCard(card)}
      imageAriaLabel={`Copy image: the week ${week} scoreboard for ${teams}, as a picture on the clipboard`}
      imageLinkAriaLabel={`Copy image link: a web address for the week ${week} scoreboard picture for ${teams}`}
      pageHref={pageHref}
      pageNoun="Matchup link"
      pageAriaLabel={`Copy page link: a web address for this week ${week} matchup page`}
    />
  );
}

/**
 * Both teams, the week, its state, the two totals, and the win probability.
 *
 * The heading is an h2: the masthead above owns this page's h1 (the league
 * name). Every number here appears as text, including both halves of the win
 * probability, so the bar under it is decoration and nothing else.
 */
function MatchupHeader({
  view,
  chopped,
  isPlayoffWeek,
}: {
  view: MatchupView;
  /** A chopped league: no head-to-head, so no win chance and no leading side. */
  chopped: boolean;
  /** An unpaired roster in a playoff week has a bye or is out, not an odd team count. */
  isPlayoffWeek: boolean;
}) {
  const { home, away, isFinal, isCurrent, week } = view;
  // The scoreboard leads with real points from the first kickoff, not from the
  // moment Sleeper settles the week. Everything the header says about the week
  // being OVER still waits for `isFinal`.
  const showsResults = view.resultsVisible;
  const homeTotal = showsResults ? home.scoredTotal : home.projectedTotal;
  const awayTotal = away
    ? showsResults
      ? away.scoredTotal
      : away.projectedTotal
    : null;
  const homeProb = view.homeWinProb;
  // A two-week round is led and won on both weeks added together.
  const deciding = decidingScore(view);
  const note = roundNote(view);

  const awaiting = view.awaitingFinal === true;
  const state = isFinal
    ? "Final"
    : awaiting
      ? "Final pending"
      : showsResults
      ? "In progress"
      : isCurrent
        ? "This week"
        : "Upcoming";

  return (
    <section
      aria-labelledby="matchup-header"
    >
      <p className="ss-kicker">
        Week {week}, {state.toLowerCase()}
        {view.round ? `, leg ${view.round.leg} of 2` : ""}
      </p>
      <h2
        id="matchup-header"
        className="ss-display mt-2 text-[28px] text-ink sm:text-[32px]"
      >
        {away ? `${home.teamName} vs ${away.teamName}` : home.teamName}
      </h2>

      {/* THE TWO SIDES ARE THE SCOREBOARD.
          Each side gets its own ruled block, pairing with the two ends of the
          win-probability bar directly below. The leading side is called out in
          a word, because a fill is not a label. `items-stretch` is the default
          in a grid, so two blocks on one row share a height however long a team
          name runs. */}
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <SideSummary
          side={home}
          total={homeTotal}
          isFinal={isFinal}
          showsResults={showsResults}
          tone="home"
          leading={!chopped && deciding.leader === "home"}
          combined={view.round?.leg === 2 ? deciding.home : null}
        />
        {away ? (
          <SideSummary
            side={away}
            total={awayTotal}
            isFinal={isFinal}
            showsResults={showsResults}
            tone="away"
            leading={!chopped && deciding.leader === "away"}
            combined={view.round?.leg === 2 ? deciding.away : null}
          />
        ) : (
          <div className="border-t border-line-soft pt-4">
            <p className="text-sm font-semibold text-ink">
              {isPlayoffWeek ? "No playoff game" : "No opponent"}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              {unpairedReason(isPlayoffWeek)}
            </p>
          </div>
        )}
      </div>

      {away && homeProb !== null && !isFinal && (
        <div className="mt-4 border-t border-line-soft pt-4">
          <p className="ss-kicker">
            {view.round ? "Win chance this week" : "Win chance"}
          </p>
          <div className="mt-2">
            <WinProbBar
              homeName={home.teamName}
              awayName={away.teamName}
              homeProb={homeProb}
            />
          </div>
        </div>
      )}

      {/* WHY THE BAR IS GONE, in words, both times it goes. A panel that simply
          vanishes reads as a bug; a sentence in its place is the answer. The
          live case is the more important of the two: the win chance is built
          from whole-week projections, so once half the games have been played
          it is describing a game that is already under way and would sit
          directly above scores that contradict it. */}
      {away && isFinal && (
        <p className="mt-3 text-sm text-ink-muted">
          This week is final, so there is no win chance left to report. The
          scores above are what happened.
        </p>
      )}

      {away && view.round && (
        <p className="mt-3 text-sm text-ink-muted">
          {note ?? "This round runs two weeks and is decided on both added together"}.
        </p>
      )}

      {away && awaiting && (
        <p className="mt-3 text-sm text-ink-muted">
          Sleeper has not closed week {week} yet. These are the latest scores we
          have, and the final can still change.
        </p>
      )}

      {away && homeProb !== null && !isFinal && (
        <p className="mt-3 text-sm text-ink-muted">
          Your set lineup against theirs, with points already scored locked in.
        </p>
      )}

      {away && chopped && !isFinal && !awaiting && (
        <p className="mt-3 text-sm text-ink-muted">
          A chopped league has no head-to-head: the lowest score in the league goes out.
        </p>
      )}

      {/* THE THIRD REASON THE BAR IS NOT THERE, and the one that is easiest to
          leave as a hole: an unplayed week where one side has no projected total
          at all, so there is no probability to compute. Without this branch that
          reader gets a missing panel and no sentence, which is the exact outcome
          the other two exist to prevent. */}
      {away && !chopped && !isFinal && !awaiting && homeProb === null && (
        <p className="mt-3 text-sm text-ink-muted">
          There is no win chance to report for this matchup. One of the two
          lineups has no projected total, which happens when a roster is empty or
          when Sleeper publishes no projection for anybody in it.
        </p>
      )}
    </section>
  );
}

/**
 * One team on the scoreboard.
 *
 * The number is the largest thing on the card and it sits under a word saying
 * what it is, so "Projected" and "Scored" are on the screen rather than only in
 * the accessible name. Record and Power Pulse rank ride along at every width,
 * because the card is where a reader decides whether the projection is a
 * surprise.
 */
function SideSummary({
  side,
  total,
  isFinal,
  showsResults,
  tone,
  leading,
  combined,
}: {
  side: MatchupSide;
  total: number | null;
  /** Both weeks added, on the second week of a two-week round, else null. */
  combined: number | null;
  /** The week has settled. Drives the word "Won", and nothing else. */
  isFinal: boolean;
  /** Real points are on the board, so `total` is a score, not a forecast. */
  showsResults: boolean;
  /**
   * Which side this block takes, home on the left and
   * away on the right. It pairs the block with its half of the win-chance bar
   * below on an unplayed week, and with its own column on the share image.
   */
  tone: "home" | "away";
  /** True on the side with the higher total. Drives a word, not just a fill. */
  leading: boolean;
}) {
  const isHome = tone === "home";
  const accent = isHome ? "text-ink" : "text-violet-ink";
  const leadChip = isHome
    ? "border-line bg-wash text-ink"
    : "border-line bg-wash text-violet-ink";

  return (
    <div
      className="relative flex h-full flex-col overflow-hidden border-t border-line-soft pt-4"
    >
      <div className="flex items-start gap-3">
        <SleeperAvatar
          avatarId={side.ownerAvatarId}
          title={side.teamName}
          size={44}
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold leading-tight text-ink">
            {side.teamName}
          </p>
          {ownerLine(side.teamName, side.ownerHandle) && (
            <p className="truncate text-xs text-ink-subtle">
              {ownerLine(side.teamName, side.ownerHandle)}
            </p>
          )}
        </div>
        {leading && (
          <span
            className={`shrink-0 border px-2 py-0.5 text-xs font-bold uppercase tracking-wide ${leadChip}`}
          >
            {isFinal ? "Won" : "Ahead"}
          </span>
        )}
      </div>

      <p className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <span className={CHIP}>
          <span className="sr-only">Record </span>
          {recordLabel(side.record)}
        </span>
        {side.pulseRank !== null && (
          <span className={CHIP}>Pulse #{side.pulseRank}</span>
        )}
      </p>

      <div className="mt-auto pt-3">
        {side.outWeek == null && (
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-subtle">
            {showsResults ? "Scored" : "Projected"}
          </p>
        )}
        {side.outWeek != null ? (
          <p className="mt-0.5 text-sm font-semibold text-ink">Chopped in week {side.outWeek}</p>
        ) : total === null ? (
          <p className="mt-0.5 text-sm text-ink-subtle">
            {showsResults ? "Not available" : "No projection"}
          </p>
        ) : (
          <p
            className={`mt-0.5 font-mono text-4xl font-black leading-none tabular-nums sm:text-5xl ${accent}`}
          >
            {fmtPoints(total)}
            <span className="sr-only"> points</span>
          </p>
        )}
        {combined !== null && (
          <p className="mt-1 text-sm font-semibold text-ink">
            {fmtPoints(combined)} points {showsResults ? "" : "projected "}over both weeks
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * Every week these two meet, and what happened in the ones already played.
 *
 * Read off the board rather than recomputed, so this panel and the Schedule
 * page can never disagree about how many times a pairing appears.
 */
function SeasonSeriesPanel({
  view,
  board,
  sleeperLeagueId,
  linkUsername,
}: {
  view: MatchupView;
  board: ScheduleBoard;
  sleeperLeagueId: string;
  linkUsername: string | null;
}) {
  const away = view.away;
  if (!away) {
    return (
      <Panel
        eyebrow="History"
        title="Season series"
        helper="A series needs two teams."
      >
        <p className="text-sm leading-relaxed text-ink-muted">
          {view.home.teamName} is unpaired in week {view.week}, so there is no
          opponent to have a record against.
        </p>
      </Panel>
    );
  }

  const meetings = board.weeks
    .flatMap((w) => w.matchups)
    .filter(
      (m) =>
        m.away !== null &&
        [m.home.sleeperRosterId, m.away.sleeperRosterId].includes(
          view.home.sleeperRosterId,
        ) &&
        [m.home.sleeperRosterId, m.away.sleeperRosterId].includes(
          away.sleeperRosterId,
        ),
    );

  const played = meetings.filter((m) => m.isFinal);
  const homeWins = played.filter((m) =>
    m.home.sleeperRosterId === view.home.sleeperRosterId
      ? m.home.won
      : m.away?.won,
  ).length;
  const awayWins = played.filter((m) =>
    m.home.sleeperRosterId === away.sleeperRosterId ? m.home.won : m.away?.won,
  ).length;

  return (
    <Panel
      eyebrow="History"
      title="Season series"
      helper={
        meetings.length === 0
          ? "No stored meetings between these two."
          : `These two meet ${meetings.length} ${meetings.length === 1 ? "time" : "times"} this season.`
      }
    >
      {meetings.length === 0 ? (
        <p className="text-sm leading-relaxed text-ink-muted">
          The slate on file does not pair {view.home.teamName} with{" "}
          {away.teamName} in any week, including this one. That is a gap in the
          schedule rather than a claim about the league.
        </p>
      ) : (
        <>
          <p className="text-sm text-ink-muted">
            {played.length === 0
              ? "None of those games have been played yet."
              : `${view.home.teamName} ${homeWins}, ${away.teamName} ${awayWins} in the ${played.length} played so far.`}
          </p>
          <ul role="list" className="mt-3 space-y-2">
            {meetings.map((m) => {
              const selfSide =
                m.home.sleeperRosterId === view.home.sleeperRosterId
                  ? m.home
                  : m.away;
              const otherSide =
                m.home.sleeperRosterId === view.home.sleeperRosterId
                  ? m.away
                  : m.home;
              const href = buildLeagueHref(
                sleeperLeagueId,
                `/matchups/${m.week}/${view.home.sleeperRosterId}`,
                linkUsername,
              );
              return (
                <li
                  key={m.week}
                  className="border-b border-line-soft py-2"
                >
                  <p className="text-xs font-semibold text-ink">
                    <Link
                      href={href}
                      className="hover:text-ink focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                    >
                      Week {m.week}
                      {m.week === view.week ? " (this one)" : ""}
                    </Link>
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                    {selfSide?.outWeek != null || otherSide?.outWeek != null
                      ? "No game, a team was chopped before this week."
                      : m.isFinal
                      ? selfSide?.actual === null ||
                        selfSide?.actual === undefined ||
                        otherSide?.actual === null ||
                        otherSide?.actual === undefined
                        ? "Final, scores not stored."
                        : `Final: ${view.home.teamName} ${fmtPoints(selfSide.actual)}, ${away.teamName} ${fmtPoints(otherSide.actual)}.`
                      : m.awaitingFinal &&
                          typeof selfSide?.actual === "number" &&
                          typeof otherSide?.actual === "number"
                        ? `Final pending: ${view.home.teamName} ${fmtPoints(selfSide.actual)}, ${away.teamName} ${fmtPoints(otherSide.actual)}.`
                        : "Not played yet."}
                  </p>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Panel>
  );
}

/** The last three settled weeks for each side, as results rather than a streak. */
function RecentFormPanel({
  view,
  board,
}: {
  view: MatchupView;
  board: ScheduleBoard;
}) {
  const sides = [view.home, view.away].filter(
    (side): side is MatchupSide => side !== null,
  );
  const anyFinal = board.weeks.some((w) => w.isFinal);

  return (
    <Panel
      eyebrow="Form"
      title="Last three weeks"
      helper="Finished weeks, newest first."
    >
      {!anyFinal ? (
        <p className="text-sm leading-relaxed text-ink-muted">
          No week on this slate has a final score, so neither team has form to
          report yet.
        </p>
      ) : (
        <dl className="space-y-3">
          {sides.map((side) => {
            const results = recentResults(board, side.sleeperRosterId, 3);
            return (
              <div key={side.sleeperRosterId}>
                <dt className="truncate text-xs font-semibold text-ink">
                  {side.teamName}
                </dt>
                <dd className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                  {results.length === 0
                    ? "No settled games on this roster's slate."
                    : results
                        .map(
                          (r) =>
                            `Week ${r.week}: ${r.outcome}${
                              r.points === null || r.opponentPoints === null
                                ? ""
                                : `, ${fmtPoints(r.points)} to ${fmtPoints(r.opponentPoints)}`
                            }`,
                        )
                        .join(". ") + "."}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
    </Panel>
  );
}

/**
 * The most recent settled weeks for one roster.
 *
 * The outcome is a word, never a color and never a letter on its own: "won",
 * "lost", "tied", and "no opponent" for the week an odd league leaves a roster
 * out. A missing score reports as a missing score rather than as a zero.
 */
function recentResults(
  board: ScheduleBoard,
  sleeperRosterId: number,
  limit: number,
): {
  week: number;
  outcome: string;
  points: number | null;
  opponentPoints: number | null;
}[] {
  const out: {
    week: number;
    outcome: string;
    points: number | null;
    opponentPoints: number | null;
  }[] = [];

  for (const week of [...board.weeks].reverse()) {
    if (!week.isFinal) continue;
    for (const matchup of week.matchups) {
      const isHome = matchup.home.sleeperRosterId === sleeperRosterId;
      const isAway = matchup.away?.sleeperRosterId === sleeperRosterId;
      if (!isHome && !isAway) continue;
      const self = isHome ? matchup.home : matchup.away;
      const other = isHome ? matchup.away : matchup.home;
      // A week after this team was chopped is not form.
      if (!self || self.outWeek != null) continue;
      // A two-week round is won on both weeks, so neither week is a result alone.
      if (other && other.outWeek == null && matchup.leg !== null && matchup.leg !== undefined) {
        const outcome =
          matchup.leg === 1
            ? "first week of a two-week round"
            : self.won
              ? "won the two-week round"
              : other.won
                ? "lost the two-week round"
                : self.roundTotal != null && self.roundTotal === other.roundTotal
                  ? "tied the two-week round"
                  : "two-week round result not stored";
        const total = matchup.leg === 2;
        out.push({
          week: week.week,
          outcome,
          points: total ? (self.roundTotal ?? null) : self.actual,
          opponentPoints: total ? (other.roundTotal ?? null) : other.actual,
        });
        break;
      }
      if (!other) {
        out.push({
          week: week.week,
          outcome: "no opponent",
          points: self.actual,
          opponentPoints: null,
        });
        break;
      }
      const outcome =
        other.outWeek != null
          ? "opponent already chopped"
          : self.actual === null || other.actual === null
          ? "result not stored"
          : self.actual > other.actual
            ? "won"
            : self.actual < other.actual
              ? "lost"
              : "tied";
      out.push({
        week: week.week,
        outcome,
        points: self.actual,
        opponentPoints: other.actual,
      });
      break;
    }
    if (out.length >= limit) break;
  }

  return out.slice(0, limit);
}

/** Where every number on this page comes from, named. */
function SourcesPanel() {
  return (
    <Panel
      eyebrow="Provenance"
      title="How this is built"
      helper="Where each number comes from."
    >
      <dl className="space-y-3 text-xs leading-relaxed">
        <div>
          <dt className="font-semibold text-ink">The lineups</dt>
          <dd className="mt-0.5 text-ink-muted">
            Sleeper&apos;s own starters array, read against this league&apos;s
            roster positions in their published order, so slot 4 is the slot the
            manager filled fourth.
          </dd>
        </div>
        <div>
          <dt className="font-semibold text-ink">Projections</dt>
          <dd className="mt-0.5 text-ink-muted">
            Sleeper&apos;s weekly player projections, rescored under this
            league&apos;s literal scoring settings.
          </dd>
        </div>
        <div>
          <dt className="font-semibold text-ink">Opponent strength</dt>
          <dd className="mt-0.5 text-ink-muted">
            Points each NFL defense allowed to each position over the last two
            seasons, weighted toward the recent one.
          </dd>
        </div>
        <div>
          <dt className="font-semibold text-ink">Player reliability</dt>
          <dd className="mt-0.5 text-ink-muted">
            How often each player has met their own projection, and how often
            they were available at all.
          </dd>
        </div>
        <div>
          <dt className="font-semibold text-ink">Trade values</dt>
          <dd className="mt-0.5 text-ink-muted">
            Not used here. A lineup is scored on points, not on what it would
            fetch in a trade.
          </dd>
        </div>
      </dl>
    </Panel>
  );
}

function MatchupSkeleton({ week }: { week: number }) {
  return (
    <div
      role="status"
      aria-live="polite"
    >
      <p className="text-sm text-ink-muted">Loading the week {week} matchup</p>
      <div aria-hidden="true" className="mt-4 space-y-2">
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <div key={i} className="h-9 animate-pulse motion-reduce:animate-none bg-wash" />
        ))}
      </div>
    </div>
  );
}

/** A base-10 integer from a route segment, or null. Never NaN, never a float. */
function intOrNull(value: string | undefined): number | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : null;
}
