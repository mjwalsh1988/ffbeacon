/**
 * Overview section (the profile's default). The news, bio, and depth chart take
 * the main column across the full width the rail leaves; the supplementary
 * panels (value trend, last three positional finishes, projected points, recent
 * trades) sit in a right rail that drops below the content under xl.
 *
 * The rail is on the right and second in DOM order because the profile masthead
 * already carries the player's identity, so what is left in it is genuinely
 * secondary and belongs after the main column on a phone. Same arrangement as
 * the League Pulse overview.
 *
 * Loads its own value / trend / trade / article data; positional finishes are
 * passed down from the page so the RPC runs once for both hero and rail.
 * Async server component.
 */

import Link from "next/link";
import { PageBody } from "@/components/app-shell/page-body";
import { Panel } from "@/components/dashboard-panel";
import { loadRankerSiteStats } from "@/lib/ranking-boards/community-state";
import { loadCommunityRankForPlayer } from "@/lib/ranking-boards/community-page-data";
import { communityRankLine } from "@/lib/ranking-boards/community-view";
import { QuickNews } from "@/components/player-profile/quick-news";
import { InjuryStatus } from "@/components/player-profile/injury-status";
import { PlayerBioOverview } from "@/components/player-profile/player-bio-overview";
import { DepthChartCard } from "@/components/player-profile/depth-chart-card";
import { OverviewGameLog } from "@/components/player-profile/overview-game-log";
import { OverviewSidebar } from "@/components/player-profile/overview-sidebar";
import { RankerStrip } from "@/components/player-profile/ranker-strip";
import { MarketSignalBadge } from "@/components/player-profile/market-signal-badge";
import { loadPlayerSignal, loadSignalChanges } from "@/lib/market-signals/read";
import { loadMarketSignalSettings } from "@/lib/market-signals/settings";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveSeasonClock } from "@/lib/start-sit/clock";
import { loadSeasonScheduleCached } from "@/lib/season-schedule";
import { finishedGameWeeks } from "@/lib/player-profile/game-log";
import { isDefender } from "@/lib/site";
import { valueBandsFor } from "@/lib/player-profile";
import {
  summarizeProjections,
  SCORING_KEYS,
  type PlayerContext,
  type PlayerRow,
  type PositionalFinish,
} from "@/lib/player-profile";
import {
  loadValueSeriesCached,
  loadTrendsCached,
  loadLatestValueCached,
  loadDepthChartCached,
  loadWeeklyProjectionsCached,
  resolveProfileProjectionSourceCached,
  loadLatestArticleCached,
  findPlayerTradesCached,
} from "@/lib/player-profile-cache";
import { settleRead } from "@/lib/player-profile/settle-read";
import { LoadFailed } from "@/components/player-profile/load-failed";
import { projectionSourceDisplay } from "@/lib/projections/source-constants";
import { createClient } from "@/lib/supabase/server";
import { loadPlayerTradePickOutcomes } from "@/lib/player-trade-pick-outcomes";
import { buildPlayerSummary } from "@/lib/player-profile/summary";
import { playerSurname as surnameOf } from "@/lib/player-names";

/**
 * Position rank from the resolved (format, source)'s current rankings row
 * (SEO-T972). Not already loaded anywhere on the profile: the overview sidebar
 * shows value and its trend but never the current rank, so this is one new,
 * single-row, indexed read. The rankings table can resolve a
 * different source than the value tables for a given format, so it reads
 * context.rankingsSourceSlug rather than context.valueSourceSlug.
 */
async function loadPositionRank(
  supabase: Awaited<ReturnType<typeof createClient>>,
  playerId: string,
  formatConfigId: string | null,
  source: string | null,
): Promise<number | null> {
  if (!formatConfigId || !source) return null;
  const { data } = await supabase
    .from("rankings")
    .select("position_rank")
    .eq("player_id", playerId)
    .eq("format_config_id", formatConfigId)
    .eq("source", source)
    .is("week", null)
    .order("generated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.position_rank ?? null;
}

const PROFILE_LINK =
  "inline-flex min-h-11 items-center font-semibold text-ink underline underline-offset-2 hover:text-accent focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

/**
 * The player's community rank in the profile's resolved format (Beacon Ranker
 * plan 4.1). Null unless that format's community board has PUBLISHED and he is
 * listed on it: a link that promises data stays hidden below the threshold.
 * The published list is a ten-minute cached read shared site-wide, and the row
 * is one primary-key lookup, both inside the overview's single wave.
 */
async function loadCommunityRank(
  playerId: string,
  formatSlug: string,
  formatConfigId: string | null,
): Promise<{ overallRank: number; boardsCount: number } | null> {
  if (!formatConfigId) return null;
  try {
    const [stats, row] = await Promise.all([
      loadRankerSiteStats(),
      loadCommunityRankForPlayer(formatConfigId, playerId),
    ]);
    if (!stats.publishedFormatSlugs.includes(formatSlug)) return null;
    return row;
  } catch {
    return null;
  }
}

export async function OverviewTab({
  player,
  sleeperId,
  context,
  finishesLast3,
}: {
  player: PlayerRow;
  sleeperId: string | null;
  context: PlayerContext;
  /** Null when they could not be read. */
  finishesLast3: PositionalFinish[] | null;
}) {
  const playerName =
    player.full_name ?? `${player.first_name ?? ""} ${player.last_name ?? ""}`.trim();
  const playerSurname =
    player.last_name && player.last_name.trim().length > 0
      ? player.last_name
      : surnameOf(playerName);
  const nowMs = Date.now();

  // Every read here is cached (lib/player-profile-cache.ts), so a reader clicking
  // through profiles is not re-running the whole waterfall per click.
  // Resolved before the wave, because it is part of the projection read's cache
  // key. See lib/player-profile-cache.ts.
  const projectionSource = await resolveProfileProjectionSourceCached();
  const supabase = await createClient();

  const [
    valueSeriesRead,
    trendsRead,
    latestValueRead,
    trades,
    articleRead,
    depthChartRead,
    projectionsRead,
    positionRank,
    communityRank,
    seasonClock,
  ] =
    await Promise.all([
      // A failed read is said in its own panel and leaves the rest of the page.
      settleRead(
        "value series",
        loadValueSeriesCached(player.id, context.formatConfigId, context.valueSourceSlug, 30),
      ),
      settleRead(
        "value trends",
        loadTrendsCached(player.id, context.formatConfigId, context.valueSourceSlug),
      ),
      settleRead(
        "latest value",
        loadLatestValueCached(player.id, context.formatConfigId, context.valueSourceSlug),
      ),
      // Null is a failed read, which the panel says. It is not "no trades".
      sleeperId
        ? findPlayerTradesCached(sleeperId, 3).catch((err: unknown) => {
            console.error("[player overview] trades read failed", err);
            return null;
          })
        : Promise.resolve([]),
      settleRead("latest headline", loadLatestArticleCached(player.id)),
      settleRead("depth chart", loadDepthChartCached(player)),
      settleRead("weekly projections", loadWeeklyProjectionsCached(player.id, projectionSource)),
      loadPositionRank(supabase, player.id, context.formatConfigId, context.rankingsSourceSlug),
      loadCommunityRank(player.id, context.formatSlug, context.formatConfigId),
      // Read outside the day-long projection cache, so the week cutoff moves
      // with the week.
      resolveSeasonClock(createAdminClient()),
    ]);

  const valueSeries = valueSeriesRead.ok ? valueSeriesRead.value : { points: [], windowed: false };
  const trends = trendsRead.ok ? trendsRead.value : null;
  const latestValue = latestValueRead.ok ? latestValueRead.value : null;
  const depthChart = depthChartRead.ok ? depthChartRead.value : null;
  const projections = projectionsRead.ok
    ? projectionsRead.value
    : { season: null, rows: [], seasonStarted: false };

  // The market signal for the reader's resolved format and source (Team
  // Blueprint plan 12.2). Defenders carry no market value, so none is read.
  const signalFormat = context.formatConfigId;
  const signalSource = context.valueSourceSlug;
  // The settings row is service-role only; the window, minimum and stale
  // cutoff it holds are what the badge, the band and the stale check must use.
  const admin = createAdminClient();
  // His own week's kickoff only matters when the clock is on the same season.
  const liveSeason = projections.season === seasonClock.season ? projections.season : null;
  const [marketSettings, pickOutcomes, schedule] = await Promise.all([
    loadMarketSignalSettings(admin),
    // Only the trades the rail shows. draft_selections is service role only.
    loadPlayerTradePickOutcomes(admin, trades ?? []),
    liveSeason !== null ? loadSeasonScheduleCached(liveSeason) : null,
  ]);
  const [marketSignal, marketSignalChanges] =
    signalFormat && signalSource && !isDefender(player.position)
      ? await Promise.all([
          loadPlayerSignal(supabase, player.id, signalFormat, signalSource, marketSettings),
          loadSignalChanges(supabase, player.id, signalFormat, signalSource),
        ])
      : [null, []];

  const scoringLabel =
    SCORING_KEYS.find((s) => s.key === context.scoringKey)?.label ?? "PPR";
  const tePremiumBonus = player.position === "TE" ? context.tePremiumBonus : 0;
  const projectionSummary = summarizeProjections(
    projections,
    context.scoringKey,
    tePremiumBonus,
    schedule
      ? { ...seasonClock, finishedWeeks: finishedGameWeeks(projections.rows, schedule, nowMs) }
      : seasonClock,
  );

  // SEO-T972: a deterministic factual summary, not generated prose. Gate the
  // trend clause the same way the trend chip does (show_trend_30d) so a thin
  // history never reads as momentum here either.
  const summary = buildPlayerSummary({
    playerName,
    playerSurname,
    position: player.position,
    formatDisplay: context.formatDisplay,
    positionRank,
    trendDirection: trends?.show_trend_30d ? (trends.trend_30d as "up" | "down" | "stable" | null) : null,
    trendPct: trends?.change_30d_pct ?? null,
    nextProjectionWeek: projectionSummary.nextGame?.week ?? null,
    nextProjectionPoints: projectionSummary.nextGamePoints,
    projectionEngineDisplay: projectionSourceDisplay(projectionSource),
    lastThreeFinishes: (finishesLast3 ?? []).map((f) => ({
      season: f.season,
      finish: f.finish,
      toDate: "toDate" in f && f.toDate === true,
    })),
  });

  return (
    <PageBody>
      {summary && (
        <p className="mb-4 text-sm leading-relaxed text-ink-muted">{summary}</p>
      )}
      {/* Beside the rank figure above: where Beacon Ranker users put him (only
          once his format's community board has published). The builder's own
          strip follows. */}
      {communityRank && (
        <p className="mb-2 text-sm">
          <Link
            href={`/rankings/community?format=${context.formatSlug}`}
            className={PROFILE_LINK}
          >
            {communityRankLine(communityRank.overallRank, communityRank.boardsCount)}
          </Link>
        </p>
      )}
      {/* The board his rank comes from, for the format on screen. */}
      {context.formatSlug && (
        <p className="mb-2 text-sm">
          <Link href={`/rankings/${context.formatSlug}`} className={PROFILE_LINK}>
            See the {context.formatDisplay} rankings
          </Link>
        </p>
      )}
      <RankerStrip playerSurname={playerSurname} teamDefense={player.position === "DEF"} />
      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="ss-stack min-w-0">
          <QuickNews
            article={articleRead.ok ? articleRead.value : null}
            loadFailed={!articleRead.ok}
            playerName={playerName}
          />
          <InjuryStatus player={player} playerName={playerName} />
          <PlayerBioOverview player={player} />
          {!depthChartRead.ok && (
            <Panel eyebrow="Situation" title="Depth chart">
              <LoadFailed what="The depth chart" />
            </Panel>
          )}
          {depthChart && (
            <DepthChartCard
              room={depthChart.room}
              viewedRole={depthChart.viewedRole}
              viewedStatus={depthChart.viewedStatus}
              position={player.position}
              playerName={playerName}
            />
          )}
          {/* Under the depth chart: the depth chart says what his ROLE is and
              this says what the role has produced, week by week, which is the
              natural next question rather than a separate tab. */}
          <OverviewGameLog
            player={player}
            playerName={playerName}
            scoringKey={context.scoringKey}
            scoringLabel={scoringLabel}
            tePremiumBonus={tePremiumBonus}
            projections={projectionsRead.ok ? projections : null}
          />
        </div>
        <aside
          aria-label="Player highlights"
          // Follows you down the page from xl, the way the League Pulse and
          // draft-room rails do. It runs taller than a viewport on most
          // players, so it scrolls inside itself rather than sticking with
          // its lower panels parked off screen, and it takes focus so that
          // scroll is reachable from the keyboard.
          tabIndex={0}
          className="min-w-0 xl:sticky xl:top-4 xl:max-h-[calc(100dvh-2rem)] xl:self-start xl:overflow-y-auto xl:pr-1 ss-scroll"
        >
          <OverviewSidebar
            valuePoints={valueSeries.points}
            windowed={valueSeries.windowed}
            valueBands={valueBandsFor(valueSeries.points, marketSettings)}
            valueBandWindowDays={marketSettings.windowDays}
            marketSignal={
              <MarketSignalBadge
                signal={marketSignal}
                changes={marketSignalChanges}
                sourceDisplay={context.valueSourceDisplay}
                windowDays={marketSettings.windowDays}
                minPoints={marketSettings.minPoints}
              />
            }
            latestValue={latestValue}
            trends={trends}
            sourceDisplay={context.valueSourceDisplay}
            formatDisplay={context.formatDisplay}
            position={player.position}
            scoringLabel={scoringLabel}
            finishes={finishesLast3}
            // With no format or source list the value reads return early
            // without an error, which is not "no value".
            valueFailed={
              !valueSeriesRead.ok ||
              !trendsRead.ok ||
              !latestValueRead.ok ||
              !context.formatConfigId ||
              context.registry.length === 0
            }
            projectionsFailed={!projectionsRead.ok}
            projectionSummary={projectionSummary}
            projectionSourceLabel={projectionSourceDisplay(projectionSource)}
            tePremiumBonus={tePremiumBonus}
            trades={trades}
            pickOutcomes={pickOutcomes}
            focusSleeperId={sleeperId ?? ""}
            nowMs={nowMs}
          />
        </aside>
      </div>
    </PageBody>
  );
}
