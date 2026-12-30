import { createAdminClient } from "@/lib/supabase/server";
import { isValidLeagueId } from "@/lib/on-the-clock/validation";
import { ledgerEmptyState, loadManagerLedgerView } from "@/lib/league-manager-ledger-data";
import { ledgerRulesFromSettings } from "@/lib/manager-ledger/rules";
import { buildLedgerShareCard } from "@/lib/manager-ledger/share";
import { ledgerWords } from "@/components/manager-ledger/format";
import { clip } from "@/lib/og/display-name";
import { renderHeadlineCard } from "@/lib/og/headline-card";
import { renderRankingCard } from "@/lib/og/ranking-card";
import { refuseOverPictureLimit } from "@/lib/og/picture-request";

export const runtime = "nodejs";

/**
 * GET /api/og/decisions/[league_id]
 *
 * 1200x630 share card for a league's Manager Decisions page (the Manager
 * Ledger): the league-wide figures the page opens with at the left, and the
 * top five of its leaderboard at the right, in the page's own order (the share
 * of their own points each manager started, or points rank in best ball). FF
 * Beacon brand only: the night palette, the brand faces, the wordmark.
 *
 * Content comes from buildLedgerShareCard, the same object the page's copy
 * button reads back as a sentence, so the picture and its description cannot
 * disagree.
 *
 * READS STORED ROWS ONLY. loadManagerLedgerView reads
 * league_manager_ledger_cache and the identity tables; this route never calls
 * refreshManagerLedger and never starts a league sync, so a crawler fetching
 * the card cannot make the site grade a season or call Sleeper.
 *
 * NO SOURCE AND NO FORMAT. Every figure is points scored under the league's
 * own scoring, so resolveLeagueContext is not called (the same reasoning as
 * the matchup and Positional WAR cards). The league's own Sleeper settings do
 * decide the wording (chopped, best ball, median game), through the same
 * ledgerRulesFromSettings and ledgerWords the page uses. The route takes no
 * query parameters: anything in the query string is redirected away, so a junk
 * query cannot mint a second cache entry.
 *
 * Cached ten minutes at the edge. A league with no stored ledger or no
 * finished week gets a short cache, so the real card replaces the waiting one
 * once there is one. A failed read is a 503 that nothing keeps.
 */

const LONG_CACHE = "public, s-maxage=600, stale-while-revalidate=600";
const SHORT_CACHE = "public, s-maxage=300, stale-while-revalidate=600";

function placeholder(top: string, bottom: string, subhead: string, cache = SHORT_CACHE) {
  return renderHeadlineCard(
    {
      eyebrow: "League Pulse Decisions",
      headlineTop: top,
      headlineBottom: bottom,
      subhead,
      footerLeft: "ffbeacon.com/tools/league-pulse",
      badge: "Manager decisions",
    },
    cache,
  );
}

/** A failed read: never kept, and a 503 so Copy image offers the link instead. */
function notLoaded(): Response {
  const img = placeholder("League", "not loaded", "This league could not be loaded. Try again shortly.", "no-store");
  return new Response(img.body, { status: 503, headers: img.headers });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ league_id: string }> },
) {
  const { league_id: sleeperLeagueId } = await params;
  if (!isValidLeagueId(sleeperLeagueId)) {
    return new Response("Invalid league id", { status: 400 });
  }

  // ONE URL PER CARD. The card has no parameters, so any query string is sent
  // to the bare path rather than rendered and cached a second time.
  const url = new URL(request.url);
  if (url.search !== "") {
    return Response.redirect(new URL(url.pathname, url), 308);
  }

  const refused = await refuseOverPictureLimit(request);
  if (refused) return refused;
  const admin = createAdminClient();
  const { data: league, error: leagueError } = await admin
    .from("leagues")
    .select("id, name, season, metadata, manager_ledger_status")
    .eq("sleeper_league_id", sleeperLeagueId)
    .maybeSingle();
  if (leagueError) {
    console.error("[og/decisions] league read failed", leagueError.message);
    return notLoaded();
  }
  if (!league) {
    return placeholder("League", "not found", "Open the league in League Pulse to grade its managers.");
  }

  // The honest reason this league has no ledger, in the page's own words.
  const waiting = () =>
    placeholder(
      clip(league.name, 40),
      "Manager decisions",
      ledgerEmptyState(league.manager_ledger_status).body,
    );

  const season = Number(league.season);
  if (!Number.isFinite(season)) return waiting();

  let view;
  try {
    view = await loadManagerLedgerView(admin, league.id, season);
  } catch (error) {
    console.error("[og/decisions] load failed", error);
    return notLoaded();
  }

  const settings = (league.metadata as { settings?: Record<string, unknown> } | null)?.settings;
  const words = ledgerWords(ledgerRulesFromSettings(settings));
  const card = view ? buildLedgerShareCard(view, words) : null;
  if (!card) return waiting();

  const [hero, ...extras] = card.tiles;
  return renderRankingCard(
    {
      eyebrow: "Manager decisions",
      leagueName: league.name,
      title: "Manager decisions",
      chip: null,
      spotlight: {
        label: "The league so far",
        figure: hero.value,
        figureLabel: hero.label,
        note: card.scope,
        extras,
        accent: "purple",
      },
      rows: card.rows.map((row) => ({
        key: String(row.sleeperRosterId),
        rank: row.rank,
        name: row.teamName,
        owner: row.owner,
        detail: row.rank === null ? `Not ranked yet, ${row.detail}` : row.detail,
        figureLabel: row.figureLabel,
        figure: row.figure,
      })),
      footerLeft: `${card.orderedBy}, top ${card.rows.length} of ${card.teamCount}`,
    },
    LONG_CACHE,
  );
}
