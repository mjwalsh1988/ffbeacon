import { partialGradeNote } from "@/lib/trade-grading/partial";
import { ImageResponse } from "next/og";
import { formatTeamLabel } from "@/lib/team-label";
import { createAdminClient } from "@/lib/supabase/server";
import { resolveLeagueContext } from "@/lib/league-format-resolution";
import { analyzeTrade } from "@/lib/trade-analyzer";
import { loadLeagueDraftSlots } from "@/lib/league-pick-slots";
import { loadStartupPickIndex, collectStartupPickQueries } from "@/lib/league-startup-picks";
import type { SleeperLeague } from "@/lib/sleeper";
import { OG_FONT_FAMILY, OG_FONTS } from "@/lib/og/assets";
import { OgBrandMark, OG_COLORS, OG_DISPLAY_STYLE, OG_MONO_STYLE } from "@/lib/og/brand";

export const runtime = "nodejs";

const SIZE = { width: 1200, height: 630 } as const;
const BG = OG_COLORS.ground;
const INK = OG_COLORS.ink;
const INK_MUTED = OG_COLORS.muted;
const INK_SUBTLE = OG_COLORS.muted;
const LINE = OG_COLORS.ink;

/**
 * GET /api/og/trade/[transaction_id]
 *
 * 1200x630 OG image for a single trade. Renders both sides with values
 * and the differential / verdict. Uses the league's contextual format
 * resolution (player values from selected source, pick values always
 * from KTC per CLAUDE.md).
 *
 * The transaction_id is the Sleeper-side transaction id (string),
 * matched in league_transactions.sleeper_transaction_id. We don't
 * require league_id because the transaction id is globally unique on
 * Sleeper's side AND we can look up its league via the FK.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ transaction_id: string }> },
) {
  const { transaction_id: txId } = await params;
  const url = new URL(request.url);
  const sourceParam = url.searchParams.get("source");

  if (!txId || txId.length > 64) {
    return new Response("Invalid transaction id", { status: 400 });
  }

  const supabase = createAdminClient();
  const { data: txRow } = await supabase
    .from("league_transactions")
    .select(
      "id, sleeper_transaction_id, type, week, season, adds, draft_picks, league_id, created_at_sleeper",
    )
    .eq("sleeper_transaction_id", txId)
    .maybeSingle();
  if (!txRow) return notFoundImage("Trade not found");
  if (txRow.type !== "trade") {
    return notFoundImage("Not a trade transaction");
  }

  const { data: league } = await supabase
    .from("leagues")
    .select("id, name, season, metadata")
    .eq("id", txRow.league_id)
    .maybeSingle();
  if (!league) return notFoundImage("League not found");

  const sleeperLeague = (league.metadata ?? {}) as unknown as SleeperLeague;
  const context = await resolveLeagueContext(supabase, sleeperLeague, sourceParam);
  if (context.coverage === "none") {
    return notFoundImage("No value data available for this league");
  }

  // Build roster identities for the analyzer
  const [{ data: rosterRows }, { data: userRows }] = await Promise.all([
    supabase
      .from("rosters")
      .select("sleeper_roster_id, owner_user_id")
      .eq("league_id", league.id),
    supabase
      .from("league_users")
      .select("sleeper_user_id, display_name, team_name, avatar")
      .eq("league_id", league.id),
  ]);
  const userBySleeperId = new Map(userRows?.map((u) => [u.sleeper_user_id, u]) ?? []);
  const rosterIdentities: Record<
    number,
    { teamName: string; ownerHandle: string | null; avatarId: string | null }
  > = {};
  for (const r of rosterRows ?? []) {
    const u = r.owner_user_id ? userBySleeperId.get(r.owner_user_id) : null;
    rosterIdentities[r.sleeper_roster_id] = {
      teamName: formatTeamLabel({
        teamName: u?.team_name,
        username: u?.display_name,
        sleeperRosterId: r.sleeper_roster_id,
      }),
      ownerHandle: u?.display_name ?? null,
      avatarId: u?.avatar ?? null,
    };
  }

  const draftPicks = Array.isArray(txRow.draft_picks) ? (txRow.draft_picks as unknown[]) : [];

  // The shared image has to price a startup pick the same way the page does, or
  // a card and the trade it links to would disagree about the same deal. No
  // board loader: an OG route must stay cheap, and a live startup seat renders
  // as unpriced rather than paying for a full board fetch.
  const [slotIndex, startupIndex] = await Promise.all([
    loadLeagueDraftSlots(supabase, league.id),
    loadStartupPickIndex(supabase, {
      leagueRowId: league.id,
      formatSlug: context.formatSlug,
      picks: collectStartupPickQueries(draftPicks, txRow.created_at_sleeper),
    }),
  ]);

  const analysis = await analyzeTrade(supabase, {
    leagueRowId: league.id,
    adds: (txRow.adds as Record<string, number> | null) ?? null,
    draftPicks,
    rosterIdentities,
    slotIndex,
    startupIndex,
    tradedAtSleeper: txRow.created_at_sleeper,
    context: {
      formatConfigId: context.formatConfigId,
      formatSlug: context.formatSlug,
      formatDisplay: context.formatDisplay,
      sourceSlug: context.sourceSlug,
      sourceDisplay: context.sourceDisplay,
      pickSourceSlug: context.pickSource?.slug ?? null,
      pickSourceDisplay: context.pickSource?.display ?? null,
    },
  });

  if (!analysis || analysis.sides.length === 0) {
    return notFoundImage("Trade has no analyzable assets");
  }

  const winnerSide = analysis.verdict.winnerRosterId
    ? (analysis.sides.find((s) => s.rosterId === analysis.verdict.winnerRosterId) ?? null)
    : null;
  // Both halves, matching the in-app verdict line: team names rotate through a
  // season and handles do not, and a card that outlives the name it was made
  // with should still say who won.
  const winnerName = winnerSide ? winnerSide.teamName : null;
  const verdictText = buildVerdictText(analysis.verdict, winnerName);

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
          padding: 48,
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
            height: 6,
            background: OG_COLORS.ink,
          }}
        />

        {/* Brand + league */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <OgBrandMark size={28} />
          </div>
          <p style={{ fontSize: 16, color: INK_MUTED, margin: 0 }}>
            {clip(league.name, 40)}, {league.season}
          </p>
        </div>

        <p
          style={{
            ...OG_MONO_STYLE,
            fontSize: 16,
            color: INK_MUTED,
            margin: 0,
            textTransform: "uppercase",
            letterSpacing: 3,
          }}
        >
          Trade
        </p>
        <h1
          style={{
            ...OG_DISPLAY_STYLE,
            fontSize: 64,
            lineHeight: 1.05,
            margin: "8px 0 24px 0",
            alignSelf: "flex-start",
            background: OG_COLORS.lamp,
            color: OG_COLORS.onLamp,
            padding: "0 14px",
          }}
        >
          {verdictText}
        </h1>

        {/* Trade sides */}
        <div
          style={{
            display: "flex",
            gap: 24,
            flex: 1,
          }}
        >
          {analysis.sides.slice(0, 2).map((side) => {
            const isWinner =
              analysis.verdict.winnerRosterId != null &&
              side.rosterId === analysis.verdict.winnerRosterId;
            return (
              <div
                key={side.rosterId}
                style={{
                  flex: 1,
                  display: "flex",
                  flexDirection: "column",
                  padding: "16px 0 0 0",
                  borderTop: `${isWinner ? 6 : 3}px solid ${LINE}`,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                  <p
                    style={{
                      ...OG_DISPLAY_STYLE,
                      fontSize: 32,
                      color: INK,
                      margin: 0,
                    }}
                  >
                    {clip(side.teamName, 30)}
                  </p>
                  <p
                    style={{
                      ...OG_MONO_STYLE,
                      fontSize: 28,
                      color: INK,
                      margin: 0,
                    }}
                  >
                    {formatNumber(side.totalValue)}
                  </p>
                </div>
                <p
                  style={{
                    fontSize: 12,
                    color: INK_SUBTLE,
                    margin: "2px 0 12px 0",
                    textTransform: "uppercase",
                    letterSpacing: 2,
                  }}
                >
                  Acquired
                </p>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {side.players.slice(0, 4).map((p) => (
                    <div
                      key={`${side.rosterId}-p-${p.sleeperId}`}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: 18,
                        color: INK,
                      }}
                    >
                      <p style={{ margin: 0 }}>
                        {clip(p.name, 22)}
                        {p.position ? (
                          <span style={{ color: INK_SUBTLE, marginLeft: 6 }}>
                            {p.position}
                          </span>
                        ) : null}
                      </p>
                      {p.noValue ? (
                        // Words, never a "0" (plan IDP-126): no value source
                        // prices this player.
                        <p style={{ margin: 0, color: OG_COLORS.muted }}>No market value</p>
                      ) : (
                        <p style={{ ...OG_MONO_STYLE, margin: 0, color: INK_MUTED }}>
                          {formatNumber(p.value)}
                        </p>
                      )}
                    </div>
                  ))}
                  {side.picks.slice(0, 4).map((pick, pi) => (
                    <div
                      key={`${side.rosterId}-pick-${pi}`}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: 18,
                        color: INK,
                      }}
                    >
                      <p style={{ margin: 0 }}>
                        {pick.season} R{pick.pickLabel ?? pick.round}
                        {!pick.pickLabel && (
                          <span style={{ color: INK_SUBTLE, marginLeft: 6 }}>
                            {pick.pickPosition}
                          </span>
                        )}
                      </p>
                      <p style={{ ...OG_MONO_STYLE, margin: 0, color: INK_MUTED }}>
                        {formatNumber(pick.value)}
                      </p>
                    </div>
                  ))}
                  {side.players.length + side.picks.length > 4 && (
                    <p style={{ fontSize: 14, color: INK_SUBTLE, margin: 0 }}>
                      +{side.players.length + side.picks.length - 4} more
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <p style={{ fontSize: 14, color: INK_SUBTLE, marginTop: 16 }}>
          Values via {context.sourceDisplay}, {context.formatDisplay}
          {context.pickSource && context.pickSource.slug !== context.sourceSlug
            ? `, picks via ${context.pickSource.display}`
            : ""}
          {analysis.partial ? `. ${partialGradeNote(analysis.unpricedCount)}` : ""}
        </p>
        <p
          style={{
            position: "absolute",
            bottom: 24,
            right: 48,
            fontSize: 16,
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

function buildVerdictText(
  verdict: { label: string; differentialPct: number },
  winnerName: string | null,
): string {
  if (verdict.label === "Even trade") return "Even trade";
  if (verdict.label === "No verdict") return "No verdict: one side has no priced piece";
  if (!winnerName) return verdict.label;
  if (verdict.label === "Slight edge") {
    return `Slight edge to ${winnerName}`;
  }
  return `${winnerName} won the trade`;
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

function clip(s: string, n: number): string {
  if (s.length <= n) return s;
  return s.slice(0, n - 1) + "...";
}

function formatNumber(n: number): string {
  return Math.round(n).toLocaleString();
}
