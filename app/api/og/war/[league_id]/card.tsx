/**
 * Pure helpers and branded image fragments for the Positional WAR OG card.
 *
 * Lives outside route.tsx on purpose: Next's App Router route type-checking
 * rejects a route.ts/route.tsx file that exports anything besides the known
 * route config symbols (GET, runtime, dynamic, etc.), so every function this
 * module exports for app/api/og/war/[league_id]/route.test.ts to exercise
 * directly has to live in a sibling file instead.
 */

import { OG_COLORS, OG_DISPLAY_STYLE } from "@/lib/og/brand";
import { OFFENSE_POSITIONS, isDefender } from "@/lib/site";
import { positionNoun } from "@/lib/site";
import { ImageResponse } from "next/og";
import { POSITION_SERIES, markerPath } from "@/components/chart-kit";
// The scarcest/deepest selection is shared with the rail summary card (E6),
// not reimplemented here: docs/league-pulse/league-pulse-positional-war-plan.md 15.5.2
// says the card's headline must use the same deterministic template the rail
// summary uses, and importing this rather than duplicating the tie-break
// logic (max war_rank_1, ties by min cliff_rank, a tertiary position-order
// tiebreak for full determinism) is what makes that guarantee real. See
// components/chart-kit.tsx's own header comment for the precedent: shared
// furniture that both a page and an OG route import lives outside app/, and
// this pure selection module has no React/JSX dependency, so it is safe to
// import into a route file the same way.
import { selectScarcestAndDeepest } from "@/components/league-war/selection";
import type { ChartGeometry } from "@/lib/positional-war/chart-geometry";
import type { PositionCurve, PulsePosition, WarCurvePoint } from "@/lib/positional-war/types";
import { OG_FONT_FAMILY, OG_FONTS } from "@/lib/og/assets";

export const SIZE = { width: 1200, height: 630 } as const;
export const CHART = { width: 1040, height: 380 } as const;

// FF Beacon brand colors per CLAUDE.md / plan.md. NEVER reference DPC's
// gold or violet on #0c0c18. Copied verbatim from
// app/api/og/league/[league_id]/route.tsx, not retyped, so the two routes
// can never drift apart on brand.
const BG = OG_COLORS.ground;
const BG_BASE = OG_COLORS.ground;
const INK = OG_COLORS.ink;
const INK_MUTED = OG_COLORS.muted;
const INK_SUBTLE = OG_COLORS.muted;
const VIOLET_INK = OG_COLORS.violetInk;
const LAMP = OG_COLORS.lamp;
const LINE = OG_COLORS.ink;

/**
 * Exported so route.test.ts can assert the brand safety rule (E5-3, no gold
 * hex, no #0c0c18) against the constants actually in force here, rather than
 * a second hardcoded copy of the palette living only in the test.
 */
export const BRAND = { BG, BG_BASE, INK, INK_MUTED, INK_SUBTLE, VIOLET_INK, LAMP, LINE };

/** Matches the league route's own validation (E5-5). */
export function isValidLeagueId(id: string | null | undefined): id is string {
  return typeof id === "string" && id.length > 0 && id.length <= 64;
}

type CacheRow = {
  position: string;
  structural_demand: number;
  war_rank_1: number | null;
  war_at_demand: number | null;
  cliff_rank: number | null;
  curve: unknown;
};

// Pinned to the six offensive positions (plan R-10): the card draws the
// offense curve only. PulsePosition now also covers DL, LB and DB, and admitting
// cache rows by it would draw nine lines on a card sized for six.
const PULSE_POSITION_SET = new Set<string>(OFFENSE_POSITIONS);

function isPulsePosition(value: string): value is PulsePosition {
  return PULSE_POSITION_SET.has(value);
}

/**
 * True when this league also has a defensive curve (plan R-10, IDP-309). The
 * card stays pinned to offense and carries one line pointing at the page,
 * rather than drawing nine lines on a card sized for six.
 */
export function hasDefensiveCurve(rows: CacheRow[]): boolean {
  return rows.some(
    (row) => isDefender(row.position) && Array.isArray(row.curve) && row.curve.length > 0,
  );
}

/** The one line the card prints when a defensive curve exists. */
export const DEFENSIVE_CURVE_NOTE = "The defensive curve is on the league page.";

/**
 * Maps league_positional_war_cache rows to PositionCurve[], the same shape
 * buildChartGeometry() and the on-page chart both consume. Only the fields
 * the card and the geometry actually read are fetched; the rest of
 * PositionCurve's shape (replacementPoints, avgSeatedPoints, deficit,
 * shallowPool, weeklyDiagnostics) is unused here and filled with inert
 * defaults rather than queried.
 */
export function toPositionCurves(rows: CacheRow[]): PositionCurve[] {
  return rows
    .filter((row) => isPulsePosition(row.position))
    .map((row) => ({
      position: row.position as PulsePosition,
      structuralDemand: row.structural_demand,
      replacementPoints: null,
      avgSeatedPoints: null,
      deficit: null,
      shallowPool: false,
      warRank1: row.war_rank_1,
      warAtDemand: row.war_at_demand,
      cliffRank: row.cliff_rank,
      curve: Array.isArray(row.curve) ? (row.curve as WarCurvePoint[]) : [],
      weeklyDiagnostics: [],
    }));
}

/** The spoken and written name of a position. "DEF" alone reads as an abbreviation. */
function positionLongName(position: string): string {
  const noun = positionNoun(position);
  return noun.charAt(0).toUpperCase() + noun.slice(1);
}

/**
 * The card's one-sentence headline: "<Position> is the hardest position to
 * replace in this league." Uses selectScarcestAndDeepest() (imported, not
 * reimplemented) so this can never name a different position than the rail
 * summary card or the chart's own spoken summary would for the same league.
 * Returns null when nothing is plottable yet, matching
 * selectScarcestAndDeepest's own "nothing to say" case.
 */
export function buildHeadline(curves: PositionCurve[]): string | null {
  const { scarcest } = selectScarcestAndDeepest(curves);
  if (!scarcest) return null;
  // Wording matches components/league-war/summary.ts buildChartSummary, so the
  // card and the page it links to say the same thing about the same league.
  return `${positionLongName(scarcest.position)} is the hardest position to replace in this league.`;
}

export type LegendRow = { position: PulsePosition; label: string; color: string };

/**
 * One legend chip per plotted position, in canonical QB/RB/WR/TE/K/DEF order
 * regardless of the order rows came back from the database, so the card is
 * deterministic across requests for the same league.
 */
export function buildLegendRows(curves: PositionCurve[]): LegendRow[] {
  const byPosition = new Map(curves.map((c) => [c.position, c]));
  const rows: LegendRow[] = [];
  for (const position of OFFENSE_POSITIONS) {
    const curve = byPosition.get(position);
    if (!curve || curve.curve.length === 0) continue;
    const warLabel = curve.warAtDemand != null ? curve.warAtDemand.toFixed(2) : "-";
    rows.push({
      position,
      label: `${position} ${warLabel} (${curve.structuralDemand} start)`,
      color: POSITION_SERIES[position].imageColor ?? POSITION_SERIES[position].color,
    });
  }
  return rows;
}

/**
 * Builds the SVG document string for the curve, reading every x, y, and path
 * off buildChartGeometry()'s output rather than recomputing anything (E5-2).
 * Uses the same POSITION_SERIES palette and markerPath() the on-page chart
 * uses, so the two can never draw a position in different colors or shapes.
 */
export function buildWarSvg(
  curves: PositionCurve[],
  geometry: ChartGeometry,
  width: number,
  height: number,
): string {
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
  ];

  // A quiet baseline under the plot area, so the curve reads against
  // something even when the y-domain sits above zero.
  parts.push(
    `<line x1="${geometry.plot.left}" y1="${geometry.plot.bottom}" x2="${geometry.plot.right}" y2="${geometry.plot.bottom}" stroke="${LINE}" stroke-width="1" />`,
  );

  for (const series of geometry.series) {
    const style = POSITION_SERIES[series.position];
    const dashAttr = style.dash ? ` stroke-dasharray="${style.dash}"` : "";
    parts.push(
      `<path d="${series.d}" fill="none" stroke="${style.imageColor ?? style.color}" stroke-width="3"${dashAttr} stroke-linecap="round" stroke-linejoin="round" />`,
    );
    if (series.markerAt) {
      const markerD = markerPath(style.marker, series.markerAt.x, series.markerAt.y, 7);
      parts.push(`<path d="${markerD}" fill="${style.imageColor ?? style.color}" />`);
    }
  }

  parts.push("</svg>");
  return parts.join("");
}

export function svgToDataUri(svg: string): string {
  const b64 = Buffer.from(svg, "utf-8").toString("base64");
  return `data:image/svg+xml;base64,${b64}`;
}

export function clip(s: string, n: number): string {
  if (s.length <= n) return s;
  return s.slice(0, n - 1) + "...";
}

/** No cached curve for this league yet (E5-6). Always 200: this is a normal,
 * temporary state, not a fault. Cached briefly, and the route passes
 * "no-store" when the curve could not be read. */
export function notReadyImage(
  leagueName: string,
  season: number,
  cacheControl = "public, max-age=60, s-maxage=300",
): Response {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: BG,
          color: INK,
          fontFamily: OG_FONT_FAMILY,
        }}
      >
        <p style={{ ...OG_DISPLAY_STYLE, fontSize: 64, margin: 0 }}>FF Beacon</p>
        <p style={{ fontSize: 20, color: INK_MUTED, marginTop: 12 }}>
          {clip(leagueName, 60)}, {season}
        </p>
        <p style={{ fontSize: 24, color: INK_MUTED, marginTop: 16 }}>
          Positional WAR is still calculating.
        </p>
      </div>
    ),
    // A header-less next/og response is cached as immutable for a year.
    { ...SIZE, fonts: OG_FONTS, status: 200, headers: { "Cache-Control": cacheControl } },
  );
}

/** Matches the shape of the other three OG routes' notFoundImage helper. */
export function notFoundImage(reason: string): Response {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: BG,
          color: INK,
          fontFamily: OG_FONT_FAMILY,
        }}
      >
        <p style={{ ...OG_DISPLAY_STYLE, fontSize: 64, margin: 0 }}>FF Beacon</p>
        <p style={{ fontSize: 24, color: INK_MUTED, marginTop: 16 }}>{reason}</p>
      </div>
    ),
    // A header-less next/og response is cached as immutable for a year.
    { ...SIZE, fonts: OG_FONTS, status: 404, headers: { "Cache-Control": "public, max-age=60, s-maxage=300" } },
  );
}
