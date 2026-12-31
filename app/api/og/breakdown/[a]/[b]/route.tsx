import { ImageResponse } from "next/og";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import {
  assembleBreakdown,
  loadBreakdownPair,
  mergeMarket,
  EMPTY_EXTRAS,
} from "@/lib/beacon-breakdown";
import { pairLeaderDrivers } from "@/lib/breakdown/drivers";
import { loadBreakdownExtras } from "@/lib/breakdown/load-extras";
import { unconfirmedCondition } from "@/lib/breakdown/metrics";
import { affectsEdge, type BreakdownRead } from "@/lib/breakdown/types";
import { loadPowerPulseSettings } from "@/lib/power-pulse/settings";
import { resolveRateLimitActorKey } from "@/lib/rate-limit-actor";
import { sharePictureSettings } from "@/lib/og/share-picture-settings";
import { isLensId, DEFAULT_LENS } from "@/lib/breakdown/types";
import { OG_FONT_FAMILY, OG_FONTS } from "@/lib/og/assets";
import { OgBrandMark, OG_COLORS, OG_DISPLAY_STYLE, OG_MONO_STYLE } from "@/lib/og/brand";

export const runtime = "nodejs";

const SIZE = { width: 1200, height: 630 } as const;

// FF Beacon brand colors per CLAUDE.md / plan.md. NEVER reference DPC's gold or
// violet on #0c0c18.
const BG = OG_COLORS.ground;
const BG_BASE = OG_COLORS.ground;
const INK = OG_COLORS.ink;
const INK_MUTED = OG_COLORS.muted;
const INK_SUBTLE = OG_COLORS.muted;
const VIOLET_INK = OG_COLORS.violetInk;
const LAMP = OG_COLORS.lamp;
const LINE = OG_COLORS.ink;

const PLAYER_IMAGE_BASE = "https://sleepercdn.com/content/nfl/players";

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,95}$/;

/**
 * GET /api/og/breakdown/[a]/[b]
 *
 * 1200x630 social card for one head-to-head comparison: both headshots, the
 * Beacon Edge split, the winning label, and the top two categories that produced
 * it. The whole pitch of the tool is a verdict worth sharing, and until now a
 * shared link previewed as generic text.
 *
 * The numbers come from the SAME loader AND the same extras the page uses, then
 * through the same assembleBreakdown, so a card can never show a verdict the
 * page disagrees with. Skipping the extras here would be cheaper and wrong: the
 * projection and reliability categories would drop out of the composite and the
 * card would quietly publish a different split from the page it links to.
 *
 * League mode is deliberately NOT applied. A card is a public preview and the
 * roster behind a league comparison is one person's; a shared link must never
 * leak what somebody's team looks like to everyone who sees the post.
 *
 * `?lens=`, `?format=`, and `?source=` are honored so a shared link and its
 * preview match. A link that names neither gets the site defaults, never the
 * visitor's own settings.
 *
 * RATE LIMITED, as some other OG routes are, because this one is not a single
 * cheap row read. Every call runs the full comparison including the projection
 * pass, and the URL space is every ordered pair of players crossed with three
 * lenses, so the CDN cache in front of it can be walked straight past. The limit
 * is generous enough that no real crawler will ever see it: a social preview
 * fetches one card once. Exceeding it returns 429 with no-store rather than a
 * placeholder image, so a throttled response never gets cached in place of a
 * real card.
 */
const RATE_BUCKET = "og_breakdown";
const RATE_WINDOW_SECONDS = 60;
const RATE_MAX = 20;

/** Fails closed: a limit we cannot evaluate is not a limit that passes. */
async function claimSlot(request: Request): Promise<boolean> {
  try {
    const actorKey = await resolveRateLimitActorKey(request);
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("try_claim_rate_limit" as never, {
      p_bucket: RATE_BUCKET,
      p_key: actorKey,
      p_max_requests: RATE_MAX,
      p_window_seconds: RATE_WINDOW_SECONDS,
    } as never);
    if (error) throw new Error(error.message);
    return Boolean(data);
  } catch (err) {
    console.error("[og/breakdown] rate-limit check failed", err);
    return false;
  }
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ a: string; b: string }> },
) {
  const { a: slugA, b: slugB } = await params;
  if (!SLUG_PATTERN.test(slugA ?? "") || !SLUG_PATTERN.test(slugB ?? "")) {
    return notFoundImage("Invalid comparison");
  }

  if (!(await claimSlot(request))) {
    return new Response("Too many requests", {
      status: 429,
      headers: { "cache-control": "no-store", "retry-after": String(RATE_WINDOW_SECONDS) },
    });
  }

  const url = new URL(request.url);
  const lensParam = url.searchParams.get("lens");
  const lens = isLensId(lensParam) ? lensParam : DEFAULT_LENS;

  // The format and source are settled here from the address and the site
  // defaults, so the loader never reads the visitor's own. The admin client reads only the service-role-only Power Pulse settings row, exactly as
  // the page's analysis pass does.
  const supabase = await createClient();

  let result;
  let condition: string | null = null;
  try {
    const settings = await sharePictureSettings(supabase, url);
    const lookup = await loadBreakdownPair(supabase, slugA, slugB, {
      formatParam: settings.formatSlug,
      sourceParam: settings.sourceSlug,
      lens,
    });
    if (!lookup.ok) {
      // A defender is refused in words rather than drawn as a card of zeros
      // (plan R-23, IDP-127).
      if (lookup.refusedSlugs && lookup.refusedSlugs.length > 0) {
        return notFoundImage("Defensive players are not compared here");
      }
      return notFoundImage("Players not found");
    }

    const failed = new Set<BreakdownRead>(lookup.failedReads);
    const core = lookup.result;
    const context = core.context;
    const pulseSettings = await loadPowerPulseSettings(createAdminClient());
    const extras = await loadBreakdownExtras(
      supabase,
      [core.a, core.b].map((p) => ({
        id: p.id,
        position: p.position,
        team: p.team,
        injuryStatus: p.injuryStatus,
        overallRank: p.overallRank,
      })),
      {
        scoringKey: context.scoringKey,
        formatConfigId: context.formatConfigId,
        valueSource: context.sourceSlug,
        isDynasty: context.isDynasty,
        isSuperflex: context.isSuperflex,
        tePremiumPerReception: lookup.tePremiumPerReception ?? 0,
      },
      pulseSettings,
      (read) => void failed.add(read),
    );

    // A card that names a leader from half the figures would be shared as fact.
    if (affectsEdge([...failed])) return loadFailureImage();

    const extrasA = mergeMarket(core.a, extras.get(core.a.id) ?? EMPTY_EXTRAS);
    const extrasB = mergeMarket(core.b, extras.get(core.b.id) ?? EMPTY_EXTRAS);
    condition = unconfirmedCondition(
      [
        { player: core.a, extras: extrasA, league: null },
        { player: core.b, extras: extrasB, league: null },
      ],
      lens,
    );
    result = assembleBreakdown({
      a: core.a,
      b: core.b,
      extrasA,
      extrasB,
      leagueA: null,
      leagueB: null,
      lens,
      valueIsBeacon: context.valueIsBeacon,
      context,
    });
  } catch (err) {
    console.error("[og/breakdown] load failed", err);
    return loadFailureImage();
  }

  const { a, b, edge } = result;
  const leaderName = edge.leader === "a" ? a.name : edge.leader === "b" ? b.name : null;
  const headline = edge.leader === "even" ? "Toss-Up" : `${edge.label}: ${leaderName}`;

  const drivers = pairLeaderDrivers(edge);
  const driverLine =
    edge.leader === "even"
      ? "Graded out even across every category we measure"
      : drivers.length > 0
        ? `Driven by ${drivers.join(" and ").toLowerCase()}`
        : "Weighted across every category we measure";

  const lensLabel =
    lens === "dynasty" ? "Dynasty" : lens === "win-now" ? "Win now" : "This week";

  // Contributions arrive sorted by absolute pull, so the first three are the
  // categories that actually built the margin.
  const topMovers = edge.contributions
    .filter((c) => Math.abs(c.contribution) >= 0.002)
    .slice(0, 3);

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
          padding: 56,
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

        {/* Brand wordmark + lens */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 24,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <OgBrandMark size={32} />
            <p style={{ fontSize: 20, color: INK_SUBTLE, margin: 0 }}>Beacon Breakdown</p>
          </div>
          <p
            style={{
              ...OG_MONO_STYLE,
              fontSize: 18,
              color: INK_MUTED,
              margin: 0,
              textTransform: "uppercase",
              letterSpacing: 3,
            }}
          >
            {lensLabel}
          </p>
        </div>

        {/* The two players */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 24,
          }}
        >
          <PlayerBlock
            name={a.name}
            position={a.position}
            team={a.team}
            sleeperId={a.sleeperId}
            pct={edge.aPct}
            color={edge.leader === "a" ? LAMP : INK}
            align="flex-start"
          />
          <p
            style={{
              ...OG_MONO_STYLE,
              fontSize: 30,
              color: INK_SUBTLE,
              margin: 0,
              letterSpacing: 2,
            }}
          >
            VS
          </p>
          <PlayerBlock
            name={b.name}
            position={b.position}
            team={b.team}
            sleeperId={b.sleeperId}
            pct={edge.bPct}
            color={edge.leader === "b" ? LAMP : INK}
            align="flex-end"
          />
        </div>

        {/* The split meter */}
        <div
          style={{
            display: "flex",
            width: "100%",
            height: 18,
            overflow: "hidden",
            border: `1px solid ${LINE}`,
            marginTop: 22,
          }}
        >
          <div
            style={{
              width: `${edge.aPct}%`,
              background: VIOLET_INK,
            }}
          />
          <div
            style={{
              width: `${edge.bPct}%`,
              background: INK,
            }}
          />
        </div>

        {/* Verdict */}
        <div style={{ display: "flex", flexDirection: "column", flex: 1, marginTop: 26 }}>
          <h1
            style={{
              ...OG_DISPLAY_STYLE,
              // Smaller with a condition under it, which can take two lines.
              fontSize: condition ? 50 : headline.length > 30 ? 62 : 76,
              margin: 0,
              lineHeight: 1.05,
            }}
          >
            {clip(headline, 44)}
          </h1>
          <p style={{ fontSize: 26, color: INK_MUTED, margin: "14px 0 0 0" }}>
            {clip(driverLine, 72)}
          </p>
          {condition && (
            <p style={{ fontSize: 20, lineHeight: 1.25, color: INK_MUTED, margin: "8px 0 0 0" }}>
              {condition}
            </p>
          )}

          {/* The itemized margin, so the card carries the same "show your work"
              claim the page makes rather than just asserting a winner. */}
          {topMovers.length > 0 && (
            <div style={{ display: "flex", gap: 12, marginTop: 22, flexWrap: "wrap" }}>
              {topMovers.map((m) => (
                <div
                  key={m.key}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    padding: "10px 24px 0 0",
                    borderTop: `3px solid ${LINE}`,
                    }}
                >
                  <p style={{ fontSize: 17, color: INK_SUBTLE, margin: 0 }}>
                    {clip(m.label, 26)}
                  </p>
                  <p
                    style={{
                      ...OG_MONO_STYLE,
                      fontSize: 22,
                      color: m.contribution > 0 ? VIOLET_INK : INK,
                      margin: "4px 0 0 0",
                    }}
                  >
                    {`${Math.abs(m.contribution * 100).toFixed(1)} pts`}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}
        >
          <p style={{ ...OG_MONO_STYLE, fontSize: 19, color: INK_SUBTLE, margin: 0 }}>
            {edge.metricsUsed} categories scored
          </p>
          <p style={{ ...OG_MONO_STYLE, fontSize: 19, color: INK_SUBTLE, margin: 0 }}>ffbeacon.com</p>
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

function PlayerBlock({
  name,
  position,
  team,
  sleeperId,
  pct,
  color,
  align,
}: {
  name: string;
  position: string;
  team: string | null;
  sleeperId: string | null;
  pct: number;
  color: string;
  align: "flex-start" | "flex-end";
}) {
  const headshot = sleeperId && position !== "DEF" ? `${PLAYER_IMAGE_BASE}/${sleeperId}.jpg` : null;
  const meta = [position?.toUpperCase(), team].filter(Boolean).join(", ");

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: align,
        flex: 1,
        minWidth: 0,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 16,
          flexDirection: align === "flex-end" ? "row-reverse" : "row",
        }}
      >
        {headshot ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={headshot}
            alt=""
            width={112}
            height={112}
            style={{
              width: 112,
              height: 112,
              objectFit: "cover",
              border: `3px solid ${color}`,
              background: BG_BASE,
            }}
          />
        ) : (
          <div
            style={{
              width: 112,
              height: 112,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              ...OG_MONO_STYLE,
              fontSize: 38,
              color,
              border: `3px solid ${color}`,
            }}
          >
            {(position || "?").slice(0, 3).toUpperCase()}
          </div>
        )}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: align,
            minWidth: 0,
          }}
        >
          <p style={{ ...OG_MONO_STYLE, fontSize: 44, color, margin: 0, lineHeight: 1 }}>{pct}%</p>
          <p
            style={{
              ...OG_DISPLAY_STYLE,
              fontSize: 36,
              margin: "8px 0 0 0",
              lineHeight: 1.1,
              textAlign: align === "flex-end" ? "right" : "left",
            }}
          >
            {clip(name, 20)}
          </p>
          {meta && <p style={{ fontSize: 19, color: INK_SUBTLE, margin: "4px 0 0 0" }}>{meta}</p>}
        </div>
      </div>
    </div>
  );
}

/**
 * A read failed, which the next request may not. Nothing may keep this answer,
 * or it would stand in for the real card after the database is back.
 */
function loadFailureImage(): Response {
  return notFoundImage("Comparison unavailable", { status: 503, cache: "no-store" });
}

function notFoundImage(
  reason: string,
  { status, cache }: { status: number; cache: string } = {
    status: 404,
    cache: "public, max-age=60, s-maxage=300",
  },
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
        <p style={{ fontSize: 24, color: INK_MUTED, marginTop: 16 }}>{reason}</p>
      </div>
    ),
    { ...SIZE, fonts: OG_FONTS, status, headers: { "Cache-Control": cache } },
  );
}

function clip(s: string, n: number): string {
  if (s.length <= n) return s;
  return s.slice(0, n - 1) + "...";
}
