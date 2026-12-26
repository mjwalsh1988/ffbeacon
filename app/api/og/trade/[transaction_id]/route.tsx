import {
  hasNoPricedAsset,
  NO_VERDICT_LABEL,
  partialGradeNote,
  ungradedReason,
} from "@/lib/trade-grading/partial";
import { ImageResponse } from "next/og";
import { formatTeamLabel } from "@/lib/team-label";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import { createAdminClient } from "@/lib/supabase/server";
import { resolveLeagueContext } from "@/lib/league-format-resolution";
import { analyzeTrade, type TradeAnalysis } from "@/lib/trade-analyzer";
import { analyzeLeagueTrades, type LeagueTradeSignalCheck } from "@/lib/league-signal-check";
import { buildPickPositionResolver } from "@/lib/league-pick-position";
import { FFBEACON_SOURCE_DISPLAY } from "@/lib/signal-check/format";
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

const RATE_WINDOW_SECONDS = 60;
/**
 * Fresh draws per caller, the same as the league pictures. Social networks
 * fetch from a few shared addresses, so it is well above one reader's use.
 */
const RATE_MAX = 60;

/**
 * GET /api/og/trade/[transaction_id]
 *
 * 1200x630 OG image for a single trade. Renders both sides with values and
 * the verdict, built the way the transactions page builds that trade so the
 * picture cannot contradict it: the Signal Check grade (FF Beacon values) when
 * it grades the trade, otherwise the plain analyzer on the reader's source
 * (?source=), each pick priced by lib/pick-pricing.ts.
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

  if (!/^\d{1,64}$/.test(txId)) {
    return new Response("Invalid transaction id", { status: 400 });
  }
  if (!(await claimRateLimitSlot({ bucket: "og_trade", max: RATE_MAX, windowSeconds: RATE_WINDOW_SECONDS }))) {
    return new Response("Too many requests", {
      status: 429,
      headers: { "cache-control": "no-store", "retry-after": String(RATE_WINDOW_SECONDS) },
    });
  }

  const supabase = createAdminClient();
  // A failed read is not an empty answer: it is said in words and never cached,
  // so the next request reads again.
  try {
  const { data: txRow, error: txError } = await supabase
    .from("league_transactions")
    .select(
      "id, sleeper_transaction_id, type, week, season, adds, draft_picks, league_id, created_at_sleeper",
    )
    .eq("sleeper_transaction_id", txId)
    .maybeSingle();
  if (txError) throw new Error(`league_transactions read failed: ${txError.message}`);
  if (!txRow) return notFoundImage("Trade not found");
  if (txRow.type !== "trade") {
    return notFoundImage("Not a trade transaction");
  }

  const { data: league, error: leagueError } = await supabase
    .from("leagues")
    .select("id, name, season, metadata")
    .eq("id", txRow.league_id)
    .maybeSingle();
  if (leagueError) throw new Error(`leagues read failed: ${leagueError.message}`);
  if (!league) return notFoundImage("League not found");

  const sleeperLeague = (league.metadata ?? {}) as unknown as SleeperLeague;

  // Build roster identities for the analyzer
  const [{ data: rosterRows, error: rosterError }, { data: userRows, error: userError }] = await Promise.all([
    supabase
      .from("rosters")
      .select("sleeper_roster_id, owner_user_id")
      .eq("league_id", league.id),
    supabase
      .from("league_users")
      .select("sleeper_user_id, display_name, team_name, avatar")
      .eq("league_id", league.id),
  ]);
  if (rosterError || userError) throw new Error("team names read failed");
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
  const adds = (txRow.adds as Record<string, number> | null) ?? null;
  const leagueLine = `${clip(league.name, 40)}, ${league.season}`;

    const rosterLabels: Record<number, string> = {};
    for (const [rosterId, identity] of Object.entries(rosterIdentities)) {
      rosterLabels[Number(rosterId)] = identity.teamName;
    }
    const graded = await analyzeLeagueTrades(supabase, {
      sleeperLeague,
      trades: [
        {
          sleeperTransactionId: txId,
          adds,
          draftPicks,
          createdAtSleeper: txRow.created_at_sleeper,
        },
      ],
      rosterLabels,
      leagueRowId: league.id,
      // The image is cached for an hour.
      throwOnReadError: true,
    });
    const card = graded.results.get(txId);
    if (card) return tradeImage(leagueLine, gradedModel(card));

    const context = await resolveLeagueContext(supabase, sleeperLeague, sourceParam);
    if (context.coverage === "none") {
      return notFoundImage("No value data available for this league");
    }

    // The same price inputs the page uses. No board loader: an OG route must
    // stay cheap, and a live startup seat renders as unpriced rather than
    // paying for a full board fetch.
    const [slotIndex, pickPositions, startupIndex] = await Promise.all([
      loadLeagueDraftSlots(supabase, league.id),
      buildPickPositionResolver(supabase, league.id, { throwOnError: true }),
      graded.startupIndex ??
        loadStartupPickIndex(supabase, {
          throwOnError: true,
          leagueRowId: league.id,
          formatSlug: context.formatSlug,
          picks: collectStartupPickQueries(draftPicks, txRow.created_at_sleeper),
        }),
    ]);

    const analysis = await analyzeTrade(supabase, {
      leagueRowId: league.id,
      adds,
      draftPicks,
      rosterIdentities,
      slotIndex,
      pickPositions,
      startupIndex,
      tradedAtSleeper: txRow.created_at_sleeper,
      context: {
        formatConfigId: context.formatConfigId,
        formatSlug: context.formatSlug,
        formatDisplay: context.formatDisplay,
        sourceSlug: context.sourceSlug,
        sourceDisplay: context.sourceDisplay,
        pickSourceSlug: context.pickBackup?.slug ?? null,
        pickSourceDisplay: context.pickBackup?.display ?? null,
      },
    });

    if (!analysis || analysis.sides.length === 0) {
      return notFoundImage("Trade has no analyzable assets");
    }
    return tradeImage(leagueLine, analyzedModel(analysis));
  } catch (err) {
    console.error("[og/trade] values could not be loaded", txId, err);
    return messageImage("Trade values could not be loaded. Try again soon.", 503, "no-store");
  }
}

type ImageRow = {
  key: string;
  name: string;
  tag: string | null;
  /** Words for an unpriced asset; null when the card hides raw values. */
  value: string | null;
};

type ImageModel = {
  kicker: string;
  headline: string;
  /** Why there is no verdict, under the headline. */
  note?: string;
  sides: Array<{
    key: string;
    title: string;
    total: string | null;
    isWinner: boolean;
    rows: ImageRow[];
    /** "2 players and 1 pick", for a trade too wide to list piece by piece. */
    counts?: string;
  }>;
  footer: string;
};

const UNPRICED = "No market value";

/** The Signal Check card, figure for figure. */
function gradedModel({ view }: LeagueTradeSignalCheck): ImageModel {
  const title = (side: (typeof view.sides)[number]) =>
    side.teamLabel || `Side ${side.side.toUpperCase()}`;
  const winner = view.sides.find((s) => s.side === view.winnerSide) ?? null;
  return {
    kicker: view.graded === false ? "Trade" : `Trade, ${view.marginPct}% value margin`,
    headline: winner ? winnerHeadline(view.verdictLabel, title(winner)) : view.verdictLabel,
    sides: view.sides.map((s) => {
      const rows: ImageRow[] = s.assets.map((a, i) => ({
        key: `${s.side}-${i}`,
        name: a.name,
        // An estimated pick slot is never left to read as a fact.
        tag: a.detail?.startsWith("Draft pick")
          ? a.detail.includes("projected")
            ? "projected"
            : null
          : a.detail,
        value: a.noValue ? UNPRICED : a.value === null ? null : formatNumber(a.value),
      }));
      // The consolidation credit is part of the total, so it is listed too.
      const credit =
        s.adjustment !== null
          ? formatNumber(s.adjustment)
          : s.adjustmentPct !== null
            ? `${s.adjustmentPct}%`
            : null;
      return {
        key: s.side,
        title: title(s),
        total: s.total === null ? null : formatNumber(s.total),
        isWinner: view.winnerSide === s.side,
        rows:
          view.adjustmentLabel && credit
            ? [{ key: `${s.side}-credit`, name: view.adjustmentLabel, tag: null, value: credit }, ...rows]
            : rows,
      };
    }),
    footer: `Values via ${FFBEACON_SOURCE_DISPLAY}, ${view.formatDisplay}${
      view.partial ? `. ${partialGradeNote(view.unpricedCount)}` : ""
    }`,
  };
}

/**
 * The verdict is admin-written wording that may end in its own punctuation,
 * which is taken off before the colon. A long team name is cut so the headline
 * leaves room for the sides.
 */
function winnerHeadline(verdict: string, team: string): string {
  return `${verdict.replace(/[\s.,:;!?]+$/, "")}: ${clip(team, 30)}`;
}

/** The plain analyzer row, for a trade Signal Check does not grade: no winner. */
function analyzedModel(analysis: TradeAnalysis): ImageModel {
  const { context } = analysis;
  return {
    kicker: "Trade",
    headline: NO_VERDICT_LABEL,
    note: ungradedReason(analysis.sides.length, analysis.noPricedSide, analysis.unvaluedPicks),
    sides: analysis.sides.map((side) => ({
      key: String(side.rosterId),
      title: side.teamName,
      total: hasNoPricedAsset(side) ? UNPRICED : formatNumber(side.totalValue),
      isWinner: false,
      counts: `${plural(side.players.length, "player")} and ${plural(side.picks.length, "pick")}`,
      rows: [
        ...side.players.map((p) => ({
          key: `p-${p.sleeperId}`,
          name: p.name,
          tag: p.position,
          value: p.noValue ? UNPRICED : formatNumber(p.value),
        })),
        ...side.picks.map((pick, i) => ({
          key: `pick-${i}`,
          name: `${pick.season} R${pick.pickLabel ?? pick.round}`,
          tag: pick.pickLabel
            ? null
            : pick.positionEstimated
              ? `projected ${pick.pickPosition}`
              : pick.pickPosition,
          value: pick.noValue ? UNPRICED : formatNumber(pick.value),
        })),
      ],
    })),
    footer: `Values via ${context.sourceDisplay}, ${context.formatDisplay}${
      context.pickSourceDisplay
        ? `, ${context.pickSourcePartial ? "some " : ""}picks via ${context.pickSourceDisplay}`
        : ""
    }${analysis.partial ? `. ${partialGradeNote(analysis.unpricedCount)}` : ""}`,
  };
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function tradeImage(leagueLine: string, model: ImageModel): Response {
  // Every team is drawn. Three get narrower columns with shorter names; past
  // three, columns are unreadable, so each team is one line of words.
  const narrow = model.sides.length === 3;
  const listed = model.sides.length > 3;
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
            height: 3,
            background: OG_COLORS.ink,
          }}
        />

        {/* Brand + league */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <OgBrandMark size={28} />
          </div>
          <p style={{ fontSize: 16, color: INK_MUTED, margin: 0 }}>
            {leagueLine}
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
          {model.kicker}
        </p>
        <h1
          style={{
            ...OG_DISPLAY_STYLE,
            fontSize: 64,
            lineHeight: 1.05,
            margin: model.note ? "8px 0 8px 0" : "8px 0 24px 0",
            alignSelf: "flex-start",
            background: OG_COLORS.lamp,
            color: OG_COLORS.onLamp,
            padding: "0 14px",
          }}
        >
          {model.headline}
        </h1>
        {model.note ? (
          <p style={{ fontSize: 20, color: INK, margin: "0 0 16px 0" }}>{model.note}</p>
        ) : null}

        {/* Trade sides */}
        {listed ? (
          <div style={{ display: "flex", flexDirection: "column", flex: 1, borderTop: `3px solid ${LINE}` }}>
            {model.sides.map((side) => (
              <p
                key={side.key}
                style={{ fontSize: model.sides.length > 8 ? 16 : 24, color: INK, margin: "4px 0 0 0" }}
              >
                {[
                  clip(side.title, 30),
                  side.counts,
                  side.total === UNPRICED
                    ? "total: no market value"
                    : side.total && `total ${side.total}`,
                ]
                  .filter(Boolean)
                  .join(", ")}
              </p>
            ))}
          </div>
        ) : (
        <div
          style={{
            display: "flex",
            gap: 24,
            flex: 1,
          }}
        >
          {model.sides.map((side) => (
            <div
              key={side.key}
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                padding: "16px 0 0 0",
                borderTop: `${side.isWinner ? 6 : 3}px solid ${LINE}`,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
                <p
                  style={{
                    ...OG_DISPLAY_STYLE,
                    fontSize: narrow ? 24 : 32,
                    color: INK,
                    margin: 0,
                  }}
                >
                  {clip(side.title, narrow ? 18 : 30)}
                </p>
                {side.total !== null && (
                  <p
                    style={
                      // Words are set smaller than a figure, so they fit the column.
                      side.total === UNPRICED
                        ? { fontSize: 18, color: INK_MUTED, margin: 0 }
                        : { ...OG_MONO_STYLE, fontSize: narrow ? 22 : 28, color: INK, margin: 0 }
                    }
                  >
                    {side.total}
                  </p>
                )}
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
                {side.rows.slice(0, 4).map((row) => (
                  <div
                    key={row.key}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: narrow ? 14 : 18,
                      color: INK,
                    }}
                  >
                    <p style={{ margin: 0 }}>
                      {clip(row.name, narrow ? 18 : 22)}
                      {row.tag ? (
                        <span style={{ color: INK_SUBTLE, marginLeft: 6 }}>{row.tag}</span>
                      ) : null}
                    </p>
                    {row.value === UNPRICED ? (
                      // Words, never a "0" (plan IDP-126).
                      <p style={{ margin: 0, color: OG_COLORS.muted }}>{row.value}</p>
                    ) : (
                      <p style={{ ...OG_MONO_STYLE, margin: 0, color: INK_MUTED }}>{row.value}</p>
                    )}
                  </div>
                ))}
                {side.rows.length > 4 && (
                  <p style={{ fontSize: 14, color: INK_SUBTLE, margin: 0 }}>
                    +{side.rows.length - 4} more
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
        )}

        <p style={{ fontSize: 14, color: INK_SUBTLE, marginTop: 16 }}>{model.footer}</p>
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

function notFoundImage(reason: string): Response {
  return messageImage(reason, 404, "public, max-age=60, s-maxage=300");
}

function messageImage(reason: string, status: number, cacheControl: string): Response {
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
    { ...SIZE, fonts: OG_FONTS, status, headers: { "Cache-Control": cacheControl } },
  );
}

function clip(s: string, n: number): string {
  if (s.length <= n) return s;
  return s.slice(0, n - 1) + "...";
}

function formatNumber(n: number): string {
  return Math.round(n).toLocaleString();
}
