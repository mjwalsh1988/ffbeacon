import { OG_COLORS } from "@/lib/og/brand";
import { ImageResponse } from "next/og";
import { createAdminClient } from "@/lib/supabase/server";
import { buildChartGeometry, WAR_CHART_MAX_RANK } from "@/lib/positional-war/chart-geometry";
import {
  BRAND,
  SIZE,
  CHART,
  toPositionCurves,
  buildLegendRows,
  hasDefensiveCurve,
  DEFENSIVE_CURVE_NOTE,
  buildWarSvg,
  svgToDataUri,
  buildHeadline,
  clip,
  notReadyImage,
  notFoundImage,
} from "./card";
import { OG_FONT_FAMILY, OG_FONTS } from "@/lib/og/assets";
import { OgBrandMark, OG_DISPLAY_STYLE, OG_MONO_STYLE } from "@/lib/og/brand";
import {
  isLeagueIdSegment,
  redirectToCanonical,
  refuseOverPictureLimit,
} from "@/lib/og/picture-request";

export const runtime = "nodejs";

/**
 * The card's vertical budget, top to bottom, in px. Each block below sets the
 * same numbers in its style and never shrinks.
 */
const PAD_TOP = 40;
const PAD_BOTTOM = 28;
const BRAND_HEIGHT = 28;
/** 10 above, one 17 px line at 1.25. */
const META_HEIGHT = 10 + 22;
/** 10 above, one 56 px display line at line-height 1. */
const TITLE_HEIGHT = 10 + 56;
const CHART_GAP = 10;
const LEGEND_GAP = 10;
/** A 20 px legend line and the 6 under it. */
const LEGEND_LINE_HEIGHT = 26;
/** Chips are a fixed 256 wide with 16 after, so four fill the 1104 px column and a fifth wraps. */
const LEGEND_PER_LINE = 4;
const LEGEND_CHIP_WIDTH = 256;
/** 8 above, a 36 px bar. */
const HEADLINE_HEIGHT = 8 + 36;
/** 6 above, one 16 px line at 1.25. */
const NOTE_HEIGHT = 6 + 20;
/** Everything but the chart, the legend lines and the optional note, with 4 px to spare. */
const FIXED_HEIGHT =
  PAD_TOP + BRAND_HEIGHT + META_HEIGHT + TITLE_HEIGHT + CHART_GAP + LEGEND_GAP + HEADLINE_HEIGHT + PAD_BOTTOM + 4;
/** Longest takeaway the lamp bar holds on one line at 28 px. */
const HEADLINE_MAX_CHARS = 84;

/**
 * GET /api/og/war/[league_id]
 *
 * 1200x630 OG image for Positional WAR: which positions are scarce in this
 * league, and the shape of the curve that answers it.
 *
 * DRAWING A LINE CHART INSIDE SATORI. next/og renders through Satori, which
 * supports flexbox and a subset of CSS but does not reliably render
 * arbitrary SVG <path> children across versions. Betting the image on that
 * would be a silent regression waiting for a dependency bump. The safe
 * construction, and the one built here: build the SVG document as a string,
 * server side, using buildChartGeometry() (the SAME geometry the on-page
 * chart at components/league-war/positional-war-chart.tsx uses), base64 it,
 * and render it as <img src="data:image/svg+xml;base64,..."> at 1040x380.
 * Satori handles an <img> with a data URI natively. Everything else on the
 * card (wordmark, meta line, legend, headline, footer) is plain flexbox
 * divs, matching the other three OG routes. See card.tsx for the SVG
 * builder and every other pure helper below; a route.ts/route.tsx file can
 * only export the known route config symbols (GET, runtime, etc.), so the
 * testable pieces live in that sibling module instead.
 *
 * THE GEOMETRY IS NEVER RECOMPUTED HERE. Every x, y, and path comes straight
 * out of buildChartGeometry()'s output (E5-2). That is what makes it
 * impossible for this card to disagree with the on-page chart about the same
 * league, the same discipline the Schedules page follows when it reads
 * projections from a cache instead of recomputing them.
 *
 * PARAMETERS. The route accepts only the league id. Positional WAR does not
 * vary by value source or format (CLAUDE.md, "Positional WAR"), so any query
 * string, ?source= included, is redirected to the bare path (E5-4). The axis
 * is always "depth": a shared card has no reader who chose the other mode.
 *
 * Cached for 1 hour at the CDN edge via cache-control headers, matching the
 * other three OG routes exactly.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ league_id: string }> },
) {
  const { league_id: sleeperLeagueId } = await params;

  if (!isLeagueIdSegment(sleeperLeagueId)) {
    return new Response("Invalid league id", { status: 400 });
  }

  const elsewhere = redirectToCanonical(request, "");
  if (elsewhere) return elsewhere;
  const refused = await refuseOverPictureLimit(request);
  if (refused) return refused;

  const supabase = createAdminClient();
  const { data: league, error: leagueError } = await supabase
    .from("leagues")
    .select("id, name, season, total_rosters")
    .eq("sleeper_league_id", sleeperLeagueId)
    .maybeSingle();
  // A failed read is not a missing league: nothing may keep this answer.
  if (leagueError) {
    console.error("[og/war] league read failed", leagueError.message);
    return notFoundImage("This league could not be loaded. Try again shortly.", 503);
  }
  if (!league) {
    return notFoundImage("League not found");
  }

  const { data: cacheRows, error: cacheError } = await supabase
    .from("league_positional_war_cache")
    .select("position, structural_demand, war_rank_1, war_at_demand, cliff_rank, curve")
    .eq("league_id", league.id)
    .eq("season", league.season);
  // A failed read is not a curve still to come: nothing may keep this picture.
  if (cacheError) {
    console.error("[og/war] curve read failed", cacheError.message);
    return notFoundImage("This league could not be loaded. Try again shortly.", 503);
  }

  const curves = toPositionCurves(cacheRows ?? []);
  // `every` rather than `length === 0`, matching the panel and the rail: rows
  // that exist but hold no plotted players draw an empty axis frame with a
  // legend of nothing, which is a worse answer for a shared card than saying
  // the curve is not ready. An empty array satisfies `every`, so the original
  // no-rows case is unchanged.
  if (curves.every((c) => c.curve.length === 0)) {
    return notReadyImage(league.name, league.season);
  }

  const legendRows = buildLegendRows(curves);
  const headline = buildHeadline(curves) ?? "Positional WAR is still calculating.";
  const defensiveNote = hasDefensiveCurve(cacheRows ?? []) ? DEFENSIVE_CURVE_NOTE : null;

  // THE CHART TAKES WHAT THE REST LEAVES. Every other block has a fixed height
  // and never shrinks, so the chart height is the 630 px less all of them. Left
  // to flexbox, an overfull column squeezes each block and the text of one is
  // drawn over the next.
  const legendLines = Math.max(1, Math.ceil(legendRows.length / LEGEND_PER_LINE));
  const chartHeight = Math.min(
    CHART.height,
    SIZE.height -
      FIXED_HEIGHT -
      legendLines * LEGEND_LINE_HEIGHT -
      (defensiveNote ? NOTE_HEIGHT : 0),
  );

  const geometry = buildChartGeometry({
    curves,
    // The page's own default. A shared card that drew a different axis from
    // the page it links to would be a different chart of the same league.
    mode: "rank",
    // The same cap the dashboard uses. This is the "any shareable image" half
    // of applying the 36-rank limit consistently: without it the card would
    // draw seventy-odd ranks of flat tail the page does not show.
    maxRank: WAR_CHART_MAX_RANK,
    width: CHART.width,
    height: chartHeight,
    padding: { t: 16, r: 16, b: 16, l: 16 },
  });

  const svg = buildWarSvg(curves, geometry, CHART.width, chartHeight);
  const chartDataUri = svgToDataUri(svg);
  const { INK, INK_MUTED, INK_SUBTLE } = BRAND;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          background: OG_COLORS.ground,
          color: INK,
          fontFamily: OG_FONT_FAMILY,
          padding: `${PAD_TOP}px 48px ${PAD_BOTTOM}px 48px`,
          position: "relative",
        }}
      >
        {/* Ink rule along the top edge */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: 3,
            background: OG_COLORS.ink,
          }}
        />

        {/* Brand wordmark */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, height: BRAND_HEIGHT, flexShrink: 0 }}>
          <OgBrandMark size={BRAND_HEIGHT} />
        </div>

        {/* League meta line, matching the comma separator the other OG routes use */}
        <p style={{ fontSize: 17, lineHeight: 1.25, color: INK_MUTED, margin: "10px 0 0 0", flexShrink: 0 }}>
          {clip(league.name, 50)}, {league.season}
          {league.total_rosters != null ? `, ${league.total_rosters} teams` : ""}
        </p>

        {/* Card title */}
        <h1
          style={{
            ...OG_DISPLAY_STYLE,
            fontSize: 56,
            lineHeight: 1,
            height: 56,
            margin: "10px 0 0 0",
            flexShrink: 0,
          }}
        >
          Positional WAR
        </h1>

        {/* The curve */}
        <div
          style={{
            display: "flex",
            justifyContent: "center",
            marginTop: CHART_GAP,
            height: chartHeight,
            flexShrink: 0,
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={chartDataUri}
            width={CHART.width}
            height={chartHeight}
            alt=""
            style={{ width: CHART.width, height: chartHeight }}
          />
        </div>

        {/* Legend: one chip per plotted position, four to a line, so a
            three-position league (no K, no DEF, an IDP league) reflows cleanly. */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            marginTop: LEGEND_GAP,
            height: legendLines * LEGEND_LINE_HEIGHT,
            flexShrink: 0,
          }}
        >
          {legendRows.map((row) => (
            <div
              key={row.position}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                width: LEGEND_CHIP_WIDTH,
                height: 20,
                marginRight: 16,
                marginBottom: 6,
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  width: 10,
                  height: 10,
                  flexShrink: 0,
                  background: row.color,
                }}
              />
              <p style={{ ...OG_MONO_STYLE, fontSize: 16, lineHeight: 1.25, color: INK, margin: 0, whiteSpace: "nowrap" }}>
                {row.label}
              </p>
            </div>
          ))}
        </div>

        {/* Deterministic headline, matching the rail summary's template */}
        <p
          style={{
            ...OG_DISPLAY_STYLE,
            textTransform: "none",
            fontSize: 28,
            lineHeight: 1,
            height: 36,
            display: "flex",
            alignItems: "center",
            flexShrink: 0,
            whiteSpace: "nowrap",
            margin: "8px 0 0 0",
            alignSelf: "flex-start",
            background: OG_COLORS.lamp,
            color: OG_COLORS.onLamp,
            padding: "0 10px",
          }}
        >
          {clip(headline, HEADLINE_MAX_CHARS)}
        </p>
        {defensiveNote && (
          <p style={{ fontSize: 16, lineHeight: 1.25, height: 20, color: INK_MUTED, margin: "6px 0 0 0", flexShrink: 0 }}>
            {defensiveNote}
          </p>
        )}

        {/* Footer URL */}
        <p
          style={{
            position: "absolute",
            bottom: 24,
            right: 48,
            fontSize: 18,
            color: INK_SUBTLE,
            margin: 0,
          }}
        >
          ffbeacon.com
        </p>
      </div>
    ),
    {
      ...SIZE, fonts: OG_FONTS,
      headers: {
        "cache-control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
      },
    },
  );
}
