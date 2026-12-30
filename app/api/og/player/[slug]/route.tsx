import { ImageResponse } from "next/og";
import { isDefender } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/server";
import { OG_FONT_FAMILY, OG_FONTS } from "@/lib/og/assets";
import { OgBrandMark, OG_COLORS, OG_DISPLAY_STYLE, OG_MONO_STYLE } from "@/lib/og/brand";
import { redirectToCanonical, refuseOverPictureLimit } from "@/lib/og/picture-request";
import { renderHeadlineCard } from "@/lib/og/headline-card";

export const runtime = "nodejs";

const SIZE = { width: 1200, height: 630 } as const;

// FF Beacon brand colors per CLAUDE.md / plan.md. NEVER reference DPC's
// gold or violet on #0c0c18.
const BG = OG_COLORS.ground;
const BG_BASE = OG_COLORS.ground;
const INK = OG_COLORS.ink;
const INK_MUTED = OG_COLORS.muted;
const INK_SUBTLE = OG_COLORS.muted;

const PLAYER_IMAGE_BASE = "https://sleepercdn.com/content/nfl/players";

/**
 * GET /api/og/player/[slug]
 *
 * 1200x630 social card for a player profile. FF Beacon brand only: dark
 * flat night ground, ink rule, wordmark, the player's Sleeper headshot
 * (falling back to a position-accent monogram), name, and position/team line.
 * Cached for an hour at the edge.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  if (!slug || slug.length > 96) {
    return new Response("Invalid slug", { status: 400 });
  }

  const elsewhere = redirectToCanonical(request, "");
  if (elsewhere) return elsewhere;
  const refused = await refuseOverPictureLimit(request);
  if (refused) return refused;
  const supabase = createAdminClient();
  const { data: player, error } = await supabase
    .from("players")
    .select(
      "first_name, last_name, position, team, external_ids, injury_status:metadata->sleeper->>injury_status",
    )
    .eq("slug", slug)
    .maybeSingle()
    .overrideTypes<{
      first_name: string | null;
      last_name: string | null;
      position: string | null;
      team: string | null;
      external_ids: unknown;
      injury_status: string | null;
    }>();

  // A failed read is not a missing player: nothing may keep this answer.
  if (error) {
    console.error("[og/player] player read failed", error.message);
    return sectionCard();
  }

  if (!player) {
    return notFoundImage(`Player not found`);
  }

  const name = `${player.first_name} ${player.last_name}`;
  const position = player.position ?? "";
  const accent = INK;
  const sleeperId = (player.external_ids as { sleeper?: string } | null)?.sleeper ?? null;
  const headshot = sleeperId && position !== "DEF" ? `${PLAYER_IMAGE_BASE}/${sleeperId}.jpg` : null;
  // The injury DESIGNATION, not the roster status.
  //
  // This used to read players.status, which is Sleeper's roster state, so a
  // player on injured reserve produced "WR, SF, INACTIVE". "Inactive" is roster
  // jargon nobody uses in fantasy and it buries the one fact a reader wants,
  // while the term they expect (IR) was sitting unused in the same row. A
  // healthy player has no designation and the card stays a clean "WR, SF".
  const injury =
    typeof player.injury_status === "string" && player.injury_status.trim()
      ? player.injury_status.trim().toUpperCase()
      : null;
  const metaLine = [position, player.team, injury].filter(Boolean).join(",  ");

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
          padding: 64,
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
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 40 }}>
          <OgBrandMark size={36} />
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 40, flex: 1 }}>
          {/* Headshot or monogram */}
          {headshot ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={headshot}
              alt=""
              width={260}
              height={260}
              style={{
                width: 260,
                height: 260,
                objectFit: "cover",
                border: `3px solid ${accent}`,
                background: BG_BASE,
              }}
            />
          ) : (
            <div
              style={{
                width: 260,
                height: 260,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                ...OG_DISPLAY_STYLE,
                fontSize: 96,
                color: accent,
                border: `3px solid ${accent}`,
                background: OG_COLORS.ground,
              }}
            >
              {(position || "?").slice(0, 3)}
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
            <p
              style={{
                ...OG_MONO_STYLE,
                fontSize: 22,
                color: INK_MUTED,
                margin: 0,
                textTransform: "uppercase",
                letterSpacing: 4,
              }}
            >
              Player Profile
            </p>
            <h1
              style={{
                ...OG_DISPLAY_STYLE,
                fontSize: name.length > 18 ? 72 : 96,
                margin: "12px 0 14px 0",
                lineHeight: 1.02,
                alignSelf: "flex-start",
                background: OG_COLORS.lamp,
                color: OG_COLORS.onLamp,
                padding: "0 14px",
              }}
            >
              {clip(name, 28)}
            </h1>
            <p style={{ ...OG_MONO_STYLE, fontSize: 28, color: INK_MUTED, margin: 0 }}>{metaLine}</p>
          </div>
        </div>

        {/* Footer */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
          <p style={{ fontSize: 20, color: INK_SUBTLE, margin: 0 }}>
            {isDefender(position)
              ? "IDP stats, snap share and weekly game log"
              : "Fantasy outlook, stats and value trends"}
          </p>
          <p style={{ fontSize: 20, color: INK_SUBTLE, margin: 0 }}>ffbeacon.com</p>
        </div>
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

function notFoundImage(reason: string): Response {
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
    { ...SIZE, fonts: OG_FONTS, status: 404, headers: { "Cache-Control": "public, max-age=60, s-maxage=300" } },
  );
}

/** A link preview of a player who could not be read. */
function sectionCard(): Response {
  return renderHeadlineCard(
    {
      eyebrow: "Player profile",
      headlineTop: "Fantasy stats,",
      headlineBottom: "game logs and news",
      subhead: "Player pages on FF Beacon have fantasy stats, weekly game logs and news.",
      footerLeft: "ffbeacon.com",
      badge: "Player profile",
    },
    "no-store",
  );
}

function clip(s: string, n: number): string {
  if (s.length <= n) return s;
  return s.slice(0, n - 1) + "...";
}
