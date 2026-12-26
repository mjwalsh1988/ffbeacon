"use client";

/**
 * Weekly projections (statistics tab). A deliberately distinct treatment from
 * the plain stat tables: a 3 px ruled "Outlook" zone with a season summary of
 * ruled figures, a current-season projection trend chart, and a grid of
 * clickable week buttons with big mono numbers. Tapping a button
 * opens a SidePanel (right drawer on desktop, bottom sheet on mobile) with the
 * full projected stat line for that week. Points are computed on the server (TEP
 * already applied) and passed in as plain numbers, so this client component only
 * needs the isomorphic shaping helpers, never the server data layer.
 */

import { useState } from "react";
import { Target, ChevronRight, LineChart } from "lucide-react";
import { SidePanel } from "@/components/side-panel";
import { ProjectionActualChart } from "@/components/player-profile/projection-actual-chart";
import { AccuracyStatCards } from "@/components/player-profile/accuracy-stat-cards";
import { StatAccuracyBreakdown } from "@/components/player-profile/stat-accuracy-breakdown";
import {
  lineFromProjection,
  projectionStatColumns,
  type AccuracyPoint,
  type BeatRate,
  type StatAccuracy,
} from "@/components/player-profile/stat-shaping";

export type ProjectionWeekCard = {
  week: number;
  opponent: string | null;
  team: string | null;
  /** A free agent's week: no game is claimed for him. */
  noTeam?: boolean;
  /** Projected points for the active scoring, TEP already applied server-side. */
  points: number | null;
  /** Raw projected stat map for the detail panel's component stats. */
  stats: Record<string, unknown> | null;
};

function fmtPts(v: number | null): string {
  return v != null ? v.toFixed(1) : "-";
}

export function WeeklyProjections({
  cards,
  position,
  scoringLabel,
  sourceLabel = "Sleeper",
  season,
  totalPoints,
  perGame,
  upcomingWeeks,
  seasonStarted,
  tePremiumBonus = 0,
  accuracyPoints = [],
  beatRate = null,
  statAccuracy = [],
  gradedWeeks,
  seasonOver = false,
}: {
  cards: ProjectionWeekCard[];
  position: string;
  /**
   * Whose projections these are, already resolved and spelled out by the
   * server ("Sleeper" or "FF Beacon").
   *
   * A PROP, NOT A CONSTANT. This heading used to say "Sleeper" outright, which
   * was true and frozen: the day an admin enables our own engine, every number
   * under it comes from that engine and the sentence would be a lie nobody on
   * the page could catch.
   */
  sourceLabel?: string;
  scoringLabel: string;
  season: number | null;
  totalPoints: number;
  perGame: number | null;
  upcomingWeeks: number;
  seasonStarted: boolean;
  tePremiumBonus?: number;
  /** Current-season projected-vs-actual weeks; actual fills in as games play. */
  accuracyPoints?: AccuracyPoint[];
  /** Season-wide beat rate (missed weeks count as misses) for the beat rate tile. */
  beatRate?: BeatRate | null;
  /** Current-season per-stat accuracy (targets, yards, TDs, ...) for played weeks. */
  statAccuracy?: StatAccuracy[];
  /**
   * Played weeks this season that THIS engine projected, so the beat rate and
   * per-stat accuracy grade the engine named in the heading. Zero once the
   * season has started means the engine has nothing to be graded on yet, and
   * the card says so in words instead of showing an empty rate.
   */
  gradedWeeks?: number;
  /** The season's last week has passed, so nothing more will play. */
  seasonOver?: boolean;
}) {
  const [openWeek, setOpenWeek] = useState<number | null>(null);
  const selected = cards.find((c) => c.week === openWeek) ?? null;
  const totalLabel = seasonStarted ? "Rest of season" : "Full season";
  const hasChart = accuracyPoints.some((p) => p.projected != null);
  // A finished season is graded on what was scored, not on a pace. With no game
  // played there is no total to show, and a 0 would read as one.
  const finalTotals = seasonOver && accuracyPoints.some((p) => p.actual != null);

  return (
    // A ruled section: a 3 px rule sets this zone apart from the tables.
    <div>
      <section
        aria-labelledby="weekly-projections-heading"
        className="relative border-t border-line"
      >
        <div className="relative pt-6">
          <div className="flex items-center justify-between gap-3">
            <p className="ss-kicker flex items-center gap-2">
              <Target aria-hidden="true" className="h-3.5 w-3.5" />
              {season ?? ""} Outlook
            </p>
            <span className="ss-tag">
              Projections
            </span>
          </div>
          <h2 id="weekly-projections-heading" className="ss-display mt-2 text-[28px] text-ink sm:text-[32px]">
            Weekly projections
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-ink-muted">
            {sourceLabel} projected points, {scoringLabel} scoring.{" "}
            {upcomingWeeks > 0
              ? "Select a week for its full projected stat line."
              : "No upcoming projections for this player."}
          </p>

          {/* Season summary: three ruled figures. */}
          {upcomingWeeks > 0 && (
            <dl className="mt-6 grid grid-cols-3 gap-x-4">
              <div>
                <dt className="ss-label text-ink-subtle">
                  {totalLabel} pts
                </dt>
                <dd className="mt-1 font-mono text-xl font-bold tabular-nums text-ink">
                  {totalPoints.toFixed(1)}
                </dd>
              </div>
              <div>
                <dt className="ss-label text-ink-subtle">
                  Per game
                </dt>
                <dd className="mt-1 font-mono text-xl font-bold tabular-nums text-ink">
                  {perGame != null ? perGame.toFixed(1) : "-"}
                </dd>
              </div>
              <div>
                <dt className="ss-label text-ink-subtle">
                  Weeks left
                </dt>
                <dd className="mt-1 font-mono text-xl font-bold tabular-nums text-ink">{upcomingWeeks}</dd>
              </div>
            </dl>
          )}

          {/* Current-season projection trend (actual overlays as games play). */}
          {season != null && hasChart && (
            <>
              <div className="mt-8">
                <div className="mb-4 flex items-center justify-between gap-2">
                  <p className="ss-kicker flex items-center gap-2">
                    <LineChart aria-hidden="true" className="h-3.5 w-3.5" />
                    {season} projection trend
                  </p>
                  {!seasonOver && (
                    <p className="text-xs text-ink-subtle">actual overlays as games play</p>
                  )}
                </div>
                <ProjectionActualChart points={accuracyPoints} scoringLabel={scoringLabel} season={season} />
              </div>
              <AccuracyStatCards
                points={accuracyPoints}
                mode={finalTotals ? "historical" : "projection"}
                beatRate={beatRate}
              />
              {seasonStarted && gradedWeeks === 0 ? (
                <p className="mt-4 text-xs leading-relaxed text-ink-muted">
                  {sourceLabel} has not yet projected a week this player has played this
                  season, so there is no {sourceLabel} beat rate or per-stat accuracy yet.
                </p>
              ) : null}
              <StatAccuracyBreakdown
                stats={statAccuracy}
                heading="Per-stat accuracy"
                caption={`How often each stat has hit its weekly projection in ${season}, and the average gap.`}
              />
            </>
          )}

          {/* Week buttons (ruled cells). */}
          {upcomingWeeks > 0 && (
            <ul className="mt-8 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-4">
              {cards.map((c) => (
                <li key={c.week}>
                  <button
                    type="button"
                    onClick={() => setOpenWeek(c.week)}
                    aria-haspopup="dialog"
                    aria-label={`Week ${c.week}${
                      c.opponent ? ` versus ${c.opponent}` : c.noTeam ? ", no team" : ""
                    }, ${fmtPts(c.points)} projected ${scoringLabel} points. Open the full projection.`}
                    className="ss-row-edge group flex min-h-[44px] w-full flex-col border-t border-line-soft py-3 text-left hover:bg-wash"
                  >
                    <span className="flex items-center justify-between gap-1">
                      <span className="ss-label font-bold text-ink-subtle">
                        Wk {c.week}
                      </span>
                      <span className="text-xs font-medium text-ink-muted">
                        {c.opponent ? `vs ${c.opponent}` : c.noTeam ? "No team" : "TBD"}
                      </span>
                    </span>
                    <span className="mt-2 font-mono text-2xl font-bold tabular-nums text-ink">
                      {fmtPts(c.points)}
                    </span>
                    <span className="mt-1 flex items-center justify-between text-xs text-ink-subtle">
                      <span>proj {scoringLabel}</span>
                      <ChevronRight
                        aria-hidden="true"
                        className="h-3.5 w-3.5"
                      />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {tePremiumBonus > 0 && (
            <p className="mt-4 text-xs leading-relaxed text-ink-subtle">
              Projected points include a tight end premium of +{tePremiumBonus} per reception (
              {tePremiumBonus} x projected receptions).
            </p>
          )}
        </div>

        <SidePanel
          open={selected != null}
          onClose={() => setOpenWeek(null)}
          title={selected ? `Week ${selected.week} projection` : ""}
          subtitle={
            selected
              ? `${season ?? ""} season${selected.opponent ? `, vs ${selected.opponent}` : ""}`
              : undefined
          }
        >
          {selected && (
            <ProjectionDetail
              card={selected}
              position={position}
              scoringLabel={scoringLabel}
              tePremiumBonus={tePremiumBonus}
            />
          )}
        </SidePanel>
      </section>
    </div>
  );
}

function ProjectionDetail({
  card,
  position,
  scoringLabel,
  tePremiumBonus,
}: {
  card: ProjectionWeekCard;
  position: string;
  scoringLabel: string;
  tePremiumBonus: number;
}) {
  const line = lineFromProjection(card.stats);
  const cols = projectionStatColumns(position);
  const tepPoints = tePremiumBonus > 0 ? tePremiumBonus * line.rec : 0;

  return (
    <div className="space-y-6">
      {/* Projected points hero */}
      <div className="py-4">
        <p className="ss-label text-ink-subtle">
          Projected {scoringLabel} points
        </p>
        <p className="mt-1 font-mono text-4xl font-bold tabular-nums text-ink">
          {fmtPts(card.points)}
        </p>
        <p className="mt-1 text-xs text-ink-muted">
          Week {card.week}
          {card.opponent ? ` vs ${card.opponent}` : ""}
        </p>
      </div>

      {/* Projected component stat line */}
      {cols.length > 0 ? (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-4">
          {cols.map((c) => (
            <div key={c.label} className="border-t border-line-soft pt-3">
              <dt className="ss-label text-ink-subtle">
                {c.label}
              </dt>
              <dd className="mt-1 font-mono text-lg font-bold tabular-nums text-ink">
                {c.get(line)}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-sm text-ink-muted">
          No detailed projected stat line for this position.
        </p>
      )}

      {tePremiumBonus > 0 && (
        <p className="text-xs leading-relaxed text-ink-subtle">
          Includes a tight end premium of +{tepPoints.toFixed(1)} points (+{tePremiumBonus} per
          reception x {line.rec.toFixed(1)} projected receptions).
        </p>
      )}
    </div>
  );
}
