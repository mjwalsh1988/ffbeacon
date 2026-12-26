/**
 * The Reliability tab: how often each player in the comparison actually
 * delivers what the projection says.
 *
 * This is the part of the comparison nobody else publishes well, and we already
 * compute it nightly in player_projection_accuracy. Three numbers carry it:
 *
 *   Beat rate      Share of projected weeks the player met or beat the number.
 *                  A week a player was projected for but did not play counts as
 *                  a MISS, so an injured stretch drags the number down instead
 *                  of vanishing from the denominator. That is a deliberate
 *                  choice in the nightly calculation and the reason this beat
 *                  rate is lower, and more useful, than the ones you see
 *                  elsewhere.
 *   Share of       Share of finished weeks he was projected or ruled out for
 *   weeks played   that he was on the field at all.
 *   Consistency    Standard deviation of actual over projected. The difference
 *                  between a metronome and a lottery ticket.
 *
 * Everything is gated on sample size. Four weeks produces a beat rate that looks
 * authoritative and is noise, so below the threshold the tile says how many
 * games we have rather than printing a percentage.
 *
 * Generalized from a fixed pair to two-to-eight players (section 2.7 of
 * docs/seo/who-should-i-start-and-site-seo-plan.md): the tab takes the group's
 * `sides` and its `extras` map directly, in the group's own order, and renders
 * one card plus one strip (one row of the differential chart) per player.
 * Nothing about what is measured or how it is explained changed, only that it
 * now runs over N players instead of two.
 */

import { Activity } from "lucide-react";
import type {
  BreakdownExtras,
  BreakdownPlayer,
  BreakdownReliability,
  ReliabilityWeek,
} from "@/lib/beacon-breakdown";
import { riskPhrase } from "@/lib/breakdown/scoring";
import {
  ChartEmpty,
  ChartFigure,
  DataTable,
  markerPath,
  PLAYER_SERIES,
  Td,
  Th,
  type SeriesStyle,
} from "@/components/chart-kit";

type Side = { player: BreakdownPlayer; reliability: BreakdownReliability | null };

/** Below this, we report the sample instead of a rate built from it. */
const MIN_GRADED_WEEKS = 4;

/** A week at or above this multiple of projection is a boom, at or below is a bust. */
const BOOM = 1.25;
const BUST = 0.75;

function graded(side: Side): BreakdownReliability | null {
  const r = side.reliability;
  if (!r || r.weeksPlayed < MIN_GRADED_WEEKS) return null;
  return r;
}

function pct(v: number | null | undefined, digits = 0): string {
  return v == null ? "-" : `${(v * 100).toFixed(digits)}%`;
}

/**
 * The season the week-by-week charts cover: the first graded season any player
 * in the group carries, in the group's own order.
 *
 * The summary tiles are recency-weighted across every season we have graded,
 * which is why a tile can say "35 graded games" while the chart below shows
 * seventeen marks. The charts name their season so those two numbers never read
 * as a contradiction.
 */
function chartSeasonOf(players: Side[]): number | null {
  for (const s of players) {
    if (s.reliability?.season != null) return s.reliability.season;
  }
  return null;
}

/**
 * Per-player accent color, dash, and marker, one slot per position in the
 * comparison group (up to eight): PLAYER_SERIES from components/chart-kit.tsx,
 * the same eight-entry, dataviz-validated palette the Projections tab uses.
 * They are reused here as plain per-player accents rather than imported by
 * position, since this tab's players are not tied to position the way
 * Positional WAR's series are. A player's name is always adjacent visible
 * text, so this color is a decorative accent, never the only channel
 * carrying identity.
 */
function seriesFor(index: number): SeriesStyle {
  return PLAYER_SERIES[index % PLAYER_SERIES.length];
}

export function ReliabilityTab({
  sides,
  extras,
}: {
  sides: BreakdownPlayer[];
  extras: Map<string, BreakdownExtras>;
}) {
  const players: Side[] = sides.map((player) => ({
    player,
    reliability: extras.get(player.id)?.reliability ?? null,
  }));

  const anyWeeks = players.some((s) => (s.reliability?.weeks.length ?? 0) > 0);
  const anyGraded = players.some((s) => graded(s) !== null);

  if (!anyWeeks && !anyGraded) {
    return (
      <div className="space-y-6">
        <SectionHeading />
        <ChartEmpty>
          None of these players has enough graded games yet. Reliability needs projections and
          real results for the same weeks, so it fills in as the season is played.
        </ChartEmpty>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <SectionHeading />

      {/*
        One column on a phone, growing to more columns as width allows. Every
        card renders regardless of viewport; nothing is hidden at any
        breakpoint, the grid just reflows.
      */}
      <div className="grid grid-cols-1 gap-x-6 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {players.map((side, i) => (
          <ReliabilityCard key={side.player.slug} side={side} series={seriesFor(i)} />
        ))}
      </div>

      <DifferentialStrip players={players} />
      <BoomBustBars players={players} />

      <p className="text-xs leading-relaxed text-ink-subtle">
        Beats projection counts a week a player was projected for and did not play as a miss. A
        week he was ruled out has no projection, so it is left out of that rate and counts as a
        missed week under Share of weeks played. Ruled-out weeks are counted from the 2026
        season on. Recent seasons count for far more than old ones, because roles and offenses
        change year to year. A week that has not been played
        yet counts for nothing.
      </p>
    </div>
  );
}

function SectionHeading() {
  return (
    <div>
      <h3 className="ss-display flex items-center gap-2 text-[22px] text-ink sm:text-[24px]">
        <Activity aria-hidden="true" className="h-5 w-5" />
        Can you count on them?
      </h3>
      <p className="mt-1 text-sm text-ink-muted">
        Measured against each player&apos;s own weekly projections, not against each other.
      </p>
    </div>
  );
}

function ReliabilityCard({ side, series }: { side: Side; series: SeriesStyle }) {
  const { player } = side;
  const r = graded(side);
  const raw = side.reliability;

  return (
    <section
      aria-label={`${player.name} reliability`}
    >
      {/* Per-player series style from PLAYER_SERIES rather than a fixed two-color
          pair, since the group can hold up to eight players. */}
      <p className="text-sm font-bold" style={{ color: series.color }}>
        {player.name}
      </p>

      {!r ? (
        <p className="mt-2 text-sm text-ink-muted">
          {raw && raw.weeksPlayed > 0
            ? `Only ${raw.weeksPlayed} graded game${raw.weeksPlayed === 1 ? "" : "s"} on file, which is too few to publish a rate from.`
            : "No graded games on file yet."}
        </p>
      ) : (
        <>
          <dl className="mt-3 grid grid-cols-2 gap-2">
            <Stat label="Beats projection" value={pct(r.beatRate)} />
            <Stat
              label="Share of weeks played"
              value={r.availabilityRate == null ? "Not available" : pct(r.availabilityRate)}
            />
            <Stat
              label="Avg vs projection"
              value={
                r.meanDiff != null
                  ? `${r.meanDiff >= 0 ? "+" : ""}${r.meanDiff.toFixed(1)}`
                  : "-"
              }
              tone={r.meanDiff == null ? undefined : r.meanDiff >= 0 ? "good" : "bad"}
            />
            <Stat label="Consistency" value={riskPhrase(player, r.ratioStdev)} small />
          </dl>
          <p className="mt-3 text-xs text-ink-muted">
            From {r.weeksPlayed} graded game{r.weeksPlayed === 1 ? "" : "s"} across{" "}
            {r.weeksProjected} projected week{r.weeksProjected === 1 ? "" : "s"}.
            {r.weeksRuledOut
              ? ` Ruled out for ${r.weeksRuledOut} more week${r.weeksRuledOut === 1 ? "" : "s"}.`
              : ""}
          </p>
        </>
      )}
    </section>
  );
}

function Stat({
  label,
  value,
  tone,
  small,
}: {
  label: string;
  value: string;
  tone?: "good" | "bad";
  small?: boolean;
}) {
  const toneClass =
    tone === "good" ? "text-signal-success" : tone === "bad" ? "text-signal-danger" : "text-ink";
  return (
    <div className="border-t border-line-soft pt-3">
      <dt className="ss-label font-semibold text-ink-subtle">{label}</dt>
      <dd
        className={`ss-fig mt-0.5 font-bold ${small ? "text-sm" : "text-base"} ${toneClass}`}
      >
        {value}
      </dd>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Actual minus projected, week by week, one strip per player          */
/* ------------------------------------------------------------------ */

const W = 640;
const ROW_H = 54;
const PAD_X = 24;

function comparable(weeks: ReliabilityWeek[]) {
  return weeks.filter((w) => w.projected != null && w.actual != null);
}

function DifferentialStrip({ players }: { players: Side[] }) {
  const rows = players.filter((s) => comparable(s.reliability?.weeks ?? []).length > 0);
  if (rows.length === 0) return null;
  const season = chartSeasonOf(players);

  const allDiffs = rows.flatMap((s) =>
    comparable(s.reliability!.weeks).map((w) => (w.actual as number) - (w.projected as number)),
  );
  const bound = Math.max(5, ...allDiffs.map((d) => Math.abs(d)));
  const H = rows.length * ROW_H + 18;

  const summary = rows
    .map((s) => {
      const diffs = comparable(s.reliability!.weeks).map(
        (w) => (w.actual as number) - (w.projected as number),
      );
      const avg = diffs.reduce((x, y) => x + y, 0) / diffs.length;
      const over = diffs.filter((d) => d >= 0).length;
      return `${s.player.name} finished above projection in ${over} of ${diffs.length} graded games, averaging ${avg >= 0 ? "plus" : "minus"} ${Math.abs(avg).toFixed(1)} points`;
    })
    .join(". ");

  return (
    <ChartFigure
      title={`Every ${season ?? ""} week against its projection`.replace("  ", " ")}
      description={`One mark per graded game${season ? ` in the ${season} season` : ""}, placed by how far above or below projection the player finished. A tight cluster near the middle line is a player you can set and forget. The tiles above cover every season we have graded, so their game counts are higher.`}
      summary={`${summary}.`}
      table={
        <DataTable
          caption="Weekly projected against actual points"
          head={
            <>
              <Th>Player</Th>
              <Th>Week</Th>
              <Th numeric>Projected</Th>
              <Th numeric>Actual</Th>
              <Th numeric>Difference</Th>
            </>
          }
        >
          {players.flatMap((s) =>
            (s.reliability?.weeks ?? []).map((w) => (
              <tr key={`${s.player.slug}-${w.week}`}>
                <Td>{s.player.name}</Td>
                <Td>{w.week}</Td>
                <Td numeric>{w.projected != null ? w.projected.toFixed(1) : "-"}</Td>
                <Td numeric>
                  {w.missed
                    ? "Did not play"
                    : w.actual != null
                      ? w.actual.toFixed(1)
                      : w.projected != null && w.projected > 0
                        ? "No score on file"
                        : "Not projected to play"}
                </Td>
                <Td numeric>
                  {w.projected != null && w.actual != null
                    ? `${w.actual - w.projected >= 0 ? "+" : ""}${(w.actual - w.projected).toFixed(1)}`
                    : "-"}
                </Td>
              </tr>
            )),
          )}
        </DataTable>
      }
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full"
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
      >
        {rows.map((s, idx) => {
          const y = idx * ROW_H + 30;
          const series = seriesFor(players.indexOf(s));
          const weeks = comparable(s.reliability!.weeks);
          const scaleX = (d: number) => W / 2 + (d / bound) * (W / 2 - PAD_X);
          return (
            <g key={s.player.slug}>
              <text x={PAD_X} y={y - 14} fill="rgb(var(--c-ink-muted))" fontSize="10" fontWeight="600">
                {s.player.name}
              </text>
              <line
                x1={PAD_X}
                x2={W - PAD_X}
                y1={y}
                y2={y}
                stroke="rgb(var(--c-ink-subtle))"
                strokeWidth="1"
              />
              <line x1={W / 2} x2={W / 2} y1={y - 10} y2={y + 10} stroke="rgb(var(--c-ink-subtle))" strokeWidth="1" />
              {weeks.map((w) => {
                const d = (w.actual as number) - (w.projected as number);
                return (
                  <path
                    key={w.week}
                    d={markerPath(series.marker, scaleX(d), y, 4)}
                    fill={series.color}
                  />
                );
              })}
            </g>
          );
        })}
        <text x={PAD_X} y={H - 4} fill="rgb(var(--c-ink-subtle))" fontSize="9">
          {`-${bound.toFixed(0)} pts`}
        </text>
        <text x={W / 2} y={H - 4} textAnchor="middle" fill="rgb(var(--c-ink-subtle))" fontSize="9">
          met projection
        </text>
        <text x={W - PAD_X} y={H - 4} textAnchor="end" fill="rgb(var(--c-ink-subtle))" fontSize="9">
          {`+${bound.toFixed(0)} pts`}
        </text>
      </svg>
    </ChartFigure>
  );
}

/* ------------------------------------------------------------------ */
/* Boom, met, bust                                                     */
/* ------------------------------------------------------------------ */

type Split = { boom: number; met: number; bust: number; missed: number; total: number };

function splitOf(weeks: ReliabilityWeek[]): Split {
  let boom = 0;
  let met = 0;
  let bust = 0;
  let missed = 0;
  for (const w of weeks) {
    if (w.projected == null || w.projected <= 0) continue;
    if (w.missed) {
      missed += 1;
      continue;
    }
    if (w.actual == null) continue;
    const ratio = w.actual / w.projected;
    if (ratio >= BOOM) boom += 1;
    else if (ratio <= BUST) bust += 1;
    else met += 1;
  }
  return { boom, met, bust, missed, total: boom + met + bust + missed };
}

const BANDS = [
  { key: "boom", label: "Boom", fill: "bg-ink text-ground", hint: "25% or more above projection" },
  { key: "met", label: "About right", fill: "bg-wash text-ink", hint: "within 25% of projection" },
  { key: "bust", label: "Bust", fill: "bg-ink-subtle text-ground", hint: "25% or more below projection" },
  { key: "missed", label: "Did not play", fill: "bg-flare text-on-flare", hint: "projected for a finished week and sat out" },
] as const;

function BoomBustBars({ players }: { players: Side[] }) {
  const rows = players
    .map((s) => ({ side: s, split: splitOf(s.reliability?.weeks ?? []) }))
    .filter((r) => r.split.total > 0);
  if (rows.length === 0) return null;
  const season = chartSeasonOf(players);

  const summary = rows
    .map(
      (r) =>
        `${r.side.player.name}: ${r.split.boom} boom, ${r.split.met} about right, ${r.split.bust} bust, ${r.split.missed} did not play, out of ${r.split.total} projected weeks so far`,
    )
    .join(". ");

  return (
    <ChartFigure
      title="Boom, bust, or about right"
      description={`Every projected week${season ? ` of the ${season} season` : ""} played so far, sorted by how the real game compared. Weeks still to come are left out. Two players with the same average can live in completely different bars.`}
      summary={`${summary}.`}
      table={
        <DataTable
          caption="Weekly outcome distribution"
          head={
            <>
              <Th>Player</Th>
              {BANDS.map((band) => (
                <Th key={band.key} numeric>
                  {band.label}
                </Th>
              ))}
              <Th numeric>Weeks</Th>
            </>
          }
        >
          {rows.map((r) => (
            <tr key={r.side.player.slug}>
              <Td>{r.side.player.name}</Td>
              {BANDS.map((band) => (
                <Td key={band.key} numeric>
                  {r.split[band.key]}
                </Td>
              ))}
              <Td numeric>{r.split.total}</Td>
            </tr>
          ))}
        </DataTable>
      }
    >
      <ul role="list" className="space-y-3">
        {rows.map((r) => (
          <li key={r.side.player.slug}>
            <p className="text-xs font-semibold text-ink">{r.side.player.name}</p>
            <div
              aria-hidden="true"
              className="mt-1 flex h-6 w-full overflow-hidden border border-line"
            >
              {BANDS.map((band) => {
                const count = r.split[band.key];
                if (count === 0) return null;
                return (
                  <span
                    key={band.key}
                    // Each band is a flat token fill with its own text pair.
                    className={`flex items-center justify-center text-xs font-bold ${band.fill}`}
                    style={{ width: `${(count / r.split.total) * 100}%` }}
                  >
                    {count}
                  </span>
                );
              })}
            </div>
            <p className="mt-1 text-xs text-ink-subtle">
              {BANDS.filter((band) => r.split[band.key] > 0)
                .map((band) => `${band.label} ${r.split[band.key]}`)
                .join(", ")}
            </p>
          </li>
        ))}
      </ul>

      <ul role="list" className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-subtle">
        {BANDS.map((band) => (
          <li key={band.key} className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={`inline-block h-2.5 w-2.5 border border-line ${band.fill}`}
            />
            {band.label}: {band.hint}
          </li>
        ))}
      </ul>
    </ChartFigure>
  );
}
