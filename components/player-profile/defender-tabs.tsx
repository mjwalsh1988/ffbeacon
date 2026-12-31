/**
 * The defender variant of the profile's Overview and Statistics sections
 * (plan IDP-203 to IDP-206, R-14).
 *
 * Kept apart from overview-tab.tsx and stats-tab.tsx rather than threaded
 * through them as a flag, so an offensive profile renders exactly the code it
 * rendered before this build. The shared pieces (news, injury, bio, depth
 * chart, finishes) are reused; everything that would print an offensive
 * column, a value or a PPR figure is replaced.
 *
 * Premium standard (plan, "every surface that can show a defender"): no
 * offensive column; "No market value" in words, never 0 or "check back";
 * every point figure names its scoring; positions spelled out for a screen
 * reader; nothing hidden on a phone (the stat tables scroll inside a named,
 * focusable frame instead of dropping columns).
 *
 * Async server components.
 */

import { Suspense } from "react";
import { loadPowerPulseSettings } from "@/lib/power-pulse/settings";
import { idpEnabledFrom } from "@/lib/power-pulse/default-settings";
import { createAdminClient } from "@/lib/supabase/server";
import { Scale } from "lucide-react";
import { PageBody } from "@/components/app-shell/page-body";
import { Panel } from "@/components/dashboard-panel";
import { QuickNews } from "@/components/player-profile/quick-news";
import { InjuryStatus } from "@/components/player-profile/injury-status";
import { PlayerBioOverview } from "@/components/player-profile/player-bio-overview";
import { LoadFailed } from "@/components/player-profile/load-failed";
import { settleRead } from "@/lib/player-profile/settle-read";
import { IdpRankLine } from "@/components/player-profile/idp-rank-line";
import { DepthChartCard } from "@/components/player-profile/depth-chart-card";
import { LastThreeFinishes } from "@/components/player-profile/positional-finishes";
import { markFinishesToDate } from "@/lib/player-profile/finish-to-date";
import { resolveSeasonClock } from "@/lib/start-sit/clock";
import {
  DefenderCareerTable,
  DefenderGameLog,
  DefenderScoringProvider,
  DefenderThisWeek,
} from "@/components/player-profile/defender-scoring";
import {
  loadDefenderProfileCached,
  loadDepthChartCached,
  loadLatestArticleCached,
  resolveProfileProjectionSourceCached,
} from "@/lib/player-profile-cache";
import {
  loadReaderIdpLeagues,
  type DefenderProfileData,
  type ReaderIdpLeague,
} from "@/lib/player-profile/defender";
import { buildDefenderSummary } from "@/lib/player-profile/defender-summary";
import { subPositionPhrase } from "@/lib/player-profile/defender-depth";
import { sleeperMeta, type PlayerRow } from "@/lib/player-profile";
import { projectionSourceDisplay } from "@/lib/projections/source-constants";
import { leaguePath } from "@/lib/league-links";
import { loadSavedSleeperHandle } from "@/lib/sleeper-handle/resolve";
import { createClient } from "@/lib/supabase/server";
import { currentNflSeason } from "@/lib/nfl-season";
import { positionNoun } from "@/lib/site";
import { IDP_PRESET_LABEL, IDP_PRESETS } from "@/lib/idp/scoring-presets";
import { scoreIdpLine } from "@/lib/idp/stat-line";
import { playerSurname } from "@/lib/player-names";

/** How the stored finishes are ranked. Named beside every finish. */
export const DEFENDER_FINISH_SCORING = IDP_PRESET_LABEL.idp123;

function nameOf(player: PlayerRow): string {
  return player.full_name ?? `${player.first_name ?? ""} ${player.last_name ?? ""}`.trim();
}

/**
 * The season the game log shows: the current one when anything is known about
 * it (a game played or a week projected), otherwise the one before, so a
 * spring visit shows last season's log instead of eighteen empty rows.
 */
async function loadDefenderData(player: PlayerRow): Promise<DefenderProfileData> {
  const source = await resolveProfileProjectionSourceCached();
  const current = Number(currentNflSeason());
  const data = await loadDefenderProfileCached(player, current, source);
  const known = data.weeks.some((w) => w.status === "played" || w.projected !== null);
  if (known) return data;
  return loadDefenderProfileCached(player, current - 1, source);
}

/**
 * The reader's own IDP leagues for the scoring selector (R-16). Per request,
 * never cached across readers, and read through the saved handle only.
 */
async function loadReaderLeagues(season: number): Promise<ReaderIdpLeague[]> {
  try {
    const supabase = await createClient();
    const saved = await loadSavedSleeperHandle(supabase);
    if (!saved?.sleeperUserId) return [];
    return await loadReaderIdpLeagues(supabase, saved.sleeperUserId, season);
  } catch {
    return [];
  }
}

/** The season total the live region announces when the scoring changes. */
function seasonTotalOf(data: DefenderProfileData) {
  const played = data.weeks.filter((w) => w.status === "played");
  if (played.length === 0) return null;
  const line: Record<string, number> = {};
  for (const w of played) {
    for (const [k, v] of Object.entries(w.line)) line[k] = (line[k] ?? 0) + v;
  }
  return { season: data.season, line, games: played.length };
}

/** The market card: a fixed explanation, no chart, no "check back". */
function NoMarketValueCard({ playerName }: { playerName: string }) {
  return (
    <Panel eyebrow="Market" title="No market value" headingLevel={3}>
      <div className="flex items-start gap-3">
        <Scale aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-ink" />
        <p className="text-sm leading-relaxed text-ink-muted">
          No value source prices defensive players, so {playerName} has no trade value or value
          trend. Trades that include him are graded on the other pieces only, and say so.
        </p>
      </div>
    </Panel>
  );
}

export async function DefenderOverviewTab({
  player,
  finishesLast3,
}: {
  player: PlayerRow;
  /** Null when they could not be read. */
  finishesLast3: { season: number; finish: number; toDate?: boolean }[] | null;
}) {
  const playerName = nameOf(player);
  const surname =
    player.last_name && player.last_name.trim() ? player.last_name : playerSurname(playerName);

  const [dataRead, depthChartRead, articleRead] = await Promise.all([
    settleRead("defender stats", loadDefenderData(player)),
    settleRead("depth chart", loadDepthChartCached(player)),
    settleRead("latest headline", loadLatestArticleCached(player.id)),
  ]);
  const data = dataRead.ok ? dataRead.value : null;
  const depthChart = depthChartRead.ok ? depthChartRead.value : null;
  const leagues = data ? await loadReaderLeagues(data.season) : [];
  // Links into League Pulse only once the IDP switch is on (plan IDP-314): with
  // it off, Lineups does not project him and the link would lead nowhere useful.
  const leagueLinks = idpEnabledFrom(await loadPowerPulseSettings(createAdminClient()))
    ? leagues.map((l) => ({ name: l.name, href: leaguePath(l.sleeperLeagueId, "/lineups") }))
    : [];
  const engine = data ? projectionSourceDisplay(data.projectionSource) : "";

  const lastFull = data?.seasons.find((s) => s.season < Number(currentNflSeason()) && s.games > 0);
  const summary = buildDefenderSummary({
    playerName,
    playerSurname: surname,
    position: player.position,
    scoringLabel: DEFENDER_FINISH_SCORING,
    lastThreeFinishes: finishesLast3 ?? [],
    snapShare:
      lastFull && lastFull.avgSnapPct !== null
        ? { season: lastFull.season, pct: lastFull.avgSnapPct }
        : null,
    nextWeek: data?.nextWeek?.projected
      ? {
          week: data.nextWeek.week,
          points: scoreIdpLine(data.nextWeek.projected, IDP_PRESETS.idp123),
        }
      : null,
    projectionEngineDisplay: engine,
  });

  const subCode = sleeperMeta(player).depth_chart_position;
  const roomLabel = subPositionPhrase(typeof subCode === "string" ? subCode : null);

  const grid = (
    <div className="mt-6 grid gap-8 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="ss-stack min-w-0">
        <QuickNews
          article={articleRead.ok ? articleRead.value : null}
          loadFailed={!articleRead.ok}
          playerName={playerName}
        />
        <InjuryStatus player={player} playerName={playerName} />
        {/* Under Suspense so the rankings read can never hold up the profile. */}
        <Suspense fallback={null}>
          <IdpRankLine playerId={player.id} position={player.position ?? ""} />
        </Suspense>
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
            roomLabel={roomLabel}
          />
        )}
        {data ? (
          <Panel
            eyebrow="Production"
            title={`${data.season} game log`}
            helper="Defensive stat lines week by week, scored as chosen above"
          >
            <DefenderGameLog
              season={data.season}
              weeks={data.weeks}
              playerName={playerName}
              teamNotes={data.teamNotes ?? []}
              slateUnavailable={data.slateUnavailable === true}
            />
          </Panel>
        ) : (
          <Panel eyebrow="Production" title="Game log">
            <LoadFailed what="The game log" />
          </Panel>
        )}
      </div>
      <aside
        aria-label="Player highlights"
        tabIndex={0}
        className="ss-stack min-w-0 xl:sticky xl:top-4 xl:max-h-[calc(100dvh-2rem)] xl:self-start xl:overflow-y-auto xl:pr-1 ss-scroll"
      >
        {data ? (
          <DefenderThisWeek
            next={data.nextWeek}
            accuracy={data.accuracy}
            playerName={playerName}
            engineDisplay={engine}
            leagueLinks={leagueLinks}
          />
        ) : (
          <Panel eyebrow="Outlook" title="This week" headingLevel={3}>
            <LoadFailed what="This week's projection" />
          </Panel>
        )}
        <Panel
          eyebrow="Production"
          title="Positional finishes"
          helper={`Last 3 seasons, ${DEFENDER_FINISH_SCORING}`}
          headingLevel={3}
        >
          <LastThreeFinishes
            position={player.position}
            finishes={finishesLast3}
            emptyLabel={`No ranked seasons among ${positionNoun(player.position, "plural")} yet`}
          />
        </Panel>
        <NoMarketValueCard playerName={playerName} />
      </aside>
    </div>
  );

  return (
    <PageBody>
      {summary && <p className="mb-6 text-sm leading-relaxed text-ink-muted">{summary}</p>}
      {/* With no defender data there is no figure to score, so no selector. */}
      {data ? (
        <DefenderScoringProvider leagues={leagues} seasonTotal={seasonTotalOf(data)}>
          {grid}
        </DefenderScoringProvider>
      ) : (
        grid
      )}
    </PageBody>
  );
}

export async function DefenderStatsTab({ player }: { player: PlayerRow }) {
  const playerName = nameOf(player);
  const dataRead = await settleRead("defender stats", loadDefenderData(player));
  if (!dataRead.ok) {
    return (
      <PageBody>
        <div className="ss-stack">
          <Panel eyebrow="Outlook" title="This week">
            <LoadFailed what="This week's projection" />
          </Panel>
          <Panel eyebrow="Career" title="Season totals">
            <LoadFailed what="Season totals" />
          </Panel>
          <Panel eyebrow="Production" title="Game log">
            <LoadFailed what="The game log" />
          </Panel>
          <Panel eyebrow="Production" title="Positional finishes">
            <LoadFailed what="Positional finishes" />
          </Panel>
        </div>
      </PageBody>
    );
  }
  const data = dataRead.value;
  const leagues = await loadReaderLeagues(data.season);
  // Links into League Pulse only once the IDP switch is on (plan IDP-314): with
  // it off, Lineups does not project him and the link would lead nowhere useful.
  const leagueLinks = idpEnabledFrom(await loadPowerPulseSettings(createAdminClient()))
    ? leagues.map((l) => ({ name: l.name, href: leaguePath(l.sleeperLeagueId, "/lineups") }))
    : [];
  const engine = projectionSourceDisplay(data.projectionSource);
  const noun = positionNoun(player.position, "plural");
  const finishes = markFinishesToDate(
    data.finishes,
    await resolveSeasonClock(createAdminClient()),
  );

  return (
    <PageBody>
      <DefenderScoringProvider leagues={leagues} seasonTotal={seasonTotalOf(data)}>
        <div className="mt-6 grid gap-8 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="ss-stack min-w-0">
            <DefenderThisWeek
              next={data.nextWeek}
              accuracy={data.accuracy}
              playerName={playerName}
              engineDisplay={engine}
              headingLevel={2}
              leagueLinks={leagueLinks}
            />
            <Panel
              eyebrow="Career"
              title="Season totals"
              helper="Regular season, defensive stats, scored as chosen above"
            >
              <DefenderCareerTable seasons={data.seasons} playerName={playerName} />
            </Panel>
            <Panel
              eyebrow="Production"
              title={`${data.season} game log`}
              helper="Defensive stat lines week by week, scored as chosen above"
            >
              <DefenderGameLog
                season={data.season}
                weeks={data.weeks}
                playerName={playerName}
                teamNotes={data.teamNotes ?? []}
                slateUnavailable={data.slateUnavailable === true}
              />
            </Panel>
          </div>
          <aside aria-label="Positional finishes" className="min-w-0">
            <Panel
              eyebrow="Production"
              title="Positional finishes"
              helper={`Every season, ranked among ${noun} in ${DEFENDER_FINISH_SCORING}`}
            >
              {finishes.length === 0 ? (
                <p className="text-sm text-ink-muted">No ranked seasons among {noun} yet.</p>
              ) : (
                <ol>
                  {finishes.map((f) => (
                    <li
                      key={f.season}
                      className="flex items-center justify-between gap-3 border-b border-line-soft py-4 last:border-b-0"
                    >
                      <span className="font-mono text-sm font-semibold tabular-nums text-ink">
                        {f.toDate ? `${f.season} to date` : f.season}
                      </span>
                      <span className="text-sm text-ink-muted">
                        <span className="font-mono font-bold text-ink">
                          {player.position.toUpperCase()}
                          {f.finish}
                        </span>
                        <span className="sr-only"> among {noun}</span>{" "}
                        of {f.playersRanked}, {f.totalPoints.toFixed(0)} points
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </Panel>
          </aside>
        </div>
      </DefenderScoringProvider>
    </PageBody>
  );
}
