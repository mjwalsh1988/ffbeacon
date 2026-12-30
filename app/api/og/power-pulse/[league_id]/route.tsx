import { createAdminClient } from "@/lib/supabase/server";
import { isValidLeagueId } from "@/lib/on-the-clock/validation";
import { loadLeagueReadiness } from "@/lib/league-readiness";
import { loadPowerPulseView } from "@/lib/league-power-pulse-data";
import { buildPowerPulseShareCard } from "@/lib/power-pulse/share";
import { clip } from "@/lib/og/display-name";
import { renderHeadlineCard } from "@/lib/og/headline-card";
import { renderRankingCard } from "@/lib/og/ranking-card";
import { refuseOverPictureLimit } from "@/lib/og/picture-request";

export const runtime = "nodejs";

/**
 * GET /api/og/power-pulse/[league_id]
 *
 * 1200x630 share card for a league's Power Pulse: the team the model expects
 * to win it at the left with its odds, and the top five teams by Power Pulse
 * at the right, each with its score, its record and its playoff and title
 * figures. FF Beacon brand only: the night palette, the brand faces, the wordmark.
 *
 * Content comes from buildPowerPulseShareCard, the same object the page's
 * copy button reads back as a sentence, so the picture and its description
 * cannot disagree.
 *
 * READS STORED ROWS ONLY. loadPowerPulseView reads league_power_pulse_cache
 * and the identity tables; this route never calls pulseLeague, never starts a
 * league sync and never recomputes the model, so a crawler fetching the card
 * cannot make the site call Sleeper or run a simulation.
 *
 * NO SOURCE AND NO FORMAT. Power Pulse is points under the league's own
 * scoring and varies by neither, so resolveLeagueContext is not called (the
 * same reasoning as the matchup and Positional WAR cards) and the value
 * comparison, the one sourced figure on the page, is left off the card. The
 * route takes no query parameters at all: anything in the query string is
 * redirected away, so a junk query cannot mint a second cache entry.
 *
 * Cached ten minutes at the edge. A league with no stored result and a league
 * that has not drafted get a short cache, so the real card replaces the
 * waiting one once there is one. A failed read is a 503 that nothing keeps.
 */

const LONG_CACHE = "public, s-maxage=600, stale-while-revalidate=600";
const SHORT_CACHE = "public, s-maxage=300, stale-while-revalidate=600";

function placeholder(top: string, bottom: string, subhead: string, cache = SHORT_CACHE) {
  return renderHeadlineCard(
    {
      eyebrow: "League Pulse Power Pulse",
      headlineTop: top,
      headlineBottom: bottom,
      subhead,
      footerLeft: "ffbeacon.com/tools/league-pulse",
      badge: "Power Pulse",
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
    .select("id, name, season, status")
    .eq("sleeper_league_id", sleeperLeagueId)
    .maybeSingle();
  if (leagueError) {
    console.error("[og/power-pulse] league read failed", leagueError.message);
    return notLoaded();
  }
  if (!league) {
    return placeholder("League", "not found", "Open the league in League Pulse to build its Power Pulse.");
  }

  const season = Number(league.season);
  const waiting = () =>
    placeholder(
      clip(league.name, 40),
      "Power Pulse",
      "It fills in once this league has drafted and Sleeper has published its schedule.",
    );
  if (!Number.isFinite(season)) return waiting();

  let view;
  try {
    // The page's own rule: a league that has not drafted has no honest numbers
    // to show, whatever an old cache row says. See lib/league-readiness.ts.
    const readiness = await loadLeagueReadiness(admin, league.id, season, league.status ?? null);
    // No format and no source: the value comparison is not on the card.
    if (readiness.readFailed) return notLoaded();
    view = readiness.preDraft ? null : await loadPowerPulseView(admin, league.id, season, null, null);
  } catch (error) {
    console.error("[og/power-pulse] load failed", error);
    return notLoaded();
  }

  const card = view ? buildPowerPulseShareCard(view) : null;
  if (!card) return waiting();

  const h = card.headline;
  return renderRankingCard(
    {
      eyebrow: "Power Pulse",
      leagueName: league.name,
      title: "Power Pulse",
      chip: card.scope,
      spotlight: {
        label: h.label,
        name: h.teamName,
        owner: h.owner,
        figure: h.figure,
        figureLabel: h.figureLabel,
        note:
          h.tiedWith > 0
            ? `Tied with ${h.tiedWith} other team${h.tiedWith === 1 ? "" : "s"}`
            : h.note,
      },
      rows: card.rows.map((row) => ({
        key: String(row.sleeperRosterId),
        rank: row.rank,
        name: row.teamName,
        owner: row.owner,
        detail: row.rank === null ? `Not ranked, ${row.detail}` : row.detail,
        figureLabel: "Pulse",
        figure: row.pulse,
      })),
      footerLeft: `Ranked by expected performance, top ${card.rows.length} of ${card.teamCount} teams`,
    },
    LONG_CACHE,
  );
}
