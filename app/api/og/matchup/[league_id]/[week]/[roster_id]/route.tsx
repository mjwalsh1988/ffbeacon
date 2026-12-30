import { ImageResponse } from "next/og";
import { createAdminClient } from "@/lib/supabase/server";
import { MAX_MATCHUP_WEEK } from "@/lib/league-matchups";
import {
  loadMatchupDetail,
  resolveScheduleWeek,
} from "@/lib/league-schedule/data";
import type {
  MatchupSide,
  MatchupSlotEntry,
} from "@/lib/league-schedule/types";
import { OG_FONT_FAMILY, OG_FONTS } from "@/lib/og/assets";
import { fitText, OgBrandMark, OG_COLORS, OG_DISPLAY_STYLE, OG_MONO_STYLE } from "@/lib/og/brand";
import { resolvePlayoffWeekStart } from "@/lib/power-pulse/playoff-defaults";
import { unpairedReason } from "@/lib/league-schedule/notices";
import { decidingScore, roundNote } from "@/lib/league-schedule/share-card";
import {
  isLeagueIdSegment,
  redirectToCanonical,
  refuseOverPictureLimit,
  wholeSegment,
} from "@/lib/og/picture-request";

export const runtime = "nodejs";

const SIZE = { width: 1200, height: 630 } as const;
const BG = OG_COLORS.ground;
const INK = OG_COLORS.ink;
const INK_MUTED = OG_COLORS.muted;
const INK_SUBTLE = OG_COLORS.muted;
const LINE = OG_COLORS.ink;

/** Starters named on the card. Seven per side fits at 630px with 18px names (rendered and checked). */
const TOP_STARTERS = 7;
/** Fits "SUPERFLEX", the longest slot label, at 12px Black. */
const SLOT_LABEL_WIDTH = 84;
/** The panel's row less its padding, the slot column, the team code, the points and the gaps. */
const NAME_WIDTH = 230;

/**
 * The largest roster number this route will look up.
 *
 * Sleeper roster ids are 1-based and dense, and the biggest league anybody
 * actually plays is well under this. The bound is not about the cost of one
 * lookup. It is that every distinct (league, week, roster) triple is a distinct
 * cache key, and the response below carries `s-maxage=3600`, so an unbounded id
 * lets anyone fill the CDN with an unlimited number of 404 images that each
 * stay parked for an hour. Same ceiling the page route enforces; a URL that
 * cannot produce a page must not produce a card either.
 */
const MAX_ROSTER_ID = 64;

/**
 * GET /api/og/matchup/[league_id]/[week]/[roster_id]
 *
 * 1200x630 share image for one matchup: both teams, their records, the two
 * totals, and the starters carrying each side. This is the card that shows up
 * when somebody drops a matchup link into a group chat, so the two numbers it
 * leads with are the two numbers the argument is about.
 *
 * NO VALUE DATA APPEARS HERE, which is why resolveLeagueContext is not called.
 * Every figure on the card is a projection or a result scored under the
 * league's own Sleeper settings, and neither one moves when a reader changes
 * their value source. Calling the resolver would buy a source label for a card
 * that has no sourced number on it.
 *
 * NOTHING IS SYNCED BY THIS ROUTE EITHER. It reads the rows the deep view
 * already wrote. A crawler fetching an image is not a reason to hit Sleeper,
 * and a share card that triggered a league sync would let anyone with a URL
 * schedule work on our side.
 *
 * Query params: none. The week and the roster are the whole key, and a query
 * string is redirected away.
 */
export async function GET(
  request: Request,
  {
    params,
  }: {
    params: Promise<{ league_id: string; week: string; roster_id: string }>;
  },
) {
  const {
    league_id: sleeperLeagueId,
    week: weekParam,
    roster_id: rosterParam,
  } = await params;

  const week = wholeSegment(weekParam, MAX_MATCHUP_WEEK);
  const sleeperRosterId = wholeSegment(rosterParam, MAX_ROSTER_ID);
  if (!isLeagueIdSegment(sleeperLeagueId) || week === null || sleeperRosterId === null) {
    // A 400 with no image body, so a rejected id never reaches the renderer and
    // never becomes something worth caching.
    return new Response("Invalid params", { status: 400 });
  }
  const elsewhere = redirectToCanonical(request, "");
  if (elsewhere) return elsewhere;
  const refused = await refuseOverPictureLimit(request);
  if (refused) return refused;

  const supabase = createAdminClient();
  const { data: league, error: leagueError } = await supabase
    .from("leagues")
    .select("id, name, season, metadata")
    .eq("sleeper_league_id", sleeperLeagueId)
    .maybeSingle();
  // A failed read is not a missing league: nothing may keep this answer.
  if (leagueError) {
    console.error("[og/matchup] league read failed", leagueError.message);
    return notFoundImage("This league could not be loaded. Try again shortly.", 503);
  }
  // Not echoed back. See the share route beside this one: 64 caller-chosen
  // characters on an FF Beacon wordmark, cached at the edge, is a defacement
  // primitive and the reader already knows which link they followed.
  if (!league) return notFoundImage("That league is not on FF Beacon yet");

  const season = Number(league.season);
  if (!Number.isFinite(season))
    return notFoundImage("This league has no season on file");

  const playoffWeekStart = resolvePlayoffWeekStart(league.metadata);
  const currentWeek = await resolveScheduleWeek(season, playoffWeekStart);

  const result = await loadMatchupDetail(supabase, supabase, {
    leagueRowId: league.id,
    season,
    week,
    sleeperRosterId,
    currentWeek,
  });
  if (!result.ok) {
    return notFoundImage(`No week ${week} game stored for this roster`);
  }

  const view = result.view;
  const { home, away, isFinal } = view;
  // THE SAME SWITCH THE PAGE AND THE TALL SHARE CARD USE. Points go on the board
  // from the first Thursday kickoff, and a link preview still showing forecasts
  // on a Sunday evening would contradict both the page it links to and the
  // portrait image copied from that page.
  const showsResults = view.resultsVisible;
  const homeTotal = showsResults ? home.scoredTotal : home.projectedTotal;
  const awayTotal = away
    ? showsResults
      ? away.scoredTotal
      : away.projectedTotal
    : null;
  const deciding = decidingScore(view);
  const bothWeeks = view.round?.leg === 2;
  const note = roundNote(view);
  const playoffs = week >= playoffWeekStart && !view.chopped;
  // A win chance is a whole-week forecast, so it comes off once there are real
  // points to look at instead.
  const homeProb = showsResults ? null : view.homeWinProb;

  const state = isFinal
    ? "Final"
    : view.awaitingFinal
      ? "Final pending"
      : showsResults
      ? "In progress"
      : view.isCurrent
        ? "This week"
        : "Upcoming";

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

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 16,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <OgBrandMark size={26} />
        </div>
        <p style={{ fontSize: 15, color: INK_MUTED, margin: 0 }}>
          {clip(league.name, 38)}, week {week}, {state.toLowerCase()}
          {view.round ? `, leg ${view.round.leg} of 2` : ""}
        </p>
      </div>

      <div style={{ display: "flex", alignItems: "stretch", gap: 14, flex: 1 }}>
        <SidePanel
          side={home}
          total={homeTotal}
          showsResults={showsResults}
          winProb={homeProb}
          leading={deciding.leader === "home"}
          combined={bothWeeks ? deciding.home : null}
        />

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            width: 92,
          }}
        >
          <p
            style={{
              ...OG_MONO_STYLE,
              fontSize: 13,
              letterSpacing: 3,
              color: INK_SUBTLE,
              margin: 0,
            }}
          >
            VS
          </p>
        </div>

        {away ? (
          <SidePanel
            side={away}
            total={awayTotal}
            showsResults={showsResults}
            winProb={homeProb === null ? null : 1 - homeProb}
            leading={deciding.leader === "away"}
            combined={bothWeeks ? deciding.away : null}
          />
        ) : (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              flex: 1,
              borderBottom: "none",
              borderTop: `3px solid ${LINE}`,
              padding: "18px 0 0 0",
            }}
          >
            <p style={{ ...OG_DISPLAY_STYLE, fontSize: 34, margin: 0 }}>
              No opponent
            </p>
            <p style={{ fontSize: 15, color: INK_MUTED, margin: "10px 0 0 0" }}>
              {unpairedReason(playoffs)}
            </p>
          </div>
        )}
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginTop: 14,
        }}
      >
        <p style={{ fontSize: 13, color: INK_SUBTLE, margin: 0 }}>
          {isFinal
            ? "Final scores from Sleeper"
            : view.awaitingFinal
              ? "Scores from Sleeper, final not confirmed yet"
              : showsResults
              ? "Live scores from Sleeper, with games still to play"
              : "Projected under this league's own scoring settings"}
          {note ? `. ${note}` : ""}
        </p>
        <p style={{ fontSize: 15, color: INK_SUBTLE, margin: 0 }}>
          ffbeacon.com
        </p>
      </div>
    </div>,
    {
      ...SIZE, fonts: OG_FONTS,
      headers: {
        // Nothing drawn while a schedule read was failing is kept.
        "cache-control": view.scheduleUnread
          ? "public, max-age=0, s-maxage=60"
          : "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
      },
    },
  );
}

/**
 * One team's column.
 *
 * The win probability is printed as a percentage next to the total rather than
 * drawn as a bar. A share card is a still image with no alt text of its own, so
 * anything it only draws is information it does not carry.
 */
function SidePanel({
  side,
  total,
  showsResults,
  winProb,
  leading,
  combined,
}: {
  side: MatchupSide;
  total: number | null;
  /** Real points are on the board, so every figure here is a score. */
  showsResults: boolean;
  winProb: number | null;
  /** This side has the higher total: its total takes the one lamp highlight. */
  leading: boolean;
  /** Both weeks added, on the second week of a two-week round, else null. */
  combined: number | null;
}) {
  const starters = topStarters(side, showsResults);
  const record = `${side.record.wins}-${side.record.losses}${
    side.record.ties > 0 ? `-${side.record.ties}` : ""
  }`;

  const missing = showsResults ? "No score" : "No projection";

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        flex: 1,
        minWidth: 0,
        borderBottom: "none",
        borderTop: `3px solid ${LINE}`,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          padding: "14px 0",
          borderBottom: `1px solid ${LINE}`,
        }}
      >
        <p
          style={{
            ...OG_DISPLAY_STYLE,
            fontSize: 38,
            margin: 0,
          }}
        >
          {clip(side.teamName, 22)}
        </p>
        <p style={{ fontSize: 14, color: INK_MUTED, margin: "6px 0 0 0" }}>
          {side.ownerHandle ? `@${clip(side.ownerHandle, 18)}, ` : ""}
          {record}
          {side.pulseRank !== null ? `, Pulse rank ${side.pulseRank}` : ""}
        </p>

        <div
          style={{
            display: "flex",
            alignItems: "baseline",
            gap: 12,
            marginTop: 10,
          }}
        >
          <p
            style={{
              ...OG_MONO_STYLE,
              // The words are wider than a score, so they take the team name size.
              fontSize: side.outWeek == null && total === null ? 38 : 52,
              margin: 0,
              padding: leading ? "0 10px" : 0,
              // Satori throws on a style key set to undefined, so the key is left out.
              ...(leading ? { background: OG_COLORS.lamp } : {}),
              color: leading ? OG_COLORS.onLamp : INK,
            }}
          >
            {side.outWeek != null ? "Chopped" : total === null ? missing : total.toFixed(1)}
          </p>
          <p style={{ fontSize: 14, color: INK_SUBTLE, margin: 0 }}>
            {side.outWeek != null
              ? `in week ${side.outWeek}`
              : [
                  // Words in place of a total already say which figure is missing.
                  total === null ? null : showsResults ? "scored" : "projected",
                  winProb === null ? null : `${Math.round(winProb * 100)}% to win`,
                  combined === null ? null : `${combined.toFixed(1)} ${showsResults ? "" : "projected "}over both weeks`,
                ]
                  .filter(Boolean)
                  .join(", ")}
          </p>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column" }}>
        {starters.length === 0 ? (
          <p
            style={{
              fontSize: 13,
              color: INK_SUBTLE,
              margin: 0,
              padding: "12px 16px",
            }}
          >
            {side.outWeek != null ? "Out of the league" : "No projected starters on file"}
          </p>
        ) : (
          starters.map((entry, i) => (
            <div
              key={`${entry.name}-${i}`}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "8px 0",
                borderTop: i === 0 ? "none" : `1px solid ${OG_COLORS.ink}`,
              }}
            >
              {/* A fixed column wide enough for the longest label Sleeper
                  uses. At 46px, "SUPERFLEX" ran straight into the name. */}
              <p
                style={{
                  ...OG_MONO_STYLE,
                  fontSize: 12,
                  letterSpacing: 0.5,
                  color: INK_SUBTLE,
                  margin: 0,
                  width: SLOT_LABEL_WIDTH,
                  flexShrink: 0,
                  textTransform: "uppercase",
                }}
              >
                {entry.slotLabel}
              </p>
              <p style={{ fontSize: fitText(entry.name, { width: NAME_WIDTH, maxSize: 19, minSize: 15, maxLines: 1, weight: 500 }).fontSize, color: INK, margin: 0, width: NAME_WIDTH, flexShrink: 0 }}>
                {fitText(entry.name, { width: NAME_WIDTH, maxSize: 19, minSize: 15, maxLines: 1, weight: 500 }).text}
              </p>
              <p style={{ fontSize: 13, color: INK_SUBTLE, margin: 0, flex: 1, justifyContent: "flex-end", display: "flex" }}>
                {entry.team ?? "FA"}
              </p>
              <p
                style={{
                  ...OG_MONO_STYLE,
                  fontSize: entry.points === null ? 12 : 18,
                  color: INK_MUTED,
                  margin: 0,
                  minWidth: 56,
                  flexShrink: 0,
                  justifyContent: "flex-end",
                  display: "flex",
                }}
              >
                {entry.points === null ? missing : entry.points.toFixed(1)}
              </p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/**
 * The starters carrying a side, biggest number first.
 *
 * A slot with no player and a player with no published number are both left
 * out rather than printed as 0.0. A zero on a share card is the version of the
 * number that gets screenshotted and argued about, and it would be wrong.
 */
function topStarters(
  side: MatchupSide,
  showsResults: boolean,
): {
  name: string;
  team: string | null;
  slotLabel: string;
  points: number | null;
}[] {
  const filled = side.slots.filter(
    (
      entry,
    ): entry is MatchupSlotEntry & {
      player: NonNullable<MatchupSlotEntry["player"]>;
    } => entry.player !== null,
  );

  return filled
    .map((entry) => ({
      name: entry.player.name,
      team: entry.player.team,
      slotLabel: entry.slot.label,
      points: showsResults ? entry.player.actual : entry.player.projected,
    }))
    .filter((entry) => entry.points !== null)
    .sort((a, b) => (b.points ?? 0) - (a.points ?? 0))
    .slice(0, TOP_STARTERS);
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
      }}
    >
      <p style={{ ...OG_DISPLAY_STYLE, fontSize: 64, margin: 0 }}>FF Beacon</p>
      <p style={{ fontSize: 24, color: INK_MUTED, marginTop: 16 }}>{reason}</p>
    </div>,
    {
      ...SIZE, fonts: OG_FONTS,
      status,
      // next/og defaults a header-less response to `immutable, max-age=31536000`,
      // which would pin "no game stored for this roster" at the edge for a year
      // and keep serving it after Sleeper publishes the week.
      headers: { "cache-control": status === 404 ? "public, max-age=0, s-maxage=60" : "no-store" },
    },
  );
}

function clip(s: string, n: number): string {
  if (s.length <= n) return s;
  return s.slice(0, n - 1) + "...";
}
