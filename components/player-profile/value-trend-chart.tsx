"use client";

/**
 * Value trend chart. A hand-rolled, dependency-free SVG line/area chart of a
 * player's market value over the last ~30 days (or whatever history exists for
 * the resolved source + format). The line is a solid ink stroke with the
 * 30-day band as a dashed outline; hovering or moving a pointer reveals the
 * nearest day's value. The
 * chart is exposed to assistive tech as role="img" with a summary plus a
 * visually hidden data table, so no information is vision-only.
 */

import { useRef, useState } from "react";
import { SITE_TIME_ZONE } from "@/lib/datetime";
import type { ValueBand, ValuePoint } from "@/lib/player-profile";

const W = 320;
const H = 128;
const PAD = { t: 12, r: 12, b: 20, l: 12 };
const INNER_W = W - PAD.l - PAD.r;
const INNER_H = H - PAD.t - PAD.b;

function shortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: SITE_TIME_ZONE,
  }).format(d);
}

export function ValueTrendChart({
  points,
  sourceDisplay,
  formatDisplay,
  windowed,
  bands = [],
  bandWindowDays = 30,
}: {
  points: ValuePoint[];
  sourceDisplay: string | null;
  formatDisplay: string;
  windowed: boolean;
  /**
   * The 30-day Market Signals band per day (lib/player-profile.ts
   * valueBandsFor), drawn translucent under the line. Empty draws nothing.
   */
  bands?: ValueBand[];
  /** The window the bands were computed over, for their label. */
  bandWindowDays?: number;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [active, setActive] = useState<number | null>(null);

  if (points.length < 2) {
    return (
      <p className="py-6 text-sm text-ink-muted">
        Not enough value history yet to chart. Check back as more daily values are captured for{" "}
        {formatDisplay}.
      </p>
    );
  }

  // The band for each plotted point, by its UTC day, so band and line share
  // one x scale.
  const bandByDay = new Map(bands.map((b) => [b.day, b]));
  const pointBands = points.map((p) => bandByDay.get(p.t.slice(0, 10)) ?? null);
  const values = points.map((p) => p.value);
  const bandValues = pointBands.flatMap((b) => (b ? [b.upper, b.lower] : []));
  let min = Math.min(...values, ...bandValues);
  let max = Math.max(...values, ...bandValues);
  if (min === max) {
    // Flat series: pad so the line sits mid-height instead of on an edge.
    min -= 1;
    max += 1;
  }
  const n = points.length;
  const x = (i: number) => PAD.l + (i / (n - 1)) * INNER_W;
  const y = (v: number) => PAD.t + INNER_H - ((v - min) / (max - min)) * INNER_H;

  const linePath = points.map((p, i) => `${i === 0 ? "M" : "L"} ${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join(" ");

  const bandIdx = pointBands.map((b, i) => (b ? i : -1)).filter((i) => i >= 0);
  const bandPath =
    bandIdx.length >= 2
      ? [
          ...bandIdx.map((i, k) => `${k === 0 ? "M" : "L"} ${x(i).toFixed(1)} ${y(pointBands[i]!.upper).toFixed(1)}`),
          ...bandIdx
            .slice()
            .reverse()
            .map((i) => `L ${x(i).toFixed(1)} ${y(pointBands[i]!.lower).toFixed(1)}`),
          "Z",
        ].join(" ")
      : null;

  const first = points[0];
  const last = points[n - 1];
  const net = last.value - first.value;
  const netPct = first.value !== 0 ? (net / first.value) * 100 : 0;
  const rangeLabel = `${shortDate(first.t)} to ${shortDate(last.t)}`;

  const summary = `Market value trend, ${formatDisplay}${
    sourceDisplay ? `, ${sourceDisplay}` : ""
  }: ${rangeLabel}. From ${Math.round(first.value).toLocaleString()} to ${Math.round(
    last.value,
  ).toLocaleString()}, a net change of ${net >= 0 ? "+" : ""}${Math.round(net).toLocaleString()} (${
    netPct >= 0 ? "+" : ""
  }${netPct.toFixed(1)}%).`;

  const handleMove = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width === 0) return;
    const frac = (clientX - rect.left) / rect.width;
    const idx = Math.round(frac * (n - 1));
    setActive(Math.max(0, Math.min(n - 1, idx)));
  };

  const activePoint = active != null ? points[active] : null;
  const activeLeftPct = active != null ? (x(active) / W) * 100 : 0;

  return (
    <figure className="m-0">
      <div className="relative">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full touch-none"
          role="img"
          aria-label={summary}
          preserveAspectRatio="none"
          onPointerMove={(e) => handleMove(e.clientX)}
          onPointerDown={(e) => handleMove(e.clientX)}
          onPointerLeave={() => setActive(null)}
        >
          {/* Baseline + mid gridline for reference. */}
          <line
            x1={PAD.l}
            y1={PAD.t + INNER_H}
            x2={W - PAD.r}
            y2={PAD.t + INNER_H}
            stroke="rgb(var(--c-ink))"
            strokeWidth="1"
          />
          <line
            x1={PAD.l}
            y1={PAD.t + INNER_H / 2}
            x2={W - PAD.r}
            y2={PAD.t + INNER_H / 2}
            stroke="rgb(var(--c-ink-subtle))"
            strokeWidth="1"
            strokeDasharray="3 4"
          />

          {/* The band is a dashed outline of the 30-day range, no fill. */}
          {bandPath && (
            <path
              d={bandPath}
              fill="none"
              stroke="rgb(var(--c-ink-muted))"
              strokeWidth="1"
              strokeDasharray="4 3"
              vectorEffect="non-scaling-stroke"
            />
          )}
          <path
            d={linePath}
            fill="none"
            stroke="rgb(var(--c-ink))"
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />

          {/* Latest-point marker. */}
          <circle cx={x(n - 1)} cy={y(last.value)} r="3.5" fill="rgb(var(--c-ink))" />

          {/* Hover guide + dot. */}
          {activePoint && active != null && (
            <g>
              <line
                x1={x(active)}
                y1={PAD.t}
                x2={x(active)}
                y2={PAD.t + INNER_H}
                stroke="rgb(var(--c-ink))"
                strokeWidth="1"
              />
              <circle cx={x(active)} cy={y(activePoint.value)} r="4" fill="rgb(var(--c-ink))" stroke="rgb(var(--c-ground))" strokeWidth="1.5" />
            </g>
          )}
        </svg>

        {activePoint && (
          <div
            className="pointer-events-none absolute top-1 -translate-x-1/2 border border-line bg-ground px-2 py-1 text-center"
            style={{ left: `${Math.max(14, Math.min(86, activeLeftPct))}%` }}
          >
            <p className="font-mono text-sm font-bold tabular-nums text-ink">
              {Math.round(activePoint.value).toLocaleString()}
            </p>
            <p className="text-xs text-ink-subtle">{shortDate(activePoint.t)}</p>
          </div>
        )}
      </div>

      <figcaption className="mt-2 flex items-center justify-between text-xs text-ink-muted">
        <span>{rangeLabel}</span>
        <span
          className={`ss-fig font-semibold ${
            net > 0 ? "ss-up" : net < 0 ? "ss-down" : "text-ink-muted"
          }`}
        >
          {net >= 0 ? "+" : ""}
          {Math.round(net).toLocaleString()} ({netPct >= 0 ? "+" : ""}
          {netPct.toFixed(1)}%)
        </span>
      </figcaption>
      {bandPath && (
        <p className="mt-1 flex items-center gap-2 text-xs text-ink-subtle">
          <span aria-hidden="true" className="inline-block w-4 border-t border-dashed border-ink-muted" />
          {bandWindowDays}-day band
        </p>
      )}
      {!windowed && (
        <p className="mt-1 text-xs text-ink-subtle">
          Showing all available history (under 30 days captured).
        </p>
      )}

      {/* Screen-reader data table: the same series, non-visually. */}
      {/* The wrapper is what hides this: a table ignores the 1 px width of
          sr-only and would widen the page. */}
      <div className="sr-only">
      <table>
        <caption>{summary}</caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Value</th>
            {bandPath && <th scope="col">{bandWindowDays}-day band low</th>}
            {bandPath && <th scope="col">{bandWindowDays}-day band high</th>}
          </tr>
        </thead>
        <tbody>
          {points.map((p, i) => (
            <tr key={p.t}>
              <td>{shortDate(p.t)}</td>
              <td>{Math.round(p.value).toLocaleString()}</td>
              {bandPath && <td>{pointBands[i] ? Math.round(pointBands[i]!.lower).toLocaleString() : "None"}</td>}
              {bandPath && <td>{pointBands[i] ? Math.round(pointBands[i]!.upper).toLocaleString() : "None"}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </figure>
  );
}
