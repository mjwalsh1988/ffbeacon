/**
 * Shared chart furniture for the Beacon Breakdown.
 *
 * Hand-rolled SVG, no charting dependency, matching components/player-profile/
 * value-trend-chart.tsx. The project has never carried a chart library and does
 * not need one for a line, a strip, or a bar.
 *
 * Every chart is wrapped in ChartFigure, which enforces three things a screen
 * reader needs and a raw <svg> does not give you:
 *
 *   1. A spoken summary that states the CONCLUSION, not the shape. "Player A
 *      projects for 141 points to Player B's 118" is useful; "line chart with
 *      two series" is not.
 *   2. A real data table, always in the DOM, inside a <details> anyone can open.
 *      Sighted keyboard users get the numbers too, not just assistive tech.
 *   3. A visible caption, so the chart is never the only place the point is made.
 *
 * WHY THE SUMMARY IS A PARAGRAPH AND NOT role="img".
 *   The obvious build is a role="img" host carrying the summary as its
 *   aria-label. That is right for a pure <svg> and actively wrong for the rest of
 *   these charts, because role="img" makes every descendant presentational. Half
 *   the charts here are built from divs and list items with real text in them
 *   (the schedule strip's opponent codes, the boom/bust counts, the weekly start
 *   grid), and wrapping those in role="img" would delete all of it from the
 *   accessibility tree and leave one sentence in its place. So the summary is a
 *   visually hidden paragraph, the SVG-based charts mark their own <svg>
 *   aria-hidden, and the DOM-based ones keep every label they render.
 *
 * Nothing here encodes meaning in color alone. Series carry a distinguishing
 * dash pattern and a marker shape as well as a hue, and every legend entry names
 * its player in text.
 *
 * WHY THIS MODULE LIVES OUTSIDE app/tools/who-should-i-start.
 *   This started as furniture for one tool and lived at
 *   app/tools/who-should-i-start/chart-kit.tsx. League Pulse's Positional WAR
 *   chart needs the same accessibility contract (ChartFigure's summary/table/
 *   caption trio applies unchanged), and importing a component across an app
 *   route boundary is the wrong dependency direction: a route directory is not
 *   a module other routes should reach into. So the furniture moved to
 *   components/, which both features import from, and the original path became
 *   a pure re-export so the Beacon Breakdown tool did not have to change.
 */

import { OFFENSE_POSITIONS, type IdpPosition } from "@/lib/site";
import type { ReactNode } from "react";
import type { PulsePosition } from "@/lib/power-pulse/types";

/** Series colors are theme tokens as CSS variables, so a chart follows the edition. */
const INK = "rgb(var(--c-ink))";
const MUTED = "rgb(var(--c-ink-muted))";
const SUBTLE = "rgb(var(--c-ink-subtle))";
const VIOLET = "rgb(var(--c-violet-ink))";
const ACCENT = "rgb(var(--c-accent))";
const FLARE = "rgb(var(--c-flare-ink))";
const INK_SOFT = "rgb(var(--c-ink) / 0.75)";
const INK_FAINT = "rgb(var(--c-ink) / 0.55)";
const MUTED_SOFT = "rgb(var(--c-ink-muted) / 0.7)";
const VIOLET_SOFT = "rgb(var(--c-violet-ink) / 0.7)";
const FLARE_SOFT = "rgb(var(--c-flare-ink) / 0.7)";

/** Player A is solid with a circle marker (violet), player B dashed with a square (accent). */
export const SERIES_A = VIOLET;
export const SERIES_B = ACCENT;

export function ChartFigure({
  title,
  description,
  summary,
  table,
  tableLabel = "View the numbers behind this chart",
  titleLevel = 4,
  children,
}: {
  title: string;
  description?: string;
  /** A sentence stating what the chart shows. Read alongside the graphic. */
  summary: string;
  /** A real <table> of the plotted values. */
  table: ReactNode;
  tableLabel?: string;
  /**
   * Heading level for the figure's own title.
   *
   * Defaults to 4, which is right for the Beacon Breakdown, where every chart
   * sits under an h3 section heading. A caller placing this directly inside an
   * h2 Panel has to pass 3, or the document skips a level and a reader
   * navigating by heading hits an unexplained jump. Never hardcode this back.
   */
  titleLevel?: 3 | 4 | 5;
  children: ReactNode;
}) {
  const Title = (`h${titleLevel}` as const) as "h3" | "h4" | "h5";
  return (
    <figure className="border-t-3 border-line pt-3">
      <figcaption>
        <Title className="text-[17px] font-bold text-ink">{title}</Title>
        {description && (
          <p className="mt-0.5 text-[15px] leading-normal text-ink-muted">{description}</p>
        )}
      </figcaption>

      {/* The conclusion, in reading order, before the graphic it describes. */}
      <p className="sr-only">{summary}</p>

      <div className="mt-3">{children}</div>

      <details className="mt-3 group">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-[15px] font-bold text-ink underline underline-offset-2">
          {tableLabel}
        </summary>
        {/* Focusable and named: Chrome does not make a scroll container
            reachable by keyboard on its own, so without tabIndex the right-hand
            columns of a wide table are unreachable without a pointer. */}
        <div
          className="ss-scroll mt-2 overflow-x-auto"
          tabIndex={0}
          role="region"
          aria-label={`${title}, the numbers`}
        >
          {table}
        </div>
      </details>
    </figure>
  );
}

/** The two-player legend that sits above a chart. Names, not just colors. */
export function SeriesLegend({
  aName,
  bName,
}: {
  aName: string;
  bName: string;
}) {
  return (
    <ul role="list" className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] font-semibold">
      <li className="flex items-center gap-1.5 text-ink">
        <svg aria-hidden="true" width="18" height="8" viewBox="0 0 18 8" className="pointer-events-none">
          <line x1="0" y1="4" x2="18" y2="4" stroke={SERIES_A} strokeWidth="2" />
          <circle cx="9" cy="4" r="3" fill={SERIES_A} />
        </svg>
        {aName}
      </li>
      <li className="flex items-center gap-1.5 text-ink">
        <svg aria-hidden="true" width="18" height="8" viewBox="0 0 18 8" className="pointer-events-none">
          <line
            x1="0"
            y1="4"
            x2="18"
            y2="4"
            stroke={SERIES_B}
            strokeWidth="2"
            strokeDasharray="4 3"
          />
          <rect x="6" y="1" width="6" height="6" fill={SERIES_B} />
        </svg>
        {bName}
      </li>
    </ul>
  );
}

/** A compact table shell with the project's border and spacing conventions. */
export function DataTable({
  caption,
  head,
  children,
}: {
  caption: string;
  head: ReactNode;
  children: ReactNode;
}) {
  return (
    <table className="ss-table min-w-[18rem] text-left">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr>{head}</tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}

export function Th({ children, numeric }: { children: ReactNode; numeric?: boolean }) {
  return (
    <th scope="col" className={numeric ? "!text-right" : ""}>
      {children}
    </th>
  );
}

export function Td({ children, numeric }: { children: ReactNode; numeric?: boolean }) {
  return (
    <td className={numeric ? "ss-fig !text-right" : ""}>
      {children}
    </td>
  );
}

/** Build an SVG polyline path from already-scaled points. */
export function linePath(pts: { x: number; y: number }[]): string {
  if (pts.length === 0) return "";
  return pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" ");
}

/**
 * A linear scale with a tiny guard for flat series. A series where every value
 * is identical would otherwise divide by zero and collapse onto one edge.
 *
 * KEEP THE DOMAIN ASCENDING (min < max). The flat-series guard fires on any
 * span at or below zero, so a DESCENDING domain (makeScale(100, 0, ...)) is
 * read as a flat series and silently returns a constant, collapsing every
 * point onto the middle of the range. To draw an axis that runs backwards,
 * reverse the RANGE instead: makeScale(0, 100, right, left). That is already
 * how every y axis here is built, since SVG y grows downward.
 */
export function makeScale(min: number, max: number, from: number, to: number) {
  const span = max - min;
  if (span <= 0) {
    const mid = (from + to) / 2;
    return () => mid;
  }
  return (v: number) => from + ((v - min) / span) * (to - from);
}

/**
 * The empty state a chart renders instead of an axis with nothing on it. Says
 * what is missing and why, rather than showing a blank frame.
 */
export function ChartEmpty({ children }: { children: ReactNode }) {
  return (
    <p className="border-2 border-dashed border-line px-4 py-6 text-[15px] text-ink-muted">
      {children}
    </p>
  );
}

/* -----------------------------------------------------------------------
 * Six-series categorical palette (Positional WAR)
 * -------------------------------------------------------------------- */

/**
 * A series's full visual identity: a hue, a dash pattern, and a marker shape.
 * Color is never the only channel carrying identity. Remove color entirely
 * (grayscale, forced-colors mode, a printed page) and every series still reads
 * as distinct from its dash pattern and its marker.
 */
export type SeriesStyle = {
  /** Stroke/fill color as a token CSS variable, e.g. rgb(var(--c-ink)). */
  color: string;
  /** The same hue as a night-edition hex, for the share image (Satori reads no CSS variables). */
  imageColor?: string;
  /** SVG stroke-dasharray, or null for a solid line. */
  dash: string | null;
  marker:
    | "circle"
    | "square"
    | "diamond"
    | "triangle"
    | "cross"
    | "star"
    | "plus"
    | "hexagon"
    | "pentagon"
    | "triangle-down"
    | "hourglass";
};

/**
 * The Positional WAR palette. Colors are Signal Sheet tokens written as CSS
 * variables (rgb(var(--c-ink)) and friends), so a chart follows the reader's
 * edition. Color is the weakest channel here: every series also carries its own
 * dash pattern and marker shape (and the charts print direct labels or a
 * legend), so remove color entirely (grayscale, forced colors, a printed page)
 * and every series still reads as distinct. chart-kit.test.ts holds the
 * pairwise-distinct rule for color, dash and marker.
 *
 * `imageColor` is the same hue as a plain night-edition hex, for the one place
 * that cannot read CSS variables: the Satori-rendered share image, which draws
 * on the night ground. The on-page charts use `color`.
 */
export const POSITION_SERIES: Record<PulsePosition | IdpPosition, SeriesStyle> = {
  QB: { color: INK, imageColor: "#EDEEE9", dash: null, marker: "circle" },
  RB: { color: VIOLET, imageColor: "#B9A4FF", dash: "8 4", marker: "square" },
  WR: { color: ACCENT, imageColor: "#EEF23B", dash: "2 3", marker: "diamond" },
  TE: { color: FLARE, imageColor: "#FF8A73", dash: "6 2 2 2", marker: "triangle" },
  K: { color: MUTED, imageColor: "#C4C6BF", dash: "1 4", marker: "cross" },
  DEF: { color: SUBTLE, imageColor: "#A5A8A0", dash: "10 3 2 3 2 3", marker: "star" },
  // The three defensive curves draw on their OWN chart (plan R-10), so they
  // need to separate from each other first; they are also distinct from the
  // six above in color, dash and marker, which chart-kit.test.ts holds.
  DL: { color: INK_SOFT, imageColor: "#B2B3AF", dash: "4 2", marker: "pentagon" },
  LB: { color: VIOLET_SOFT, imageColor: "#9C8AD6", dash: "12 3", marker: "triangle-down" },
  DB: { color: FLARE_SOFT, imageColor: "#D97A66", dash: "3 2 8 2", marker: "hourglass" },
};

/**
 * Ordered eight-entry palette for an N-player comparison (Who Should I
 * Start's background tabs, two to eight players). Index by a player's slot
 * in the comparison's own side list (0-based), never by the player's NFL
 * position: this palette carries no positional meaning.
 *
 * The first six entries are POSITION_SERIES's own six styles, read out in
 * OFFENSE_POSITIONS order. Players seven and eight add a solid muted line with
 * a plus marker and a tight dotted ink line with a hexagon marker. Player 8's
 * dash ("1 3") is deliberately tighter than K's dotted line ("1 4") so the two
 * dotted series in an eight-up chart do not read as one dash style.
 */
export const PLAYER_SERIES: SeriesStyle[] = [
  // The six offensive styles only: this palette is for an N-player comparison
  // of offensive players, and spreading the widened PULSE_POSITIONS would
  // silently shift players seven and eight (plan hazard E).
  ...OFFENSE_POSITIONS.map((position) => POSITION_SERIES[position]),
  { color: MUTED_SOFT, imageColor: "#9A9C96", dash: null, marker: "plus" },
  { color: INK_FAINT, imageColor: "#CFD0CB", dash: "1 3", marker: "hexagon" },
];

/**
 * SVG path `d` for one marker shape, centered at (cx, cy) with characteristic
 * size r. Returns a closed, fillable path so the chart's <svg> and the OG
 * route's Satori-rendered <svg> draw the exact same shape from the exact same
 * data: no charting library, no Tailwind, plain geometry either side can read.
 */
export function markerPath(marker: SeriesStyle["marker"], cx: number, cy: number, r: number): string {
  switch (marker) {
    case "circle": {
      // Two half-circle arcs, a common trick for a circle as a filled path.
      return `M${(cx - r).toFixed(2)},${cy.toFixed(2)} a${r.toFixed(2)},${r.toFixed(2)} 0 1,0 ${(2 * r).toFixed(2)},0 a${r.toFixed(2)},${r.toFixed(2)} 0 1,0 ${(-2 * r).toFixed(2)},0 Z`;
    }
    case "square": {
      // Half-side chosen so the square's area roughly matches the circle's.
      const h = r * 0.886;
      return `M${(cx - h).toFixed(2)},${(cy - h).toFixed(2)} L${(cx + h).toFixed(2)},${(cy - h).toFixed(2)} L${(cx + h).toFixed(2)},${(cy + h).toFixed(2)} L${(cx - h).toFixed(2)},${(cy + h).toFixed(2)} Z`;
    }
    case "diamond": {
      const d = r * 1.2;
      return `M${cx.toFixed(2)},${(cy - d).toFixed(2)} L${(cx + d).toFixed(2)},${cy.toFixed(2)} L${cx.toFixed(2)},${(cy + d).toFixed(2)} L${(cx - d).toFixed(2)},${cy.toFixed(2)} Z`;
    }
    case "triangle": {
      const rad = r * 1.3;
      const x1 = cx + rad * Math.cos((-90 * Math.PI) / 180);
      const y1 = cy + rad * Math.sin((-90 * Math.PI) / 180);
      const x2 = cx + rad * Math.cos((30 * Math.PI) / 180);
      const y2 = cy + rad * Math.sin((30 * Math.PI) / 180);
      const x3 = cx + rad * Math.cos((150 * Math.PI) / 180);
      const y3 = cy + rad * Math.sin((150 * Math.PI) / 180);
      return `M${x1.toFixed(2)},${y1.toFixed(2)} L${x2.toFixed(2)},${y2.toFixed(2)} L${x3.toFixed(2)},${y3.toFixed(2)} Z`;
    }
    case "cross": {
      const outer = r * 1.15;
      const t = r * 0.4;
      const pts: [number, number][] = [
        [cx - t, cy - outer],
        [cx + t, cy - outer],
        [cx + t, cy - t],
        [cx + outer, cy - t],
        [cx + outer, cy + t],
        [cx + t, cy + t],
        [cx + t, cy + outer],
        [cx - t, cy + outer],
        [cx - t, cy + t],
        [cx - outer, cy + t],
        [cx - outer, cy - t],
        [cx - t, cy - t],
      ];
      return `M${pts.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" L")} Z`;
    }
    case "star": {
      const outerR = r * 1.35;
      const innerR = outerR * 0.5;
      const pts: [number, number][] = [];
      for (let i = 0; i < 10; i++) {
        const rad = i % 2 === 0 ? outerR : innerR;
        // Start pointing straight up, then step 36 degrees per point.
        const angle = (-90 + i * 36) * (Math.PI / 180);
        pts.push([cx + rad * Math.cos(angle), cy + rad * Math.sin(angle)]);
      }
      return `M${pts.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" L")} Z`;
    }
    case "plus": {
      // A slimmer, larger cross than "cross" draws above, so the two read as
      // distinct shapes rather than the same plus sign at two sizes.
      const outer = r * 1.3;
      const t = r * 0.22;
      const pts: [number, number][] = [
        [cx - t, cy - outer],
        [cx + t, cy - outer],
        [cx + t, cy - t],
        [cx + outer, cy - t],
        [cx + outer, cy + t],
        [cx + t, cy + t],
        [cx + t, cy + outer],
        [cx - t, cy + outer],
        [cx - t, cy + t],
        [cx - outer, cy + t],
        [cx - outer, cy - t],
        [cx - t, cy - t],
      ];
      return `M${pts.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" L")} Z`;
    }
    case "hexagon": {
      const rad = r * 1.15;
      const pts: [number, number][] = [];
      for (let i = 0; i < 6; i++) {
        // Start pointing straight up, then step 60 degrees per point.
        const angle = (-90 + i * 60) * (Math.PI / 180);
        pts.push([cx + rad * Math.cos(angle), cy + rad * Math.sin(angle)]);
      }
      return `M${pts.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" L")} Z`;
    }
    case "pentagon": {
      const rad = r * 1.15;
      const pts: [number, number][] = [];
      for (let i = 0; i < 5; i++) {
        const angle = (-90 + i * 72) * (Math.PI / 180);
        pts.push([cx + rad * Math.cos(angle), cy + rad * Math.sin(angle)]);
      }
      return `M${pts.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" L")} Z`;
    }
    case "triangle-down": {
      const h = r * 1.2;
      return `M${cx.toFixed(2)},${(cy + h).toFixed(2)} L${(cx + h).toFixed(2)},${(cy - h * 0.8).toFixed(2)} L${(cx - h).toFixed(2)},${(cy - h * 0.8).toFixed(2)} Z`;
    }
    case "hourglass": {
      // Two triangles meeting at the center, so it reads apart from the
      // diamond and both triangles at marker size.
      const s = r * 1.05;
      return `M${(cx - s).toFixed(2)},${(cy - s).toFixed(2)} L${(cx + s).toFixed(2)},${(cy - s).toFixed(2)} L${(cx - s).toFixed(2)},${(cy + s).toFixed(2)} L${(cx + s).toFixed(2)},${(cy + s).toFixed(2)} Z`;
    }
    default: {
      const exhaustive: never = marker;
      return exhaustive;
    }
  }
}
