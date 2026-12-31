/**
 * Statistics section (server). The weekly projections, career totals by season,
 * and the weekly game log take the main column across the full width the rail
 * leaves; the condensed positional finishes (season cards, one per year, each
 * stacking the three scoring finishes) sit in a right rail that drops below the
 * tables under xl.
 *
 * The finishes used to lead the layout from the left. They are context for the
 * tables rather than the point of the section, so they now follow them in DOM
 * order too, which is also what a phone should read first. Same arrangement as
 * the League Pulse overview.
 *
 * Points are read on the server from the metadata jsonb and passed down as plain
 * GameRows so the client table needs no server imports.
 */

import { PageBody } from "@/components/app-shell/page-body";
import { Panel } from "@/components/dashboard-panel";
import { SeasonFinishesRail } from "@/components/player-profile/positional-finishes";
import { WeeklyStats } from "@/components/player-profile/weekly-stats";
import { loadSeasonScheduleCached, type SeasonSchedule } from "@/lib/season-schedule";
import { buildPendingWeeks, finishedGameWeeks, toGameRow } from "@/lib/player-profile/game-log";
import { currentNflSeason } from "@/lib/nfl-season";
import { teamNotes } from "@/lib/player-profile/team-weeks";
import { WeeklyProjections } from "@/components/player-profile/weekly-projections";
import { projectionSourceDisplay, SLEEPER_SOURCE } from "@/lib/projections/source-constants";
import {
  aggregateSeasons,
  statColumns,
  StatScroll,
  beatRateOverSeason,
  weekHasElapsed,
  computeStatAccuracy,
  lineFromGame,
  lineFromProjection,
  type WeeklyGameRow,
  type PendingWeekRow,
  type AccuracyPoint,
  type BeatRate,
  type BeatRateWeek,
  type StatAccuracy,
  type StatAccuracyWeek,
} from "@/components/player-profile/stat-shaping";
import { getNflState, type SleeperNflState } from "@/lib/sleeper";
import {
  effectiveProjectedPoints,
  summarizeProjections,
  upcomingProjectionRows,
  pointsFromProjectedSet,
  type PlayerRow,
  type ScoringKey,
} from "@/lib/player-profile";
import {
  loadPositionalFinishesCached,
  loadWeeklyStatsCached,
  loadWeeklyProjectionsCached,
  loadProjectionsMapCached,
  resolveProfileProjectionSourceCached,
} from "@/lib/player-profile-cache";
import { settleRead } from "@/lib/player-profile/settle-read";
import { LoadFailed } from "@/components/player-profile/load-failed";
import { resolveSeasonClock } from "@/lib/start-sit/clock";
import { REGULAR_SEASON_WEEKS } from "@/lib/nfl-week";
import { createAdminClient } from "@/lib/supabase/admin";

export async function StatsTab({
  player,
  scoringKey,
  scoringLabel,
  tePremiumBonus = 0,
}: {
  player: PlayerRow;
  scoringKey: ScoringKey;
  scoringLabel: string;
  tePremiumBonus?: number;
}) {
  // WHICH ENGINE FIRST, because it is part of the cache key for both
  // projection reads below (lib/player-profile-cache.ts). Resolving it inside
  // them would key each entry on a value the key could not see, and the switch
  // would take a day to show up.
  const projectionSource = await resolveProfileProjectionSourceCached();
  const projectionSourceLabel = projectionSourceDisplay(projectionSource);

  const [finishesRead, weeklyRead, projectionsRead, projMapRead, nflState, seasonClock] = await Promise.all([
    settleRead("positional finishes", loadPositionalFinishesCached(player.id)),
    settleRead("weekly stats", loadWeeklyStatsCached(player.id)),
    settleRead("weekly projections", loadWeeklyProjectionsCached(player.id, projectionSource)),
    // Deliberately NOT given the resolved source: it grades published history
    // across every season and only Sleeper has one. See lib/player-profile.ts.
    settleRead("past projections", loadProjectionsMapCached(player.id)),
    getNflState(),
    // Read outside the day-long projection cache, so the week cutoff moves with
    // the week.
    resolveSeasonClock(createAdminClient()),
  ]);

  const finishes = finishesRead.ok ? finishesRead.value : null;
  const weeklyRaw = weeklyRead.ok ? weeklyRead.value : [];
  const projections = projectionsRead.ok
    ? projectionsRead.value
    : { season: null, rows: [], seasonStarted: false };
  const projMap: Parameters<typeof toGameRow>[1] = projMapRead.ok ? projMapRead.value : new Map();

  // The current season's slate: kickoff times, so a week being played TODAY is
  // marked rather than rendered as an empty future week, and the weeks the
  // feed covers, which is what makes a bye distinguishable from a gap.
  const schedule: SeasonSchedule =
    projections.season != null
      ? await loadSeasonScheduleCached(projections.season)
      : { kickoffs: {}, weeksCovered: [] };
  // A week with a stat row keeps that row's opponent. The schedule only fills
  // in the weeks without one.
  const playedOpponents = new Map(
    weeklyRaw.filter((r) => r.season === projections.season).map((r) => [r.week, r.opponent]),
  );
  const current =
    projections.season != null && projections.season >= Number(currentNflSeason());
  // Every week of the projection season with no stat row. The log, the cards
  // and the accuracy table all read the team and opponent from it.
  const pending =
    projections.season == null
      ? []
      : buildPendingWeeks({
          statRows: weeklyRaw.filter((r) => r.season === projections.season),
          projectionWeeks: projections.rows,
          schedule,
          currentTeam: current ? player.team : null,
          freeAgent: current && !player.team,
        });
  const pendingByWeek = new Map(pending.map((p) => [p.week, p]));
  const opponentFor = (r: { week: number; opponent: string | null }) => {
    const week = pendingByWeek.get(r.week);
    return playedOpponents.get(r.week) ?? (week ? week.opponent : r.opponent);
  };
  // Leaves out a row left over from an old team, in a week that is a bye.
  const ahead = {
    ...projections,
    rows: projections.rows.filter((r) => !pendingByWeek.get(r.week)?.isBye),
  };
  // Upcoming weeks become clickable cards; points carry any TE premium already.
  // In the live week, a game that is over is no longer ahead of him either.
  const clock =
    projections.season === seasonClock.season
      ? {
          ...seasonClock,
          finishedWeeks: finishedGameWeeks(projections.rows, schedule, Date.now()),
        }
      : seasonClock;
  const upcomingProjections = upcomingProjectionRows(ahead, clock);
  // Not gated on upcoming weeks: the card also holds the season's accuracy chart
  // and beat rate, which outlast the last week. An earlier season's is not kept.
  const hasProjections =
    projections.rows.length > 0 &&
    (seasonClock.season === null ||
      projections.season === null ||
      projections.season >= seasonClock.season);
  const projectionCards = upcomingProjections.map((r) => ({
    week: r.week,
    opponent: opponentFor(r),
    team: r.team,
    noTeam: pendingByWeek.get(r.week)?.noTeam === true,
    points: effectiveProjectedPoints(r, scoringKey, tePremiumBonus),
    stats: r.stats,
  }));
  const projectionSummary = summarizeProjections(
    ahead,
    scoringKey,
    tePremiumBonus,
    clock,
  );

  // Enrich each played week with actual + projected points in the active scoring
  // (TE premium applied to both). pts_ppr stays the career baseline; pts_active
  // and proj_active drive the weekly game log and the accuracy charts.
  const gameRows: WeeklyGameRow[] = weeklyRaw.map((r) =>
    toGameRow(r, projMap, scoringKey, tePremiumBonus),
  );
  const seasonAggs = aggregateSeasons(gameRows);
  const cols = statColumns(player.position);

  // Weekly rows grouped by season for the client picker.
  const rowsBySeason: Record<number, WeeklyGameRow[]> = {};
  for (const r of gameRows) {
    (rowsBySeason[r.season] ??= []).push(r);
  }
  const weeklySeasons = Object.keys(rowsBySeason)
    .map(Number)
    .sort((a, b) => b - a);

  /**
   * The rest of the projection season, so the game log is the whole season.
   * Only that season gets these: inventing placeholder weeks for 2021 would
   * show empty weeks for a player who was not in the league.
   */
  const pendingBySeason: Record<number, PendingWeekRow[]> = {};
  if (projections.season != null && pending.length > 0) {
    pendingBySeason[projections.season] = pending;
  }

  // A season the player has no stat line in at all, but which we hold a slate
  // for, still deserves its tab: that is a rookie before week one, or anybody
  // in the preseason, and an empty picker is a worse answer than an empty
  // table with the schedule in it.
  const allSeasons = Array.from(
    new Set([...weeklySeasons, ...Object.keys(pendingBySeason).map(Number)]),
  ).sort((a, b) => b - a);

  // Where his team changed, per season, for the line over the game log.
  const teamNotesBySeason: Record<number, string[]> = {};
  for (const s of allSeasons) {
    teamNotesBySeason[s] = teamNotes(
      rowsBySeason[s] ?? [],
      s >= Number(currentNflSeason()) ? player.team : null,
    );
  }

  // Accuracy series for the projections section: ALWAYS the current projection
  // season (2026). The projection line spans every week; the actual line fills in
  // per week as games are played (null until then), so pre-kickoff it shows the
  // projection alone.
  const actualByKey = new Map<string, number>();
  for (const r of gameRows) {
    if ((r.gp ?? 0) > 0) actualByKey.set(`${r.season}-${r.week}`, r.pts_active);
  }
  const currentSeason = projections.season;
  const currentSeasonAccuracy: AccuracyPoint[] =
    currentSeason == null
      ? []
      : projections.rows
          .slice()
          .sort((a, b) => a.week - b.week)
          .map((row) => ({
            week: row.week,
            opponent: opponentFor(row),
            projected: effectiveProjectedPoints(row, scoringKey, tePremiumBonus),
            actual: actualByKey.get(`${currentSeason}-${row.week}`) ?? null,
            prior: actualByKey.get(`${currentSeason - 1}-${row.week}`) ?? null,
          }));

  // Season-wide beat rate: the denominator is every week the player's team has
  // already played (one gameRow per team game, byes excluded because they have no
  // row), not just the weeks the player suited up for. Each week pairs its
  // projection (null once Sleeper stops projecting an injured player) with the
  // actual (null when the player did not play), so a missed week counts as a miss
  // and the rate reflects the full season. Future weeks have no gameRow yet, so
  // an in-progress season is never diluted by games that have not happened.
  // Keyed by season for the game-log picker; the current projection season
  // doubles as the projections card's rate.
  const live = liveWindow(nflState, currentSeason ?? weeklySeasons[0] ?? 0);
  const beatWeeksBySeason = new Map<number, BeatRateWeek[]>();
  for (const r of gameRows) {
    const played = (r.gp ?? 0) > 0;
    const projected = pointsFromProjectedSet(
      projMap.get(`${r.season}-${r.week}`),
      scoringKey,
      tePremiumBonus,
    );
    const actual = played ? r.pts_active : null;
    const elapsed = weekHasElapsed(r.season, r.week, live) || played;
    let weeks = beatWeeksBySeason.get(r.season);
    if (!weeks) {
      weeks = [];
      beatWeeksBySeason.set(r.season, weeks);
    }
    weeks.push({ projected, actual, elapsed });
  }
  const beatRateBySeason: Record<number, BeatRate> = {};
  for (const [s, weeks] of beatWeeksBySeason) {
    const rate = beatRateOverSeason(weeks);
    if (rate) beatRateBySeason[s] = rate;
  }
  // THE CARD'S BEAT RATE GRADES THE CARD'S ENGINE. The per-season rates above
  // feed the game log and are read from the Sleeper-pinned history map (see
  // loadProjectionsMap: only Sleeper has a published history). The projections
  // card is headed with the RESOLVED engine, so its beat rate and per-stat
  // accuracy are computed from that engine's own rows for this season
  // (`projections.rows`, the same read the card's numbers come from). While the
  // resolved engine is Sleeper the two reads hold the same rows and the figures
  // are unchanged; once it is not, the card never shows Sleeper's record under
  // another engine's name.
  const cardRowByWeek = new Map(projections.rows.map((row) => [row.week, row]));
  const cardBeatWeeks: BeatRateWeek[] = [];
  const cardStatWeeks: StatAccuracyWeek[] = [];
  if (currentSeason != null) {
    for (const r of rowsBySeason[currentSeason] ?? []) {
      const projRow = cardRowByWeek.get(r.week);
      const played = (r.gp ?? 0) > 0;
      cardBeatWeeks.push({
        projected: projRow ? effectiveProjectedPoints(projRow, scoringKey, tePremiumBonus) : null,
        actual: played ? r.pts_active : null,
        elapsed: weekHasElapsed(r.season, r.week, live) || played,
      });
      if (played && projRow) {
        cardStatWeeks.push({ actual: lineFromGame(r), projected: lineFromProjection(projRow.stats) });
      }
    }
  }
  const projectionBeatRate = beatRateOverSeason(cardBeatWeeks) ?? null;
  // How many played weeks this engine actually projected. Zero on a season that
  // has started means there is nothing of THIS engine's to grade yet, and the
  // card says so rather than showing an empty rate as if it were measured.
  const cardGradedWeeks = cardStatWeeks.length;

  // Per-stat accuracy per season: for each season, roll the weeks the player
  // actually played (with their projected component line) into how often each
  // individual stat met/beat projection and the average differential. Only played
  // weeks feed this (an unplayed week has no actual to compare); the helper drops
  // stats the position never earns and weeks that carried no real projection for a
  // stat, so the breakdown reflects genuine expectations. Precomputed here so the
  // client tables receive plain, serializable rows.
  const statAccuracyBySeason: Record<number, StatAccuracy[]> = {};
  for (const [s, rows] of Object.entries(rowsBySeason)) {
    const weeks: StatAccuracyWeek[] = rows
      .filter((r) => (r.gp ?? 0) > 0)
      .map((r) => ({ actual: lineFromGame(r), projected: r.proj_line }));
    const acc = computeStatAccuracy(weeks, player.position);
    if (acc.length > 0) statAccuracyBySeason[Number(s)] = acc;
  }
  const currentSeasonStatAccuracy =
    currentSeason != null ? computeStatAccuracy(cardStatWeeks, player.position) : [];
  // The game log below grades Sleeper's published history whatever engine the
  // card above is on. Said in words only when the two differ.
  const gameLogEngineNote =
    projectionSource !== SLEEPER_SOURCE
      ? ` Projections in the game log are ${projectionSourceDisplay(SLEEPER_SOURCE)}'s published numbers, the only engine with a full history.`
      : "";

  return (
    <PageBody>
      {/* grid-cols-1 caps the mobile track at the viewport; min-w-0 on each column
          lets it shrink below its content so inner tables/charts stay contained
          (scroll within) instead of forcing the whole page horizontally wide. */}
      <div className="grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_340px]">
        {/* Main column: projections, career, weekly game log */}
        <div className="ss-stack min-w-0">
          {/* Weekly projections: a distinct ruled outlook, not a stat table. */}
          {/* The card grades this season's games, so it needs the stats too.
              With no projections to show there is no card to speak for. */}
          {(!projectionsRead.ok || (!weeklyRead.ok && hasProjections)) && (
            <Panel eyebrow="Outlook" title="Weekly projections">
              <LoadFailed
                what={
                  projectionsRead.ok
                    ? "The stats behind the weekly projections card"
                    : "Weekly projections"
                }
              />
            </Panel>
          )}
          {weeklyRead.ok && hasProjections && (
            <WeeklyProjections
              cards={projectionCards}
              position={player.position}
              scoringLabel={scoringLabel}
              sourceLabel={projectionSourceLabel}
              season={projections.season}
              totalPoints={projectionSummary.totalPoints}
              perGame={projectionSummary.perGame}
              upcomingWeeks={projectionSummary.upcomingWeeks}
              seasonStarted={projectionSummary.seasonStarted}
              tePremiumBonus={tePremiumBonus}
              seasonOver={
                seasonClock.season === projections.season &&
                seasonClock.currentWeek > REGULAR_SEASON_WEEKS
              }
              accuracyPoints={currentSeasonAccuracy}
              beatRate={projectionBeatRate}
              statAccuracy={currentSeasonStatAccuracy}
              // Undefined until he has played: there is nothing to grade yet.
              gradedWeeks={projections.seasonStarted ? cardGradedWeeks : undefined}
            />
          )}

          {/* Career by season */}
          <Panel
            eyebrow="Production"
            title="Career by season"
            helper="Regular-season totals. PPR points shown for a consistent baseline."
            bodyClassName="p-0"
          >
            {!weeklyRead.ok ? (
              <div className="px-4 py-6">
                <LoadFailed what="Career totals" />
              </div>
            ) : seasonAggs.length > 0 ? (
              <StatScroll caption={`Career regular-season totals by year`}>
                <table className="ss-table min-w-[640px] text-sm">
                  <thead className="text-left text-ink-subtle">
                    <tr>
                      <th scope="col" className="px-4 py-3.5 font-semibold">
                        Season
                      </th>
                      <th scope="col" aria-label="Games played" className="px-4 py-3.5 text-right font-semibold">
                        G
                      </th>
                      {cols.map((c) => (
                        <th
                          key={c.label}
                          scope="col"
                          aria-label={c.name}
                          className="px-4 py-3.5 text-right font-semibold"
                        >
                          {c.label}
                        </th>
                      ))}
                      <th scope="col" className="px-4 py-3.5 text-right font-semibold">
                        PPR
                      </th>
                      <th scope="col" aria-label="PPR points per game" className="px-4 py-3.5 text-right font-semibold">
                        PPR/G
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {seasonAggs.map((s) => {
                      const ppg = s.games > 0 ? s.line.pts_ppr / s.games : null;
                      return (
                        <tr key={s.season} className="hover:bg-wash">
                          <th
                            scope="row"
                            className="whitespace-nowrap px-4 py-3.5 text-left font-mono font-medium text-ink"
                          >
                            {s.season}
                          </th>
                          <td className="px-4 py-3.5 text-right font-mono tabular-nums text-ink-muted">
                            {s.games}
                          </td>
                          {cols.map((c) => (
                            <td
                              key={c.label}
                              className="px-4 py-3.5 text-right font-mono tabular-nums text-ink-muted"
                            >
                              {c.get(s.line)}
                            </td>
                          ))}
                          <td className="px-4 py-3.5 text-right font-mono tabular-nums text-ink">
                            {s.line.pts_ppr.toFixed(1)}
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums text-ink">
                            {ppg !== null ? ppg.toFixed(1) : "-"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </StatScroll>
            ) : (
              <p className="py-6 text-sm text-ink-muted">
                No statistical history on file for this player.
              </p>
            )}
          </Panel>

          {/* Weekly game log with season picker + projection accuracy chart */}
          <Panel
            eyebrow="Game log"
            title="Weekly stats"
            helper={`Week by week, earliest to latest. Choose a season to view actuals against projection.${gameLogEngineNote}`}
          >
            {!weeklyRead.ok || !projMapRead.ok ? (
              <LoadFailed what="Weekly stats" />
            ) : allSeasons.length > 0 ? (
              <WeeklyStats
                position={player.position}
                rowsBySeason={rowsBySeason}
                pendingBySeason={pendingBySeason}
                teamNotesBySeason={teamNotesBySeason}
                scheduleFailedSeason={schedule.failed ? projections.season : null}
                // Stamped on the server so "is this game today" is decided
                // once, in Eastern, rather than read off each reader's clock
                // and disagreeing with the HTML on hydration.
                nowIso={new Date().toISOString()}
                seasons={allSeasons}
                scoringLabel={scoringLabel}
                beatRateBySeason={beatRateBySeason}
                statAccuracyBySeason={statAccuracyBySeason}
              />
            ) : (
              <p className="text-sm text-ink-muted">No weekly stat lines on file yet.</p>
            )}
          </Panel>
        </div>

        {/* Right rail: condensed positional finishes */}
        <aside
          aria-label="Positional finishes by season"
          // Sticky from xl, scrolling inside itself: a long career puts one
          // card per season in here and that outgrows a viewport. See the
          // matching rail on the overview section.
          tabIndex={0}
          className="min-w-0 xl:sticky xl:top-4 xl:max-h-[calc(100dvh-2rem)] xl:self-start xl:overflow-y-auto xl:pr-1 ss-scroll"
        >
          <Panel
            eyebrow="Production"
            title="Positional finishes"
            helper={
              finishes?.some((f) => f.toDate)
                ? "Rank within position, per scoring format. The current season is his rank so far."
                : "Season-end rank within position, per scoring format."
            }
          >
            <SeasonFinishesRail position={player.position} finishes={finishes} />
          </Panel>
        </aside>
      </div>
    </PageBody>
  );
}

/**
 * Translate the live Sleeper NFL state into the (season, lastCompletedWeek)
 * window the beat-rate elapsed check needs. During the regular season only weeks
 * before the current one are complete; once the season reaches the post/off
 * phase every regular week (through 18) is done; the preseason has none. When
 * Sleeper is unreachable we return a window with lastCompletedWeek -1 for the
 * fallback season, so completed prior seasons still count fully and the current
 * season leans on per-week played evidence rather than penalizing missed weeks
 * we cannot confirm have elapsed.
 */
function liveWindow(
  state: SleeperNflState | null,
  fallbackSeason: number,
): { season: number; lastCompletedWeek: number } {
  if (!state) return { season: fallbackSeason, lastCompletedWeek: -1 };
  const season = Number(state.season);
  const type = state.season_type;
  const lastCompletedWeek =
    type === "post" || type === "off"
      ? 18
      : type === "pre"
        ? 0
        : Math.max(0, Number(state.week) - 1);
  return {
    season: Number.isFinite(season) ? season : fallbackSeason,
    lastCompletedWeek,
  };
}
