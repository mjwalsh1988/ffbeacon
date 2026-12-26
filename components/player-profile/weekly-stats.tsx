"use client";

/**
 * Weekly game log with a season picker. A labeled select switches the season;
 * the chosen season renders a projected-vs-actual accuracy chart (when we hold
 * projections for it) above a week-by-week table. The table shows each week's
 * actual fantasy points in the active scoring alongside that week's projection
 * and the beat/miss delta, and (when "Vs projection" is on) a small colored
 * differential under each individual stat so a reader can see, per stat, whether
 * the player beat or missed that week's projected targets, yards, TDs, and so on.
 * A per-stat season accuracy breakdown summarizes how often each stat hit its
 * mark. Weeks run earliest to latest. All shaping helpers come from the
 * server/client-safe stat-shaping module, so this client component pulls in no
 * server-only code; actual and projected points/lines are precomputed on the
 * server (TE premium already applied) and passed down on each GameRow.
 */

import { useState } from "react";
import {
  statColumns,
  type WeeklyGameRow,
  type AccuracyPoint,
  type BeatRate,
  type StatAccuracy,
  type PendingWeekRow,
} from "@/components/player-profile/stat-shaping";
import { GameLogTable } from "@/components/player-profile/game-log-table";
import { ProjectionActualChart } from "@/components/player-profile/projection-actual-chart";
import { AccuracyStatCards } from "@/components/player-profile/accuracy-stat-cards";
import { StatAccuracyBreakdown } from "@/components/player-profile/stat-accuracy-breakdown";

export function WeeklyStats({
  position,
  rowsBySeason,
  pendingBySeason,
  scheduleFailedSeason,
  teamNotesBySeason,
  nowIso,
  seasons,
  scoringLabel,
  beatRateBySeason,
  statAccuracyBySeason,
}: {
  position: string;
  rowsBySeason: Record<number, WeeklyGameRow[]>;
  /**
   * Weeks with no stat line, by season. Only the current one has any: the
   * schedule is not held for a finished season, which shows its stat rows.
   */
  pendingBySeason?: Record<number, PendingWeekRow[]>;
  /** Lines saying his team changed, by season. */
  teamNotesBySeason: Record<number, string[]>;
  /** The season whose schedule could not be read, if any. */
  scheduleFailedSeason: number | null;
  /** Server render time, so "is the game today" is not read off the client clock. */
  nowIso?: string;
  seasons: number[];
  scoringLabel: string;
  /** Season-wide beat rate per season (missed weeks count as misses). */
  beatRateBySeason?: Record<number, BeatRate>;
  /** Per-stat season accuracy per season (targets, yards, TDs, ...). */
  statAccuracyBySeason?: Record<number, StatAccuracy[]>;
}) {
  const [season, setSeason] = useState<number>(seasons[0]);
  // Per-stat differentials are on by default so the feature is visible; a reader
  // who wants the plain stat line can collapse them without losing any column.
  const [compare, setCompare] = useState<boolean>(true);
  // A position with no stat columns (K, DEF) has nothing to compare per stat.
  const hasStatColumns = statColumns(position).length > 0;
  const rows = (rowsBySeason[season] ?? []).slice().sort((a, b) => a.week - b.week);

  /**
   * The weeks still to come, merged in so the table is the whole season.
   *
   * No clock is read here. `nowIso` is stamped during the server render and
   * passed straight to the table below, which decides whether a game is today;
   * reading the browser clock instead would make the first paint disagree with
   * the HTML.
   */
  const pending = (pendingBySeason?.[season] ?? [])
    .filter((p) => !rows.some((r) => r.week === p.week))
    .slice()
    .sort((a, b) => a.week - b.week);

  // Prior season's actual output keyed by week, for the subtle comparison line.
  const priorByWeek = new Map<number, number>();
  for (const r of rowsBySeason[season - 1] ?? []) {
    if ((r.gp ?? 0) > 0) priorByWeek.set(r.week, r.pts_active);
  }

  // Accuracy series for this season: played weeks, projection where we have it,
  // plus the prior season's same-week actual.
  const accuracyPoints: AccuracyPoint[] = rows
    .filter((r) => (r.gp ?? 0) > 0)
    .map((r) => ({
      week: r.week,
      opponent: r.opponent,
      projected: r.proj_active,
      actual: r.pts_active,
      prior: priorByWeek.get(r.week) ?? null,
    }));
  const hasAccuracy = accuracyPoints.some((p) => p.projected != null);
  const statForSeason = statAccuracyBySeason?.[season] ?? [];

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-2">
          <label
            htmlFor="weekly-season"
            className="ss-label font-semibold text-ink-subtle"
          >
            Season
          </label>
          <select
            id="weekly-season"
            value={season}
            onChange={(e) => setSeason(Number(e.target.value))}
            className="ss-field !w-auto"
          >
            {seasons.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        {hasStatColumns && (
          <button
            type="button"
            onClick={() => setCompare((v) => !v)}
            aria-pressed={compare}
            className="ss-seg gap-1.5"
          >
            <span
              aria-hidden="true"
              className={`h-2 w-2 ${compare ? "bg-lamp" : "bg-ink-subtle"}`}
            />
            Vs projection
          </button>
        )}
      </div>

      {compare && hasStatColumns && (
        <p className="mb-4 text-xs leading-relaxed text-ink-subtle">
          The small number under each stat is that week&apos;s result versus its projection:{" "}
          <span className="font-semibold text-signal-success">green</span> beat it,{" "}
          <span className="font-semibold text-signal-danger">red</span> came up short.
        </p>
      )}

      {hasAccuracy && (
        <div className="mb-6">
          <p className="ss-label mb-2 font-semibold text-ink-subtle">
            {season} actual vs projection
          </p>
          <ProjectionActualChart
            points={accuracyPoints}
            scoringLabel={scoringLabel}
            season={season}
          />
          <AccuracyStatCards
            points={accuracyPoints}
            mode="historical"
            beatRate={beatRateBySeason?.[season] ?? null}
          />
          <StatAccuracyBreakdown
            stats={statForSeason}
            heading="Per-stat accuracy"
            caption={`How often each stat hit its weekly projection in ${season}, and the average gap.`}
          />
        </div>
      )}

      <GameLogTable
        position={position}
        season={season}
        rows={rows}
        pending={pending}
        scheduleFailed={season === scheduleFailedSeason}
        teamNotes={teamNotesBySeason[season] ?? []}
        scoringLabel={scoringLabel}
        compare={compare}
        nowIso={nowIso}
      />
    </div>
  );
}
