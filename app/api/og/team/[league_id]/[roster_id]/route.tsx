import { OG_COLORS, OG_DISPLAY_STYLE, OG_MONO_STYLE } from "@/lib/og/brand";
import { ImageResponse } from "next/og";
import { createAdminClient } from "@/lib/supabase/server";
import { resolveLeagueContext } from "@/lib/league-format-resolution";
import {
  loadTeamShareCard,
  type ShareCardPick,
  type ShareCardPositionGroup,
} from "@/lib/league-share-card";
import type { SleeperLeague } from "@/lib/sleeper";
import {
  OG_FONTS,
  OG_FONT_FAMILY,
  OG_LOGO_DATA_URI,
  OG_WORDMARK,
} from "@/lib/og/assets";
import { clip, defenderFooterLine, displayName } from "@/lib/og/display-name";
import {
  isLeagueIdSegment,
  knownSourceParam,
  redirectToCanonical,
  refuseOverPictureLimit,
  wholeSegment,
} from "@/lib/og/picture-request";

export const runtime = "nodejs";

/** The same ceiling as the matchup picture. */
const MAX_ROSTER_ID = 64;

const SIZE = { width: 1200, height: 630 } as const;
const BG = OG_COLORS.ground;
const INK = OG_COLORS.ink;
const INK_MUTED = OG_COLORS.muted;
const INK_SUBTLE = OG_COLORS.muted;
const LINE = OG_COLORS.ink;

/**
 * Position label hues, kept inside ink, muted and violet text so the one lamp
 * highlight on the card stays the Total tile. Positions also differ by the
 * letters printed in each column header.
 */
const POSITION_COLOR: Record<string, string> = {
  QB: OG_COLORS.ink,
  RB: OG_COLORS.violetInk,
  WR: OG_COLORS.muted,
  TE: OG_COLORS.ink,
  K: OG_COLORS.muted,
  DEF: OG_COLORS.muted,
  DL: OG_COLORS.ink,
  LB: OG_COLORS.violetInk,
  DB: OG_COLORS.muted,
};

/**
 * The two roster marks, as inline SVG data URIs.
 *
 * They are the SAME lucide paths the site renders (Star and Scissors, v0.460),
 * copied here rather than imported, because Satori resolves `currentColor` from
 * nothing and a component's default attributes would arrive strokeless. The
 * colors come from the share palette: ink for strength, muted for caution.
 *
 * A data URI is decoded in-process, so neither of these costs a network fetch
 * at render time. Built once at module load, not per row.
 */
function iconDataUri(
  body: string,
  opts: { fill: string; stroke: string },
): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" ` +
    `fill="${opts.fill}" stroke="${opts.stroke}" stroke-width="2.5" ` +
    `stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf-8").toString("base64")}`;
}

const STAR_ICON = iconDataUri(
  '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>',
  { fill: OG_COLORS.ink, stroke: OG_COLORS.ink },
);

const SCISSORS_ICON = iconDataUri(
  '<circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12"/><path d="M20 4 8.12 15.88"/>' +
    '<circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/>',
  { fill: "none", stroke: OG_COLORS.muted },
);

/** Rendered size of a mark inside a roster row, and the room it needs. */
const ICON_PX = 13;

/**
 * Lines a column has room for at 630px tall. A column that needs more than
 * this spends its last line on "+N more" instead of a name, so nothing ever
 * runs past the bottom edge of the image.
 */
const MAX_LINES = 12;

/** Split a list into what fits and what gets counted in the "+N more" line. */
function fitRows<T>(rows: T[]): { visible: T[]; hidden: number } {
  if (rows.length <= MAX_LINES) return { visible: rows, hidden: 0 };
  const visible = rows.slice(0, MAX_LINES - 1);
  return { visible, hidden: rows.length - visible.length };
}

/**
 * GET /api/og/team/[league_id]/[roster_id]
 *
 * 1200x630 share image for one team, laid out like the expanded roster card on
 * the site: a header with the team's identity and value split, then horizontal
 * position groups (QB / RB / WR / TE) plus a picks column. Starters carry the
 * same ST marker the site uses, and picks keep their ownership attribution.
 *
 * Query params:
 *   ?source=<slug>  override the value source (defaults to the league's own)
 *   ?picks=off      price and rank the team on players only
 *
 * Format is always derived from the league's Sleeper settings, never from the
 * viewer's global format toggle (CLAUDE.md, League Pulse Format Resolution).
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ league_id: string; roster_id: string }> },
) {
  const { league_id: sleeperLeagueId, roster_id } = await params;
  const sleeperRosterId = wholeSegment(roster_id, MAX_ROSTER_ID);
  if (!isLeagueIdSegment(sleeperLeagueId) || sleeperRosterId === null) {
    return new Response("Invalid params", { status: 400 });
  }

  const query = new URL(request.url).searchParams;
  const sourceParam = await knownSourceParam(query.get("source"));
  const picksParam = query.get("picks") === "off" ? "off" : null;
  const canonical = new URLSearchParams();
  if (sourceParam) canonical.set("source", sourceParam);
  if (picksParam) canonical.set("picks", picksParam);
  const suffix = canonical.toString();
  const elsewhere = redirectToCanonical(request, suffix ? `?${suffix}` : "");
  if (elsewhere) return elsewhere;
  const refused = await refuseOverPictureLimit(request);
  if (refused) return refused;

  // A failed read answers 503 and is not stored, so a chat app does not keep an
  // error picture and the next request tries again.
  try {
    return await drawTeam(sleeperLeagueId, sleeperRosterId, sourceParam, picksParam);
  } catch (error) {
    console.error("[og/team] could not draw the picture", error);
    return notFoundImage("This team could not be loaded. Try again shortly.", 503);
  }
}

async function drawTeam(
  sleeperLeagueId: string,
  sleeperRosterId: number,
  sourceParam: string | null,
  picksParam: "off" | null,
): Promise<Response> {
  const supabase = createAdminClient();
  const { data: league, error: leagueError } = await supabase
    .from("leagues")
    .select("id, name, season, status, metadata")
    .eq("sleeper_league_id", sleeperLeagueId)
    .maybeSingle();
  if (leagueError) throw new Error(`league read failed: ${leagueError.message}`);
  if (!league) return notFoundImage("That league is not on FF Beacon yet");

  const sleeperLeague = (league.metadata ?? {}) as unknown as SleeperLeague;
  const context = await resolveLeagueContext(
    supabase,
    sleeperLeague,
    sourceParam,
  );

  if (context.coverage === "none") {
    return notFoundImage("No value data available for this league");
  }

  // Picks only carry value in dynasty, matching the toggle on the team page.
  const includePicks =
    context.derived.league_type === "dynasty" && picksParam !== "off";

  const team = await loadTeamShareCard(
    supabase,
    league.id,
    sleeperRosterId,
    context.formatConfigId,
    context.sourceSlug,
    league.season != null ? String(league.season) : null,
    league.status ?? null,
    includePicks,
    context.derived.league_type === "dynasty",
  );
  if (!team) return notFoundImage("Team not found");

  const columnCount = includePicks ? 5 : 4;
  const recordLabel = `${team.record.wins}-${team.record.losses}${
    team.record.ties > 0 ? `-${team.record.ties}` : ""
  }`;
  const ofCount = team.teamCount > 0 ? ` of ${team.teamCount}` : "";

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: OG_COLORS.ground,
        color: INK,
        fontFamily: OG_FONT_FAMILY,
        fontWeight: 500,
        padding: "36px 40px 28px 40px",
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

      {/* Brand + league */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 14,
        }}
      >
        {/* THE SAME MARK AND THE SAME WORDMARK AS THE MATCHUP CARD. These two
            images end up side by side in the same group chat, so a gradient
            square on one and the beacon on the other reads as two different
            products. */}
        <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={OG_LOGO_DATA_URI}
            alt=""
            width={30}
            height={30}
            style={{ width: 30, height: 30 }}
          />
          <p
            style={{
              ...OG_MONO_STYLE,
              fontSize: 23,
              margin: 0,
            }}
          >
            {OG_WORDMARK}
          </p>
        </div>
        <p style={{ fontSize: 15, color: INK_MUTED, margin: 0 }}>
          {clip(league.name, 42)}
          {league.season != null ? `, ${league.season}` : ""}
        </p>
      </div>

      {/* Identity + value split */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 16,
          paddingBottom: 16,
          borderBottom: `1px solid ${LINE}`,
        }}
      >
        {team.overallRank != null && (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              width: 62,
              height: 62,
            }}
          >
            <p
              style={{
                ...OG_MONO_STYLE,
                fontSize: 9,
                margin: 0,
                letterSpacing: 2,
                color: INK_SUBTLE,
              }}
            >
              RANK
            </p>
            <p
              style={{
                ...OG_DISPLAY_STYLE,
                fontSize: 44,
                lineHeight: 1,
                margin: 0,
                color: INK,
              }}
            >
              {team.overallRank}
            </p>
          </div>
        )}

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            flex: 1,
            minWidth: 0,
          }}
        >
          <p
            style={{
              ...OG_DISPLAY_STYLE,
              fontSize: 48,
              margin: 0,
            }}
          >
            {clip(team.teamName, 26)}
          </p>
          <p style={{ fontSize: 16, color: INK_MUTED, margin: "6px 0 0 0" }}>
            {team.ownerHandle ? `@${clip(team.ownerHandle, 20)}, ` : ""}
            {recordLabel}
            {team.overallRank != null
              ? `, ${ordinal(team.overallRank)}${ofCount}`
              : ""}
          </p>
        </div>

        <div style={{ display: "flex", gap: 10 }}>
          <ValueTile label="Total" value={team.totalValue} accent />
          <ValueTile label="Starters" value={team.starterValue} />
          <ValueTile label="Bench" value={team.benchValue} />
          {includePicks && <ValueTile label="Picks" value={team.picksValue} />}
        </div>
      </div>

      {/* Position groups, laid out the way the expanded roster card is */}
      <div style={{ display: "flex", gap: 10, marginTop: 14, flex: 1 }}>
        {team.positions.map((group) => (
          <PositionColumn
            key={group.position}
            group={group}
            teamCount={team.teamCount}
            width={`${100 / columnCount}%`}
          />
        ))}
        {includePicks && (
          <PicksColumn picks={team.picks} width={`${100 / columnCount}%`} />
        )}
      </div>

      {/* The defender line gets a row of its own (review item 54). Inside the
          footer row it shared about 750 px with the legend and the wordmark,
          so four long names wrapped it to three lines. defenderFooterLine
          keeps it inside a character budget that cannot reach 1120 px at this
          size, and nowrap is the backstop. Its 22 px still leave the
          position columns their twelve 25 px rows. */}
      {team.defenders.length > 0 && (
        <p
          style={{
            fontSize: 13,
            color: INK_SUBTLE,
            margin: "10px 0 0 0",
            whiteSpace: "nowrap",
            overflow: "hidden",
          }}
        >
          {defenderFooterLine(team.defenders)}
        </p>
      )}

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginTop: team.defenders.length > 0 ? 6 : 12,
        }}
      >
        <p style={{ fontSize: 13, color: INK_SUBTLE, margin: 0 }}>
          Values via {context.sourceDisplay}, {context.formatDisplay}
          {context.pickSource && context.pickSource.slug !== context.sourceSlug
            ? `, picks via ${context.pickSource.display}`
            : ""}
        </p>
        {/* A shared image carries no tooltip, so the two marks explain
              themselves here or they are decoration nobody can read. */}
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <LegendMark icon={STAR_ICON} label="Top 14 at the position" />
          <LegendMark icon={SCISSORS_ICON} label="Cut candidate" />
        </div>
        <p style={{ ...OG_MONO_STYLE, fontSize: 15, color: INK_MUTED, margin: 0 }}>
          {OG_WORDMARK}
        </p>
      </div>
    </div>,
    {
      ...SIZE,
      fonts: OG_FONTS,
      headers: {
        "cache-control":
          "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
      },
    },
  );
}

function PositionColumn({
  group,
  teamCount,
  width,
}: {
  group: ShareCardPositionGroup;
  teamCount: number;
  width: string;
}) {
  const color = POSITION_COLOR[group.position] ?? INK_MUTED;
  const { visible, hidden } = fitRows(group.players);
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width,
        borderTop: `3px solid ${LINE}`,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "7px 0",
          borderBottom: `1px solid ${LINE}`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <p
            style={{
              ...OG_MONO_STYLE,
              fontSize: 11,
              letterSpacing: 1.4,
              margin: 0,
              color,
              padding: "2px 0",
            }}
          >
            {group.position}
          </p>
          <p
            style={{
              ...OG_MONO_STYLE,
              fontSize: 10,
              color: INK_SUBTLE,
              margin: 0,
            }}
          >
            {group.rank != null
              ? `${ordinal(group.rank)} of ${teamCount}`
              : "-"}
          </p>
        </div>
        <p
          style={{
            ...OG_MONO_STYLE,
            fontSize: 12,
            color: INK,
            margin: 0,
          }}
        >
          {formatNumber(group.value)}
        </p>
      </div>

      {visible.length === 0 ? (
        <p
          style={{ fontSize: 11, color: INK_SUBTLE, margin: 0, padding: "9px 0" }}
        >
          No {group.position}s
        </p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column" }}>
          {visible.map((p, i) => (
            <div
              key={`${group.position}-${i}`}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 5,
                padding: "4px 0",
                borderTop: i === 0 ? "none" : `1px solid ${OG_COLORS.ink}`,
              }}
            >
              {/* Starter marker, the same ST chip the roster card uses. */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 17,
                  height: 13,
                  background: p.starter
                    ? OG_COLORS.ink
                    : "transparent",
                }}
              >
                <p
                  style={{
                    ...OG_MONO_STYLE,
                    fontSize: 8,
                    letterSpacing: 0.6,
                    margin: 0,
                    color: p.starter ? OG_COLORS.ground : "transparent",
                  }}
                >
                  ST
                </p>
              </div>
              {/* A badged row spends 13px on the mark, so its name gets a
                  shorter budget. Satori does not ellipsize on its own: without
                  this the name would wrap and the row would grow a second line.
                  `displayName` rather than a raw clip, so a name too long for
                  the column becomes "A. St. Brown" rather than "Amon-Ra St....",
                  which is a string naming nobody. */}
              <p style={{ fontSize: 13, fontWeight: 500, color: INK, margin: 0, flex: 1 }}>
                {displayName(p.name, p.topAtPosition || p.dropCandidate || p.value === null ? 14 : 17)}
              </p>
              {(p.topAtPosition || p.dropCandidate) && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={p.topAtPosition ? STAR_ICON : SCISSORS_ICON}
                  width={ICON_PX}
                  height={ICON_PX}
                  alt=""
                />
              )}
              <p style={{ fontSize: 9, color: INK_SUBTLE, margin: 0 }}>
                {p.team ?? "FA"}
              </p>
              <p
                style={{
                  ...OG_MONO_STYLE,
                  fontSize: 11,
                  color: INK_MUTED,
                  margin: 0,
                }}
              >
                {formatNumber(p.value)}
              </p>
            </div>
          ))}
          {hidden > 0 && (
            <p
              style={{
                fontSize: 10,
                color: INK_SUBTLE,
                margin: 0,
                padding: "4px 0",
                borderTop: `1px solid ${OG_COLORS.ink}`,
              }}
            >
              +{hidden} more
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function PicksColumn({
  picks,
  width,
}: {
  picks: ShareCardPick[];
  width: string;
}) {
  const { visible, hidden } = fitRows(picks);
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width,
        borderTop: `3px solid ${LINE}`,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "7px 0",
          borderBottom: `1px solid ${LINE}`,
        }}
      >
        <p
          style={{
            ...OG_MONO_STYLE,
            fontSize: 11,
            letterSpacing: 1.4,
            margin: 0,
            color: INK,
            padding: "2px 0",
          }}
        >
          PICKS
        </p>
        <p
          style={{
            ...OG_MONO_STYLE,
            fontSize: 10,
            color: INK_SUBTLE,
            margin: 0,
          }}
        >
          {picks.length} pick{picks.length === 1 ? "" : "s"}
        </p>
      </div>

      {visible.length === 0 ? (
        <p
          style={{ fontSize: 11, color: INK_SUBTLE, margin: 0, padding: "9px 0" }}
        >
          No picks
        </p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column" }}>
          {visible.map((p, i) => (
            <div
              key={`pick-${i}`}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: "4px 0",
                borderTop: i === 0 ? "none" : `1px solid ${OG_COLORS.ink}`,
              }}
            >
              <p
                style={{
                  ...OG_MONO_STYLE,
                  fontSize: 12,
                  color: INK,
                  margin: 0,
                }}
              >
                {p.label}
              </p>
              <p
                style={{
                  fontSize: 9,
                  color: p.isOwn ? INK_SUBTLE : INK,
                  margin: 0,
                  marginLeft: "auto",
                }}
              >
                {clip(p.attribution, 16)}
              </p>
            </div>
          ))}
          {hidden > 0 && (
            <p
              style={{
                fontSize: 10,
                color: INK_SUBTLE,
                margin: 0,
                padding: "4px 0",
                borderTop: `1px solid ${OG_COLORS.ink}`,
              }}
            >
              +{hidden} more
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** One entry of the footer legend: the mark itself, then what it means. */
function LegendMark({ icon, label }: { icon: string; label: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={icon} width={ICON_PX} height={ICON_PX} alt="" />
      <p style={{ fontSize: 12, color: INK_SUBTLE, margin: 0 }}>{label}</p>
    </div>
  );
}

function ValueTile({
  label,
  value,
  accent,
}: {
  label: string;
  value: number | null;
  accent?: boolean;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        padding: "8px 12px",
        borderTop: `3px solid ${LINE}`,
        // Satori throws on a style key set to undefined, so the key is left out.
        ...(accent ? { background: OG_COLORS.lamp } : {}),
        minWidth: 96,
      }}
    >
      <p
        style={{
          ...OG_MONO_STYLE,
          fontSize: 10,
          color: accent ? OG_COLORS.onLamp : INK_SUBTLE,
          margin: 0,
          letterSpacing: 1.6,
        }}
      >
        {label.toUpperCase()}
      </p>
      <p
        style={{
          ...OG_MONO_STYLE,
          fontSize: value === null ? 18 : 22,
          color: accent ? OG_COLORS.onLamp : INK,
          margin: "5px 0 0 0",
        }}
      >
        {formatNumber(value)}
      </p>
    </div>
  );
}

function notFoundImage(reason: string, status = 404): Response {
  return new ImageResponse(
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
        fontWeight: 500,
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={OG_LOGO_DATA_URI}
        alt=""
        width={64}
        height={64}
        style={{ width: 64, height: 64 }}
      />
      <p style={{ ...OG_DISPLAY_STYLE, fontSize: 64, margin: "16px 0 0 0" }}>
        {OG_WORDMARK}
      </p>
      <p style={{ fontSize: 24, fontWeight: 500, color: INK_MUTED, marginTop: 14 }}>
        {reason}
      </p>
    </div>,
    {
      ...SIZE,
      status,
      fonts: OG_FONTS,
      // next/og defaults a header-less response to `immutable, max-age=31536000`,
      // which would pin a "not found" image at the edge for a year and keep
      // serving it long after the league or the roster turns up.
      headers: {
        "cache-control": status === 503 ? "no-store" : "public, max-age=0, s-maxage=60",
      },
    },
  );
}



/** A value nobody stored is said in words, never drawn as zero. */
function formatNumber(n: number | null): string {
  return n === null ? "No value" : Math.round(n).toLocaleString("en-US");
}

function ordinal(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  if (mod10 === 1) return `${n}st`;
  if (mod10 === 2) return `${n}nd`;
  if (mod10 === 3) return `${n}rd`;
  return `${n}th`;
}
