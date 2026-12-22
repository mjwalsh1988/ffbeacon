import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, cache } from "react";
import { notFound } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { resolveSleeperViewer } from "@/lib/sleeper-handle/resolve";
import { viewerLinkUsername } from "@/lib/sleeper-handle/types";
import { ownerLine } from "@/lib/team-label";
import { currentProjectionSourceCached } from "@/lib/projections/current-source";
import {
  SLEEPER_SOURCE,
  projectionSourceDisplay,
} from "@/lib/projections/source-constants";
import { LEAGUE_CORE_COLUMNS, pulseLeagueCore, pulseLeagueDerived } from "@/lib/league-pulse";
import { resolveSourceSlug } from "@/lib/preferences";
import { resolveLeagueContext } from "@/lib/league-format-resolution";
import { loadLeagueHeaderActions } from "@/lib/league-header-data";
import { leagueMastheadProps } from "@/lib/league-masthead";
import { LeagueShell } from "@/components/league-shell";
import { Panel } from "@/components/dashboard-panel";
import {
  loadScheduleBoard,
  resolveScheduleWeek,
} from "@/lib/league-schedule/data";
import {
  buildLuckRows,
  buildSosRows,
  easiestStretch,
  headToHeadCounts,
  toughestStretch,
  weekSpotlight,
  type InsightWeek,
} from "@/lib/league-schedule/insights";
import type {
  ScheduleBoard,
  ScheduleMatchup,
  ScheduleTeam,
} from "@/lib/league-schedule/types";
import { ScheduleControls } from "@/components/league-schedule/schedule-controls";
import { WeekBoard } from "@/components/league-schedule/week-board";
import {
  TeamSeason,
  type SeasonRow,
} from "@/components/league-schedule/team-season";
import { scheduleTableIsEmpty, showNoProjectionsNotice } from "@/lib/league-schedule/notices";
import { ScheduleEmpty } from "@/components/league-schedule/schedule-empty";
import {
  fmtPoints,
  listWords,
  ordinal,
  pctWords,
  recordLabel,
  sidesFor,
} from "@/components/league-schedule/format";
import { leagueHref as buildLeagueHref, leaguePath } from "@/lib/league-links";
import { matchViewerRoster } from "@/lib/league-viewer";
import { loadSiteLayout } from "@/lib/site-layout/settings";
import { WhoShouldIStartAction } from "@/components/league-who-should-i-start-action";
import { WeekSummary } from "@/components/cockpit/week-summary";
import { resolvePlayoffWeekStart } from "@/lib/power-pulse/playoff-defaults";
import { refuseLeagueView } from "@/components/league-view-refused";
import { lockedLeaguePage } from "@/lib/league-locked-pages";
import { lockedLeagueMetadata, storedLeagueForMetadata } from "@/lib/league-reader";

export const dynamic = "force-dynamic";

/**
 * The core sync and the league row, once per request.
 *
 * The page body only, behind its refusals. generateMetadata reads the stored
 * row (storedLeagueForMetadata) and never syncs.
 *
 * THE SYNC HAS TO BE INSIDE THE CACHE, not beside it. The page reads the league
 * AFTER the core pulse deliberately: a league nobody has opened before does not
 * exist in our tables until that call writes it. A cached read that ran ahead
 * of the sync would return null, cache the null, and hand the page a 404 for a
 * league that was created two lines later.
 */
const getSyncedLeague = cache(async (sleeperLeagueId: string) => {
  const pulse = await pulseLeagueCore(createAdminClient(), sleeperLeagueId);
  if (!pulse.ok) return null;

  // The row the core already read, rather than a second read of the same one.
  // Every column this page asks for is already in LEAGUE_CORE_COLUMNS. The
  // fallback only runs on the null branch the core's own contract allows.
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
    lockedLeaguePage("matchups"),
    `/api/og/league/${league_id}`,
  );
  if (lockedMetadata) return lockedMetadata;
  const league = await storedLeagueForMetadata(league_id);
  if (!league) return { title: "Matchups", robots: { index: false, follow: true } };

  const title = `${league.name} Matchups`;
  const description = `Every week and every matchup in ${league.name}, with both lineups, projected totals, win probability, and strength of schedule.`;
  const ogPath = `/api/og/league/${league_id}`;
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

export default async function LeagueMatchupsPage({
  params,
  searchParams,
}: {
  params: Promise<{ league_id: string }>;
  searchParams: Promise<{
    view?: string;
    week?: string;
    roster?: string;
    username?: string;
    source?: string;
  }>;
}) {
  const { league_id: sleeperLeagueId } = await params;
  // The league page budget (lib/league-view-gate.ts). First, before any read.
  const refused = await refuseLeagueView(
    sleeperLeagueId,
    lockedLeaguePage("matchups"),
    searchParams,
  );
  if (refused) return refused;
  const sp = await searchParams;
  const view: "week" | "team" = sp.view === "team" ? "team" : "week";
  const requestedWeek = intOrNull(sp.week);
  const requestedRoster = intOrNull(sp.roster);

  // Core pulse only: the league, its rosters and its members. The derived half
  // is what refreshes league_matchups and rescores Power Pulse, and that is the
  // slow part, so it runs inside the Suspense boundaries below and the
  // masthead, the tabs and the intro paint without waiting for it.
  const adminClient = createAdminClient();
  const synced = await getSyncedLeague(sleeperLeagueId);
  if (!synced) notFound();
  const { league, cached: pulseCached } = synced;

  const supabase = await createClient();

  // Who this page is acting for: the ?username= handle when there is one,
  // otherwise the reader's own saved handle (lib/sleeper-handle/resolve.ts).
  // `linkUsername` is what a link built on this page may carry, which is the
  // handle only when the reader arrived on one.
  const viewer = await resolveSleeperViewer(supabase, sp.username);
  const searchedUsername = viewer?.username ?? null;
  const linkUsername = viewerLinkUsername(viewer);

  const { otherLeagues } = await loadLeagueHeaderActions(
    supabase,
    league.id,
    sleeperLeagueId,
    viewer,
    league.season != null ? String(league.season) : null,
  );

  // No handle on either link for a saved reader: /tools/league-pulse resolves
  // the same identity itself, and the deep view matches on the Sleeper user id.
  const homeHref = linkUsername
    ? `/tools/league-pulse?username=${encodeURIComponent(linkUsername)}`
    : "/tools/league-pulse";
  const leagueHref = buildLeagueHref(sleeperLeagueId, "", linkUsername);

  // Format is derived from the league's own Sleeper settings; only the value
  // source respects the reader's pick (CLAUDE.md: League Pulse Format
  // Resolution). This page shows almost no value data, but the masthead renders
  // the coverage chips on every section and the resolver is what fills them.
  const sleeperLeague = league.metadata as unknown as Parameters<
    typeof resolveLeagueContext
  >[1];
  const resolvedSource = await resolveSourceSlug(supabase, sp.source);
  const context = await resolveLeagueContext(
    adminClient,
    sleeperLeague,
    resolvedSource.slug,
  );

  const playoffWeekStart = resolvePlayoffWeekStart(league.metadata);

  const mastheadProps = leagueMastheadProps(league, context, pulseCached);

  // Only the chopped type waits on the board to know which sentence is true.
  const mayBeChopped = Number((sleeperLeague as { settings?: { type?: unknown } } | null)?.settings?.type) === 3;
  const intro = (
    <p className="mt-4 max-w-2xl text-sm leading-relaxed text-ink-muted">
      Sleeper shows you who you play. This shows you what that costs:
      every opponent projected under your league&apos;s own scoring, and
      both starting lineups on any game you open.
    </p>
  );

  return (
    <LeagueShell
      sleeperLeagueId={sleeperLeagueId}
      activeTab="matchups"
      viewer={viewer}
      homeHref={homeHref}
      crumbs={[{ label: league.name, href: leagueHref }, { label: "Matchups" }]}
      copyHref={leaguePath(sleeperLeagueId, "/matchups")}
      copyAriaLabel="Copy link to this league's matchups"
      otherLeagues={otherLeagues}
      masthead={mastheadProps}
    >
      <>
        {/* Feature intro strip. The masthead above owns this page's h1 (the
            league name), so the section heading here is an h2. */}
        <section
          aria-labelledby="schedule-intro"
        >
          <p className="ss-kicker">
            Week by week
          </p>
          <h2
            id="schedule-intro"
            className="ss-display mt-2 text-[28px] text-ink sm:text-[32px]"
          >
            Matchups
          </h2>
          {mayBeChopped ? (
            <Suspense fallback={null}>
              <ChoppedAwareIntro
                leagueRowId={league.id}
                season={Number(league.season)}
                playoffWeekStart={playoffWeekStart}
                resynced={!pulseCached}
                otherwise={intro}
              />
            </Suspense>
          ) : (
            intro
          )}
          {/* Its own boundary because the week chip comes from the same derived
              sync as the board, and the heading above it should not wait. */}
          <Suspense fallback={null}>
            <IntroChips
              leagueRowId={league.id}
              season={Number(league.season)}
              playoffWeekStart={playoffWeekStart}
              resynced={!pulseCached}
            />
          </Suspense>
        </section>

        <Suspense fallback={<ScheduleBodySkeleton />}>
          <ScheduleBody
            leagueRowId={league.id}
            sleeperLeagueId={sleeperLeagueId}
            season={Number(league.season)}
            playoffWeekStart={playoffWeekStart}
            resynced={!pulseCached}
            searchedUsername={searchedUsername}
            viewerSleeperUserId={viewer?.sleeperUserId ?? null}
            linkUsername={linkUsername}
            view={view}
            requestedWeek={requestedWeek}
            requestedRoster={requestedRoster}
          />
        </Suspense>
      </>
    </LeagueShell>
  );
}

/** The intro sentence for a league of the chopped type. */
async function ChoppedAwareIntro({
  leagueRowId,
  season,
  playoffWeekStart,
  resynced,
  otherwise,
}: {
  leagueRowId: string;
  season: number;
  playoffWeekStart: number;
  resynced: boolean;
  otherwise: React.ReactNode;
}) {
  const board = await getScheduleData(leagueRowId, season, playoffWeekStart, resynced);
  if (!board.chopped) return otherwise;
  return (
    <p className="mt-4 max-w-2xl text-sm leading-relaxed text-ink-muted">
      Each week of this chopped league: the teams still in, their scores and
      who was chopped.
    </p>
  );
}

/**
 * The chips under the intro heading.
 *
 * The team count and the playoff week are known before the sync finishes, but
 * the live week is not: it comes from Sleeper's state endpoint, which
 * getScheduleData resolves once and hands to the loader. Splitting the chips so
 * two of them paint early and one arrives later would put a row that visibly
 * grows under the heading, so all three wait together behind a boundary that
 * falls back to nothing.
 */
async function IntroChips({
  leagueRowId,
  season,
  playoffWeekStart,
  resynced,
}: {
  leagueRowId: string;
  season: number;
  playoffWeekStart: number;
  resynced: boolean;
}) {
  const board = await getScheduleData(
    leagueRowId,
    season,
    playoffWeekStart,
    resynced,
  );
  if (board.noScheduleYet) return null;
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <Chip
        label={board.weekFromStored ? `Week ${board.currentWeek}, from stored games` : `Week ${board.currentWeek}`}
        accent
      />
      <Chip label={`${board.teams.length} teams`} />
      {!board.chopped && <Chip label={`Playoffs start week ${board.playoffWeekStart}`} />}
    </div>
  );
}

/**
 * The control bar, the board, and the rail.
 *
 * Every branch below needs the derived pulse, so the branch is chosen in here
 * rather than in the shell above. getScheduleData is React-cached, so this
 * boundary and the chips share one sync, one call to Sleeper's state endpoint,
 * and one board read.
 */
async function ScheduleBody({
  leagueRowId,
  sleeperLeagueId,
  season,
  playoffWeekStart,
  resynced,
  searchedUsername,
  viewerSleeperUserId,
  linkUsername,
  view,
  requestedWeek,
  requestedRoster,
}: {
  leagueRowId: string;
  sleeperLeagueId: string;
  season: number;
  playoffWeekStart: number;
  resynced: boolean;
  searchedUsername: string | null;
  /** The viewer's Sleeper user id, tried before the handle: a saved handle is
   *  a Sleeper username while the teams carry display names. */
  viewerSleeperUserId: string | null;
  /** The handle every link in this section may carry, or null. */
  linkUsername: string | null;
  view: "week" | "team";
  requestedWeek: number | null;
  requestedRoster: number | null;
}) {
  const board = await getScheduleData(
    leagueRowId,
    season,
    playoffWeekStart,
    resynced,
  );

  // Nothing to control, nothing to rank, nothing to link to. The empty state
  // names the reason rather than rendering a page of empty panels.
  if (board.noScheduleYet) {
    return (
      <div className="mt-6">
        <ScheduleEmpty kind="no-schedule" season={season} />
      </div>
    );
  }

  const selectedWeek = clampWeek(board, requestedWeek);
  const selectedTeam = resolveSelectedTeam(
    board,
    requestedRoster,
    searchedUsername,
    viewerSleeperUserId,
  );
  const insightWeeks: InsightWeek[] = board.weeks.map((week) => ({
    week: week.week,
    isFinal: week.isFinal,
    awaitingFinal: week.awaitingFinal,
    isPlayoffWeek: week.isPlayoffWeek,
    matchups: week.matchups,
  }));

  // No bracket in a chopped league, so no week of one is a playoff week.
  const isPlayoff = (week: { isPlayoffWeek: boolean }) => !board.chopped && week.isPlayoffWeek;
  const found = board.weeks.find((w) => w.week === selectedWeek) ?? null;
  const weekView = found && { ...found, isPlayoffWeek: isPlayoff(found) };

  // Only in team mode, and only for the team on screen.
  const projectedWins =
    view === "team" && selectedTeam
      ? await loadProjectedWins(leagueRowId, season, selectedTeam.rosterRowId)
      : null;

  // CK-T410: the week summary, with the Who Should I Start action (CK-T240)
  // inside it, behind the league jobs switch and only when the viewer's own
  // roster is matched (no fallback to the first team).
  const leagueJobs = (await loadSiteLayout()).cockpit.leagueJobs;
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
  const viewerRosterId = leagueJobs ? ownRosterId : null;

  return (
    <div className="mt-6 space-y-6">
      {leagueJobs && viewerRosterId !== null && (
        <WeekSummary
          board={board}
          sleeperRosterId={viewerRosterId}
          sleeperLeagueId={sleeperLeagueId}
          linkUsername={linkUsername}
          action={
            <WhoShouldIStartAction
              sleeperLeagueId={sleeperLeagueId}
              sleeperRosterId={viewerRosterId}
            />
          }
        />
      )}
      <ScheduleControls
        sleeperLeagueId={sleeperLeagueId}
        linkUsername={linkUsername}
        view={view}
        week={selectedWeek}
        rosterId={
          view === "team" ? (selectedTeam?.sleeperRosterId ?? null) : null
        }
        weeks={board.weeks.map((w) => ({
          week: w.week,
          isFinal: w.isFinal,
          awaitingFinal: w.awaitingFinal,
          isCurrent: w.isCurrent,
          isPlayoffWeek: isPlayoff(w),
        }))}
        teams={board.teams}
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          {/* Above the board, never instead of it. A partial slate is shown for
              what it is: everything we have, plus the weeks that are missing
              named out loud, because no conclusion about the shape of a
              schedule survives a week nobody fetched. */}
          {board.missingWeeks.length > 0 && (
            <ScheduleEmpty
              kind="missing-weeks"
              season={season}
              missingWeeks={board.missingWeeks}
            />
          )}

          {/* Where the projections would be. Opponents, records and final
              scores are all still on the board below. */}
          {showNoProjectionsNotice(board) && (
            <ScheduleEmpty kind="no-projections" season={season} />
          )}

          {/* Above the board for the same reason as the incomplete slate: a
              reader has to know what the pairings mean BEFORE reading a page
              of them. In a chopped league they mean nothing. */}
          {board.chopped && <ScheduleEmpty kind="chopped" season={season} />}

          {view === "team" ? (
            selectedTeam === null ? (
              <Panel
                eyebrow="The season"
                title="No teams on this league yet"
                helper="A team view needs rosters, and this league has none stored."
              >
                <p className="text-sm leading-relaxed text-ink-muted">
                  Switch to the week view to see the slate itself. Rosters
                  arrive on the next sync, and the team picker fills in with
                  them.
                </p>
              </Panel>
            ) : (
              <TeamSeason
                team={selectedTeam}
                own={selectedTeam.sleeperRosterId === ownRosterId}
                rows={buildSeasonRows(board, selectedTeam.sleeperRosterId)}
                sleeperLeagueId={sleeperLeagueId}
                linkUsername={linkUsername}
                playoffWeekStart={board.playoffWeekStart}
                sosState={board.sosState}
                chopped={board.chopped}
                // The week summary above already says it for the reader's team.
                choppedShownAbove={selectedTeam.sleeperRosterId === viewerRosterId}
                summary={{
                  remainingSosRank: selectedTeam.sosRank,
                  remainingSosPoints: selectedTeam.sosPoints,
                  projectedWins,
                  hardest: toughestStretch(
                    selectedTeam.sleeperRosterId,
                    insightWeeks,
                  ),
                  easiest: easiestStretch(
                    selectedTeam.sleeperRosterId,
                    insightWeeks,
                  ),
                  h2h: headToHeadCounts(
                    selectedTeam.sleeperRosterId,
                    insightWeeks,
                    board.teams,
                  ),
                }}
              />
            )
          ) : weekView === null ? (
            <Panel
              eyebrow="The week"
              title="That week is not on this slate"
              helper="Pick another week from the control bar above."
            >
              <p className="text-sm leading-relaxed text-ink-muted">
                Sleeper has published{" "}
                {listWords(board.weeks.map((w) => `week ${w.week}`))} for this
                league and nothing else.
              </p>
            </Panel>
          ) : (
            <WeekBoard
              week={weekView}
              sleeperLeagueId={sleeperLeagueId}
              linkUsername={linkUsername}
              chopped={board.chopped}
              past={weekView.week < board.currentWeek}
              choppedThisWeek={board.teams
                .filter((t) => t.eliminatedWeek === weekView.week)
                .map((t) => t.teamName)}
            />
          )}
        </div>

        {/* Rail on the RIGHT, matching every other section of the deep view.
            Second in DOM order, so on a phone it reads after the board it is
            supplementary to. */}
        <aside
          aria-label="Matchup insights and methodology"
          className="min-w-0 space-y-6 xl:sticky xl:top-4 xl:self-start"
        >
          {/* No head-to-head in a chopped league, so no schedule to rank, no
              record to be lucky about and no game to spotlight. */}
          {!board.chopped && <SosPanel board={board} insightWeeks={insightWeeks} />}
          {!board.chopped && <LuckPanel board={board} insightWeeks={insightWeeks} />}
          {!board.chopped && (
            <SpotlightPanel
              board={board}
              insightWeeks={insightWeeks}
              sleeperLeagueId={sleeperLeagueId}
              linkUsername={linkUsername}
            />
          )}
          <SourcesPanel season={board.season} fromWeek={board.currentWeek} />
        </aside>
      </div>
    </div>
  );
}

/**
 * One read of the board for every boundary under the intro.
 *
 * React's cache() dedupes it for a single render, so the chips and the body
 * share one derived sync, one call to Sleeper's state endpoint, and one board
 * read instead of racing to do all three twice. Every argument is a primitive,
 * which is what makes the cache key match across the two call sites.
 */
const getScheduleData = cache(
  async (
    leagueRowId: string,
    season: number,
    playoffWeekStart: number,
    resynced: boolean,
  ): Promise<ScheduleBoard> => {
    // includePositionalWar: false. The schedule renders no curve.
    // The week is resolved alongside the derived pulse, not after it.
    // Null when Sleeper's NFL state could not be read; the board then shows
    // what is stored rather than guessing week 1.
    const [, currentWeek] = await Promise.all([
      pulseLeagueDerived(createAdminClient(), leagueRowId, {
        resynced,
        includePositionalWar: false,
      }),
      resolveScheduleWeek(season, playoffWeekStart),
    ]);
    const supabase = await createClient();
    return loadScheduleBoard(
      supabase,
      { leagueRowId, season, playoffWeekStart, currentWeek },
      createAdminClient(),
    );
  },
);

const SOS_HELPER: Record<ScheduleBoard["sosState"], string> = {
  ready: "Rank 1 is the hardest schedule left, not the easiest.",
  "season-over":
    "The regular season is over, so there are no games left to rank. The schedule each team played is below.",
  "no-schedule": "Sleeper has not published the remaining games for this league yet.",
  "not-scored":
    "Power Pulse has not scored this league yet, so there is nothing to rank for the games left.",
};

/**
 * Strength of schedule, both directions, with the direction stated.
 *
 * "SOS rank 1" means the hardest schedule on half the fantasy internet and the
 * easiest on the other half, so the panel says which one it means before the
 * first row rather than leaving a reader to infer it from the points column.
 */
function SosPanel({
  board,
  insightWeeks,
}: {
  board: ScheduleBoard;
  insightWeeks: InsightWeek[];
}) {
  const rows = buildSosRows(board.teams, insightWeeks);
  // With nothing left to rank, the table is the schedule already played.
  const ready = board.sosState === "ready";
  const ranked = [...rows].sort((a, b) =>
    ready
      ? (a.remainingRank ?? Infinity) - (b.remainingRank ?? Infinity)
      : (a.playedRank ?? Infinity) - (b.playedRank ?? Infinity),
  );

  return (
    <Panel
      eyebrow="Who has it hardest"
      title="Strength of schedule"
      helper={SOS_HELPER[board.sosState]}
    >
      {ranked.length === 0 ? (
        <p className="text-sm leading-relaxed text-ink-muted">
          No rosters stored for this league yet, so there is nothing to rank.
        </p>
      ) : scheduleTableIsEmpty(board.sosState, ranked) ? (
        <p className="text-sm leading-relaxed text-ink-muted">
          No game has a final score yet, so there is no schedule to compare.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">
              {ready
                ? "Every team by strength of schedule. Columns: rank, team, opponent points per remaining week, and the rank of the schedule already played. Rank 1 is the hardest in both columns."
                : "Every team by the schedule already played. Columns: team, and the rank of that schedule. Rank 1 is the hardest."}
            </caption>
            <thead className="text-left text-xs font-semibold uppercase tracking-wide text-ink-subtle">
              <tr>
                {ready && (
                  <th scope="col" className="py-2 pr-2">
                    Rank
                  </th>
                )}
                <th scope="col" className="py-2 pr-2">
                  Team
                </th>
                {ready && (
                  <th scope="col" className="py-2 pr-2 text-right">
                    Left
                  </th>
                )}
                <th scope="col" className="py-2 text-right">
                  Played
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {ranked.map((row) => (
                <tr key={row.sleeperRosterId}>
                  {ready && (
                    <td className="py-2 pr-2 font-mono text-xs tabular-nums text-ink-muted">
                      {row.remainingRank === null ? (
                        // Words, not an abbreviation. The two cells beside this
                        // one say "No games left" and "No games", and "n/a" is
                        // the odd one out for a reader listening to the row:
                        // screen readers voice it as "na", as "n slash a",
                        // or letter by letter, depending on which one is running.
                        <span className="font-sans text-xs font-normal text-ink-subtle">
                          No rank
                        </span>
                      ) : (
                        row.remainingRank
                      )}
                    </td>
                  )}
                  <th
                    scope="row"
                    className="max-w-[10rem] py-2 pr-2 text-left text-xs font-semibold text-ink"
                  >
                    <span className="block truncate">{row.teamName}</span>
                    {ownerLine(row.teamName, row.ownerHandle) && (
                      <span className="block truncate text-xs font-normal text-ink-subtle">
                        {ownerLine(row.teamName, row.ownerHandle)}
                      </span>
                    )}
                  </th>
                  {ready && (
                    <td className="py-2 pr-2 text-right font-mono text-xs tabular-nums text-ink">
                      {row.remainingPoints === null ? (
                        <span className="font-sans text-xs font-normal text-ink-subtle">
                          No games left
                        </span>
                      ) : (
                        // One visible text node, with only the missing words
                        // sr-only inside the same element. A number drawn twice
                        // (aria-hidden for the eye, an sr-only twin for the ear)
                        // goes silent when a reader points at it.
                        <span>
                          {fmtPoints(row.remainingPoints)}
                          <span className="sr-only">
                            {" "}opponent points per remaining week
                          </span>
                        </span>
                      )}
                    </td>
                  )}
                  <td className="py-2 text-right font-mono text-xs tabular-nums text-ink-muted">
                    {row.playedRank === null ? (
                      <span className="font-sans text-xs font-normal text-ink-subtle">
                        No games
                      </span>
                    ) : (
                      <span>
                        {ordinal(row.playedRank)}
                        <span className="sr-only">
                          {" "}hardest schedule played so far
                        </span>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

/**
 * Real record against all-play record.
 *
 * The all-play number is the evidence behind an argument every league has: a
 * 4-2 team with the eighth best point total did not earn that record, and a
 * 2-4 team with the second best total did not earn that one either.
 */
function LuckPanel({
  board,
  insightWeeks,
}: {
  board: ScheduleBoard;
  insightWeeks: InsightWeek[];
}) {
  const rows = buildLuckRows(board.teams, insightWeeks);
  const ranked = [...rows].sort((a, b) => a.luckRank - b.luckRank);

  return (
    <Panel
      eyebrow="Record against results"
      title="Luck index"
      helper="Luck is your real record minus the record you would have from playing every team every week, regular season only."
    >
      {ranked.length === 0 ? (
        <p className="text-sm leading-relaxed text-ink-muted">
          No week has a final score yet, so no record has had the chance to be
          lucky. This fills in once week 1 is final.
        </p>
      ) : (
        <ul role="list" className="space-y-2">
          {ranked.map((row) => {
            const games = row.allPlayWins + row.allPlayLosses;
            const allPlay = games > 0 ? row.allPlayWins / games : null;
            return (
              <li
                key={row.sleeperRosterId}
                className="border-b border-line-soft py-2"
              >
                <p className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-semibold text-ink">
                      {row.teamName}
                    </span>
                    {ownerLine(row.teamName, row.ownerHandle) && (
                      <span className="block truncate text-xs text-ink-subtle">
                        {ownerLine(row.teamName, row.ownerHandle)}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 font-mono text-xs tabular-nums text-ink-muted">
                    {recordLabel(row.record)}
                  </span>
                </p>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  {ordinal(row.pointsRank)} in points scored. All-play{" "}
                  {fmtPoints(row.allPlayWins)}-{fmtPoints(row.allPlayLosses)}
                  {allPlay === null
                    ? ""
                    : `, a ${pctWords(allPlay)} win rate`}.{" "}
                  {luckSentence(row.luck)}
                </p>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-3 text-xs leading-relaxed text-ink-subtle">
        A record running ahead of its all-play record is thinner than it looks
        in the standings.{" "}
        <Link
          href="/guides/fantasy-football-playoffs#luck-heading"
          className="font-medium text-ink underline underline-offset-2 hover:text-ink/80"
        >
          How luck and points for decide a playoff race
        </Link>
        .
      </p>
    </Panel>
  );
}

/** The word, so the sign is never the only thing carrying the meaning. */
function luckSentence(luck: number): string {
  const points = Math.round(Math.abs(luck) * 100);
  if (points < 5) return "Record and results agree.";
  return luck > 0
    ? `Running ${points} points ahead of the results.`
    : `Running ${points} points behind the results.`;
}

/** The closest game and the biggest mismatch in the live week, each a link. */
function SpotlightPanel({
  board,
  insightWeeks,
  sleeperLeagueId,
  linkUsername,
}: {
  board: ScheduleBoard;
  insightWeeks: InsightWeek[];
  sleeperLeagueId: string;
  /** The handle each spotlight link may carry, or null. */
  linkUsername: string | null;
}) {
  const week =
    insightWeeks.find((w) => w.week === board.currentWeek) ??
    insightWeeks[0] ??
    null;
  const spotlight = week ? weekSpotlight(week) : null;

  return (
    <Panel
      eyebrow="Games to watch"
      title="This week"
      helper={
        week === null
          ? "No week on this slate to pick from."
          : `Week ${week.week}, by projected win chance.`
      }
    >
      {spotlight === null ||
      (spotlight.closest === null && spotlight.mismatch === null) ? (
        <p className="text-sm leading-relaxed text-ink-muted">
          Picking a closest game needs a win probability on it, and those come
          from Power Pulse. Once it scores this league, the tightest game and
          the widest gap appear here.
        </p>
      ) : (
        <ul role="list" className="space-y-2">
          {spotlight.closest && (
            <SpotlightItem
              label="Closest game"
              matchup={spotlight.closest}
              sleeperLeagueId={sleeperLeagueId}
              linkUsername={linkUsername}
            />
          )}
          {spotlight.mismatch && spotlight.mismatch !== spotlight.closest && (
            <SpotlightItem
              label="Biggest mismatch"
              matchup={spotlight.mismatch}
              sleeperLeagueId={sleeperLeagueId}
              linkUsername={linkUsername}
            />
          )}
        </ul>
      )}
    </Panel>
  );
}

/** A team named the way the rest of the site names one. */
function teamWithHandle(team: { teamName: string; ownerHandle: string | null }): string {
  const owner = ownerLine(team.teamName, team.ownerHandle);
  return owner ? `${team.teamName} (${owner})` : team.teamName;
}

function SpotlightItem({
  label,
  matchup,
  sleeperLeagueId,
  linkUsername,
}: {
  label: string;
  matchup: ScheduleMatchup;
  sleeperLeagueId: string;
  linkUsername: string | null;
}) {
  const href = buildLeagueHref(
    sleeperLeagueId,
    `/matchups/${matchup.week}/${matchup.home.sleeperRosterId}`,
    linkUsername,
  );
  const away = matchup.away;
  const prob = matchup.homeWinProb;
  return (
    <li className="border-b border-line-soft py-2">
      <p className="ss-kicker">
        {label}
      </p>
      <p className="mt-1 text-xs font-semibold text-ink">
        <Link
          href={href}
          className="hover:text-ink focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          {teamWithHandle(matchup.home)}
          {away ? ` vs ${teamWithHandle(away)}` : ""}
          <span className="sr-only">
            , week {matchup.week}, open the matchup
          </span>
        </Link>
      </p>
      {away && prob !== null && (
        <p className="mt-1 text-xs leading-relaxed text-ink-muted">
          {matchup.home.teamName} {pctWords(prob)}, {away.teamName}{" "}
          {pctWords(1 - prob)}.
        </p>
      )}
    </li>
  );
}

/**
 * Where every number on this page comes from, named.
 *
 * The last entry is the one worth reading: trade values do not appear anywhere
 * on this page, so the source toggle in the masthead changes nothing here. A
 * reader who flips it and sees identical numbers should find that written down
 * rather than assume the page is stuck.
 */
async function SourcesPanel({ season, fromWeek }: { season: number; fromWeek: number }) {
  // The engine is resolved, never typed: CLAUDE.md's projection-source rule.
  // The window is the board's rest of season, because that is what the
  // projections on this page cover. No coverage probe runs while our own
  // engine is switched off. A failure names the baseline rather than taking
  // the schedule down with the provenance card.
  const engine = projectionSourceDisplay(
    await currentProjectionSourceCached({ season, fromWeek }).catch(() => SLEEPER_SOURCE),
  );
  return (
    <Panel
      eyebrow="Provenance"
      title="How this is built"
      helper="Where each number comes from."
    >
      <dl className="space-y-3 text-xs leading-relaxed">
        <div>
          <dt className="font-semibold text-ink">The slate</dt>
          <dd className="mt-0.5 text-ink-muted">
            Sleeper&apos;s own schedule for this league, all eighteen weeks,
            stored as it arrives. Final scores are Sleeper&apos;s too.
          </dd>
        </div>
        <div>
          <dt className="font-semibold text-ink">Projections</dt>
          <dd className="mt-0.5 text-ink-muted">
            {engine}&apos;s weekly player projections, rescored under this
            league&apos;s literal scoring settings rather than generic PPR.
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
            How often each player has met their own projection, with this season
            weighted heaviest and small samples pulled toward neutral.
          </dd>
        </div>
        <div>
          <dt className="font-semibold text-ink">Trade values</dt>
          <dd className="mt-0.5 text-ink-muted">
            Not used here. Nothing on this page changes when you switch value
            source, because a schedule is not a valuation.
          </dd>
        </div>
      </dl>
    </Panel>
  );
}

/**
 * Stand-in while the derived sync finishes. Announced politely, so a screen
 * reader hears that work is in progress rather than sitting on silence.
 */
function ScheduleBodySkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mt-6"
    >
      <p className="text-sm text-ink-muted">Loading the matchups</p>
      <div aria-hidden="true" className="mt-4 space-y-2">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-14 animate-pulse bg-wash motion-reduce:animate-none" />
        ))}
      </div>
    </div>
  );
}

function Chip({ label, accent = false }: { label: string; accent?: boolean }) {
  return (
    <span
      className={`inline-flex items-center border px-2.5 py-1 text-xs font-medium ${
        accent
          ? "border-line text-ink"
          : "border-line text-ink-muted"
      }`}
    >
      {label}
    </span>
  );
}

/** A base-10 integer from a search param, or null. Never NaN, never a float. */
function intOrNull(value: string | undefined): number | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : null;
}

/**
 * Land a `?week=` on a week that exists.
 *
 * A shared link can name week 20, a week the league skipped, or nothing at all,
 * and every one of those has to resolve to a board somebody can read. The
 * fallback order is the requested week, then the live week, then the nearest
 * stored week to whichever of the two was asked for, so an out-of-range request
 * lands next to what it meant instead of on an empty page.
 */
function clampWeek(board: ScheduleBoard, requested: number | null): number {
  const available = board.weeks.map((w) => w.week);
  if (available.length === 0) return board.currentWeek;
  const target = requested ?? board.currentWeek;
  if (available.includes(target)) return target;
  return available.reduce((best, week) =>
    Math.abs(week - target) < Math.abs(best - target) ? week : best,
  );
}

/**
 * Which team the team view opens on.
 *
 * The reader's own team first, matched on the Sleeper handle they searched
 * with, because that is the team they came to look at. A `?roster=` that names
 * a team this league does not have falls through to the same chain rather than
 * rendering an empty season.
 */
function resolveSelectedTeam(
  board: ScheduleBoard,
  requested: number | null,
  searchedUsername: string | null,
  viewerSleeperUserId: string | null,
): ScheduleTeam | null {
  // The precedence (explicit roster, then Sleeper user id, then co-owner id,
  // then display name) is `matchViewerRoster`, and it lives in exactly one
  // place. A second copy here agreed with it by coincidence, which is the
  // arrangement that let the display-name-only match survive as long as it did.
  const matched = matchViewerRoster(
    board.teams.map((t) => ({
      sleeperRosterId: t.sleeperRosterId,
      ownerSleeperUsername: t.ownerHandle,
      ownerSleeperUserId: t.ownerUserId,
      coOwnerIds: t.coOwnerIds,
      coOwnerUsernames: t.coOwnerUsernames,
    })),
    searchedUsername,
    requested,
    viewerSleeperUserId,
  );

  // The tail is this page's own: a schedule board always shows SOME team, so
  // an unmatched reader lands on the first rather than on an empty page.
  return (
    board.teams.find((t) => t.sleeperRosterId === matched) ??
    board.teams[0] ??
    null
  );
}

/**
 * Projected wins for one roster.
 *
 * The board does not carry it: it is a Power Pulse figure rather than a
 * schedule one, and loading it for twelve teams to show one would be a read
 * nobody looks at. TeamSeason renders "Power Pulse has not scored this league
 * yet" when it is null, which is a false statement on a league Power Pulse HAS
 * scored, so the one number for the one team on screen is worth one narrow
 * query rather than a null and a wrong sentence.
 */
async function loadProjectedWins(
  leagueRowId: string,
  season: number,
  rosterRowId: string,
): Promise<number | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("league_power_pulse_cache")
    .select("projected_wins")
    .eq("league_id", leagueRowId)
    .eq("season", season)
    .eq("roster_id", rosterRowId)
    .maybeSingle();
  // Number(null) is 0, which would print a team as winning nothing.
  const raw = data?.projected_wins;
  if (raw === null || raw === undefined) return null;
  const wins = Number(raw);
  return Number.isFinite(wins) ? wins : null;
}

/** One row per stored week for the team view, paired to that team's game. */
function buildSeasonRows(
  board: ScheduleBoard,
  sleeperRosterId: number,
): SeasonRow[] {
  return board.weeks.map((week) => ({
    week: week.week,
    isFinal: week.isFinal,
    awaitingFinal: week.awaitingFinal,
    isCurrent: week.isCurrent,
    isPlayoffWeek: !board.chopped && week.isPlayoffWeek,
    matchup:
      week.matchups.find((m) => sidesFor(m, sleeperRosterId).self !== null) ??
      null,
    chopped: board.chopped,
  }));
}
