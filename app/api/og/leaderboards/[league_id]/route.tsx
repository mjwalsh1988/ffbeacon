import { ImageResponse } from "next/og";
import { createAdminClient } from "@/lib/supabase/server";
import { isValidLeagueId } from "@/lib/on-the-clock/validation";
import { isWeekSettled, loadLeaderboardsCached } from "@/lib/league-leaderboards/load";
import { buildLeaderboardsShareCard, type LeaderboardsShareRow } from "@/lib/league-leaderboards/share";
import { loadRemoteImages, sleeperPlayerImageUrl } from "@/lib/og/assets";
import { fitText, OG_COLORS as C, OG_DISPLAY_STYLE, OG_MONO_STYLE, OG_POSITION_COLORS, OG_ROOT_STYLE, OgAccentBar, OgBrandMark, ogResponseOptions } from "@/lib/og/brand";
import { clip } from "@/lib/og/display-name";
import { renderHeadlineCard } from "@/lib/og/headline-card";
import { refuseOverPictureLimit } from "@/lib/og/picture-request";

export const runtime = "nodejs";

/**
 * GET /api/og/leaderboards/[league_id]?week=N
 *
 * 1200x630 share card for a league's Leaderboards: the leader on a podium
 * card at the left with his photo and his total, the next four in a list at
 * the right, whose roster each one is on (or "Free agent"), and the high team
 * score along the bottom. FF Beacon brand only: the night palette with one lamp
 * highlight, the brand faces, the wordmark. Rules in place of boxes.
 *
 * Content comes from buildLeaderboardsShareCard, the same object the page's
 * copy button reads back as a sentence, so the picture and its description
 * cannot disagree. Reads stored rows only; it never starts a league sync, so
 * a crawler fetching the card cannot make the site call Sleeper.
 *
 * Cached ten minutes at the edge, the same as the view it reads. An empty
 * league gets a short cache, so the real card replaces it once there is one.
 * A failed read is a 503 that nothing keeps.
 */

// Ten minutes, the same as the view it is drawn from, so the picture a reader
// copies and the sentence announced with it name the same owners after a claim.
const LONG_CACHE = "public, s-maxage=600, stale-while-revalidate=600";
const SHORT_CACHE = "public, s-maxage=300, stale-while-revalidate=600";

function weekParam(url: string): number | null {
  const raw = new URL(url).searchParams.get("week");
  if (!raw || !/^\d{1,2}$/.test(raw)) return null;
  const n = Number(raw);
  return n >= 1 && n <= 25 ? n : null;
}

function placeholder(top: string, bottom: string, subhead: string, cache = SHORT_CACHE): ImageResponse {
  return renderHeadlineCard(
    {
      eyebrow: "League Pulse Leaderboards",
      headlineTop: top,
      headlineBottom: bottom,
      subhead,
      footerLeft: "ffbeacon.com/tools/league-pulse",
      badge: "Leaderboards",
    },
    cache,
  );
}

/** A failed read: never kept, and a 503 so Copy image offers the link instead. */
function notLoaded(): Response {
  const img = placeholder("League", "not loaded", "This league could not be loaded. Try again shortly.", "no-store");
  return new Response(img.body, { status: 503, headers: img.headers });
}

/** A square position tag. Positions differ by their letters; lamp is kept for the one highlight. */
function PosPill({ position }: { position: string }) {
  const color = OG_POSITION_COLORS[position] === C.lamp ? C.ink : (OG_POSITION_COLORS[position] ?? C.muted);
  return (
    <div
      style={{
        ...OG_MONO_STYLE,
        display: "flex",
        padding: "2px 10px",
        border: `2px solid ${color}`,
        color,
        fontSize: 18,
      }}
    >
      {position}
    </div>
  );
}

function OwnerLine({ row, size }: { row: LeaderboardsShareRow; size: number }) {
  if (!row.ownerName) {
    return (
      <div
        style={{
          display: "flex",
          padding: "2px 12px",
          border: `2px dashed ${C.muted}`,
          color: C.muted,
          fontSize: size,
          fontWeight: 700,
        }}
      >
        Free agent
      </div>
    );
  }
  return (
    <div style={{ display: "flex", color: C.muted, fontSize: size, fontWeight: 500 }}>
      {`on ${clip(row.ownerName, 24)}`}
    </div>
  );
}

function Photo({ src, size }: { src: string | null; size: number }) {
  if (!src) {
    return (
      <div
        style={{ display: "flex", width: size, height: size, background: C.ink }}
      />
    );
  }
  return (
    // Satori draws this into a PNG; next/image has nothing to optimize here.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" width={size} height={size} style={{ width: size, height: size, objectFit: "cover", background: C.ink }} />
  );
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ league_id: string }> },
) {
  const { league_id: sleeperLeagueId } = await params;
  if (!isValidLeagueId(sleeperLeagueId)) {
    return new Response("Invalid league id", { status: 400 });
  }

  // ONE URL PER CARD. Anything but a plain `?week=N` is sent to its canonical
  // form, so a junk query string cannot mint a fresh edge cache entry and a
  // fresh render for the same picture.
  const url = new URL(request.url);
  const week = weekParam(request.url);
  const canonical = week !== null ? `?week=${week}` : "";
  if (url.search !== canonical) {
    return Response.redirect(new URL(`${url.pathname}${canonical}`, url), 308);
  }

  const refused = await refuseOverPictureLimit(request);
  if (refused) return refused;
  const admin = createAdminClient();
  const { data: league, error: leagueError } = await admin
    .from("leagues")
    .select("id, name, season")
    .eq("sleeper_league_id", sleeperLeagueId)
    .maybeSingle();
  if (leagueError) {
    console.error("[og/leaderboards] league read failed", leagueError.message);
    return notLoaded();
  }
  if (!league) return placeholder("League", "not found", "Open the league in League Pulse to build its leaderboards.");

  // A week that has not settled is refused BEFORE its view is built: the
  // builder would fall back to a whole season and cache it under that week.
  // isWeekSettled is a live count, so a week that just went final is never
  // refused because a cached view has not caught up.
  let view;
  try {
    if (week !== null && league.season != null && !(await isWeekSettled(league.id, Number(league.season), week))) {
      return placeholder(clip(league.name, 40), `Week ${week} is not final`, "This week has no final results in this league yet.");
    }
    view = await loadLeaderboardsCached(league.id, week);
  } catch (error) {
    console.error("[og/leaderboards] load failed", error);
    return notLoaded();
  }
  if (!view || view.settledWeeks.length === 0 || view.boards.all.length === 0) {
    return placeholder(clip(league.name, 40), "Leaderboards", "They fill in once week 1 is final in this league.");
  }

  // isWeekSettled lets the build decide when its count fails, and the build
  // answers a week that has not settled with the whole season.
  if (week !== null && view.week !== week) {
    return placeholder(clip(league.name, 40), `Week ${week} is not final`, "This week has no final results in this league yet.");
  }

  const card = buildLeaderboardsShareCard(view);
  const photos = await loadRemoteImages(
    card.rows.map((r) => sleeperPlayerImageUrl(r.sleeperId, r.position)),
  );
  const [leader, ...rest] = card.rows;
  const leagueName = fitText(league.name, { width: 640, maxSize: 26, minSize: 18, maxLines: 1, weight: 500 });
  const leaderName = fitText(leader.name, { width: 190, maxSize: 32, minSize: 20, maxLines: 2 });

  return new ImageResponse(
    (
      <div style={{ ...OG_ROOT_STYLE, padding: "36px 52px 30px 52px" }}>
        <OgAccentBar />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <OgBrandMark size={34} />
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
            <div style={{ ...OG_MONO_STYLE, display: "flex", color: C.muted, fontSize: 16, letterSpacing: 3 }}>
              LEADERBOARDS
            </div>
            <div style={{ display: "flex", color: C.muted, fontSize: leagueName.fontSize, fontWeight: 500 }}>
              {leagueName.text}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 16, marginTop: 14 }}>
          <div style={{ ...OG_DISPLAY_STYLE, display: "flex", fontSize: 64, lineHeight: 1.05 }}>{card.title}</div>
          {card.playoff && (
            <div
              style={{
                ...OG_MONO_STYLE,
                display: "flex",
                padding: "4px 14px",
                border: `1px solid ${C.ink}`,
                color: C.ink,
                fontSize: 18,
                letterSpacing: 2,
              }}
            >
              PLAYOFFS
            </div>
          )}
        </div>

        <div style={{ display: "flex", gap: 24, marginTop: 18, flex: 1 }}>
          {/* The leader: a 3 px ink rule across the top, no box. */}
          <div style={{ display: "flex", width: 380, borderTop: `3px solid ${C.ink}` }}>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                width: "100%",
                padding: "20px 22px 20px 0",
              }}
            >
              {/* Photo left, name right, so the card spends its height on the
                  number. Nothing here is stacked tighter than its own size. */}
              <div style={{ display: "flex", alignItems: "center", gap: 16, width: "100%" }}>
                <div style={{ display: "flex" }}>
                  <Photo src={photos[0]} size={112} />
                </div>
                <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 8 }}>
                  <div
                    style={{
                      ...OG_MONO_STYLE,
                      display: "flex",
                      alignSelf: "flex-start",
                      padding: "2px 14px",
                      border: `2px solid ${C.ink}`,
                      color: C.ink,
                      fontSize: 18,
                    }}
                  >
                    1st
                  </div>
                  <div style={{ ...OG_DISPLAY_STYLE, display: "flex", fontSize: leaderName.fontSize + 6, lineHeight: 1.1 }}>
                    {leaderName.text}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <PosPill position={leader.position} />
                    {leader.nflTeam && (
                      <div style={{ display: "flex", color: C.muted, fontSize: 20, fontWeight: 700 }}>{leader.nflTeam}</div>
                    )}
                  </div>
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 18 }}>
                {/* The one lamp highlight in the image: the leader's total. */}
                <div style={{ ...OG_MONO_STYLE, display: "flex", fontSize: 64, color: C.lamp }}>
                  {leader.points.toFixed(1)}
                </div>
                <div style={{ ...OG_MONO_STYLE, display: "flex", fontSize: 20, color: C.muted }}>pts</div>
              </div>
              <div style={{ display: "flex", marginTop: 4 }}>
                <OwnerLine row={leader} size={20} />
              </div>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 10 }}>
            {rest.map((row, i) => (
              <div
                key={row.sleeperId}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 16,
                  padding: "10px 0",
                  borderBottom: `1px solid ${C.ink}`,
                  flex: 1,
                }}
              >
                <div
                  style={{
                    ...OG_DISPLAY_STYLE,
                    display: "flex",
                    width: 40,
                    justifyContent: "center",
                    fontSize: 34,
                    color: i === 0 ? C.ink : C.muted,
                  }}
                >
                  {String(row.rank)}
                </div>
                <Photo src={photos[i + 1]} size={60} />
                <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 4 }}>
                  <div style={{ display: "flex", fontSize: 26, fontWeight: 900 }}>{clip(row.name, 24)}</div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <PosPill position={row.position} />
                    {row.nflTeam && (
                      <div style={{ display: "flex", color: C.muted, fontSize: 18, fontWeight: 700 }}>{row.nflTeam}</div>
                    )}
                    <OwnerLine row={row} size={18} />
                  </div>
                </div>
                <div style={{ ...OG_MONO_STYLE, display: "flex", fontSize: 30 }}>
                  {row.points.toFixed(1)}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginTop: 16,
            color: C.muted,
            fontSize: 20,
            fontWeight: 500,
          }}
        >
          <div style={{ display: "flex" }}>
            {card.highScore
              ? `High team score: ${clip(card.highScore.teamName, 28)}, ${card.highScore.points.toFixed(1)} in week ${card.highScore.week}`
              : "Every player counts, rostered or not"}
          </div>
          <div style={{ display: "flex", color: C.ink, fontWeight: 900 }}>ffbeacon.com</div>
        </div>
      </div>
    ),
    ogResponseOptions(LONG_CACHE),
  );
}
