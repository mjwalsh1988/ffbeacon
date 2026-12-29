import { OFFENSE_POSITIONS, SITE, isDefender } from "@/lib/site";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { cache, Suspense } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  BarChart3,
  CalendarRange,
  Clock,
  LineChart,
  Swords,
  Users,
} from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import {
  loadBreakdown,
  LENSES,
  EMPTY_EXTRAS,
  type BreakdownPlayer,
  type GroupEdge,
  type LensId,
} from "@/lib/beacon-breakdown";
import type { MetricSide } from "@/lib/breakdown/metrics";
import { loadLeagueMode, type LeagueModeResult } from "@/lib/breakdown/league-mode";
import { affectsEdge, BREAKDOWN_READ_LABEL, type BreakdownRead } from "@/lib/breakdown/types";
import { loadPowerPulseSettings } from "@/lib/power-pulse/settings";
import { idpEnabledFrom } from "@/lib/power-pulse/default-settings";
import { findPlayerTradesCached } from "@/lib/player-profile-cache";
import type { PlayerTrade } from "@/lib/player-trades";
import { REGULAR_SEASON_WEEKS } from "@/lib/nfl-week";
import { resolveFormatSlug, resolveSourceSlug } from "@/lib/preferences";
import {
  getActiveFormats,
  getAvailableSources,
  resolveSourceForFormat,
  describeSource,
  reconcileFormatWithSource,
} from "@/lib/source";
import { FormatFallbackBanner } from "@/components/format-fallback-banner";
import { currentNflSeason } from "@/lib/sleeper";
import { resolveHandleGate } from "@/lib/sleeper-handle/resolve";
import { formatEastern } from "@/lib/datetime";
import { serializeJsonLd, webApplicationJsonLd } from "@/lib/json-ld";
import { searchFantasyPlayers } from "@/lib/player-search";
import { readSleeperId } from "@/lib/player-profile";
import { resolveSeasonClock } from "@/lib/start-sit/clock";
import {
  boardSide,
  getsPickerChip,
  loadStartSitBoard,
  resolveBoardScoring,
  unadjustedPositionsFrom,
  type StartSitSide,
  normalizeStartSitSlugs,
  parseStartCountParam,
  remainingWeeksFrom,
  resolveBoardWeek,
} from "@/lib/start-sit/load";
import type { ScoringSettings } from "@/lib/league-scoring";
import { computeStartSit } from "@/lib/start-sit/engine";
import { clampStartCount } from "@/lib/start-sit/rank";
import { resolveProjectionSourceForWindow } from "@/lib/projections/source";
import { projectionSourceDisplay } from "@/lib/projections/source-constants";
import {
  loadStartSitToughestCallsCached,
  type ToughestCallsFormat,
  type ToughestCallsPair,
  type ToughestCallsResult,
} from "@/lib/start-sit/toughest-calls";
import { START_SIT_FAQ, weekLabel } from "@/lib/start-sit/copy";
import { SCHEDULE_UNREAD_NOTICE } from "@/lib/nfl-opponent";
import {
  MIN_START_SIT_PLAYERS,
  type PulsePosition,
} from "@/lib/start-sit/types";
import { isDiscordMember } from "@/lib/discord-membership";
import { DiscordCtaSection } from "@/components/discord-cta-section";
import { PageBody } from "@/components/app-shell/page-body";
import { PageMasthead } from "@/components/app-shell/page-masthead";
import { StartSitPicker, type StartSitPickedPlayer } from "./start-sit-picker";
import { WeekSelect } from "./week-select";
import {
  StartSitBoard,
  buildMissingPlayersAlert,
  type StartSitBoardFormMap,
  type StartSitBoardMarketMap,
} from "./start-sit-board";
import { WrittenSections } from "./written-sections";
import { ToughestCalls, buildStartSitClosestCalls } from "./toughest-calls";
import { BreakdownTabs, type BreakdownTab } from "./breakdown-tabs";
import { computeGroupEdge, sidesStillToPlay } from "@/lib/breakdown/edge";
import { LensSwitch } from "./lens-switch";
import { BeaconEdgeMeter } from "./beacon-edge-meter";
import { EdgeContributionChart } from "./edge-contribution-chart";
import { UnconfirmedStatusNote } from "./unconfirmed-status-note";
import { BreakdownTable } from "./breakdown-table";
import { QuickTakeaways } from "./breakdown-summary";
import { LeagueTab } from "./league-tab";
import { LeaguePanel } from "./league-panel";
import { ProjectionsTab } from "./projections-tab";
import { ReliabilityTab } from "./reliability-tab";
import { MarketTab } from "./market-tab";
import { StatsCompare } from "./stats-compare";
import { loadBreakdownStats } from "./load-stats";
import { loadSlates, type Slates } from "./load-slates";
import {
  TOOL_PATH,
  START_SIT_BOARD_HEADING_ID,
  START_SIT_TITLE,
  START_SIT_H1,
  buildStartSitDescription,
  buildStartSitCanonical,
  buildStartSitOgImagePath,
  buildBoardUrl,
  parseRawPlayerEntries,
  firstParamValue,
  requestedLeague,
  type StartSitSearchParams,
} from "./page-helpers";
import { startSitLeagueBarAction } from "./league-bar-action";
import { BoardHeadingFocus } from "./board-heading-focus";
import { LeagueBar } from "@/components/cockpit/league-bar";
import { RememberLeagueSlot } from "@/components/cockpit/remember-league-slot";
import { gateHandle, gateViewer, withReadFailed } from "@/lib/sleeper-handle/types";
import { matchViewerRoster } from "@/lib/league-viewer";
import { loadStartSitLeagueInputs } from "./league-inputs";
import { ClosestMatchNote } from "@/components/faab/closest-match-note";
import { LeagueScoringNote } from "./league-scoring-note";

export const dynamic = "force-dynamic";

type AnySupabase = Awaited<ReturnType<typeof createClient>>;

/* ------------------------------------------------------------------ */
/* Slug / name resolution, shared by generateMetadata and the page.    */
/* ------------------------------------------------------------------ */

type ResolvedEntry = { slug: string; player: StartSitPickedPlayer | null };

type PlayerIdentityRow = {
  slug: string;
  full_name: string | null;
  first_name: string | null;
  last_name: string | null;
  position: string | null;
  team: string | null;
  external_ids: Record<string, unknown> | null;
};

function displayNameOf(row: {
  full_name: string | null;
  first_name: string | null;
  last_name: string | null;
  slug: string;
}): string {
  const full = row.full_name?.trim();
  if (full) return full;
  const combined = `${row.first_name ?? ""} ${row.last_name ?? ""}`.trim();
  return combined.length > 0 ? combined : row.slug;
}

/**
 * ?p= entries, resolved into real player slugs. An entry that already matches
 * a known slug is used as-is; anything else is treated as a typed player
 * name (the no-JS picker submits names) and resolved through the same
 * fantasy-relevant player search the combobox itself calls, first match.
 * An entry that resolves to nothing is passed through unchanged so
 * loadStartSitBoard's own notFoundSlugs handling can tell the reader
 * plainly, and it is left out of `players` (the picker's chip list) since
 * there is nothing real to show a chip for.
 *
 * Deduped and capped through lib/start-sit/load.ts normalizeStartSitSlugs,
 * the same helper loadStartSitBoard itself uses, so the two can never
 * disagree about which slugs made the cut.
 */
/**
 * ONE LOOKUP PER REQUEST. generateMetadata and the page body both resolve the
 * same ?p= entries, and each non-slug entry is a player search. React cache
 * keys on its arguments by identity, so the entry list travels as one JSON
 * string, and the lookup uses the request-cached admin client (these are
 * public player reads).
 */
const resolveStartSitEntriesOnce = cache(async (entriesKey: string) => {
  const admin = createAdminClient();
  // The IDP switch decides whether a typed defender's name resolves and gets
  // a chip. Memoised for a minute inside loadPowerPulseSettings.
  const allowDefenders = idpEnabledFrom(await loadPowerPulseSettings(admin));
  return resolveStartSitEntries(admin, JSON.parse(entriesKey) as string[], allowDefenders);
});

async function resolveStartSitEntries(
  supabase: AnySupabase,
  rawEntries: string[],
  allowDefenders: boolean,
): Promise<{
  slugs: string[];
  players: StartSitPickedPlayer[];
  defenderSlugs: string[];
  side: StartSitSide;
  /** Entries that match no player, such as an old link's slug. */
  unknownSlugs: string[];
  /** A typed name could not be looked up, which is not the same as unknown. */
  lookupFailed: boolean;
  /** The players read failed, so nothing is known about any entry. */
  readFailed: boolean;
}> {
  if (rawEntries.length === 0) {
    return {
      slugs: [],
      players: [],
      defenderSlugs: [],
      side: "offense",
      unknownSlugs: [],
      lookupFailed: false,
      readFailed: false,
    };
  }
  let lookupFailed = false;

  const db = supabase as SupabaseClient<Database>;
  const { data, error } = await db
    .from("players")
    .select("slug, full_name, first_name, last_name, position, team, external_ids")
    .in("slug", rawEntries);
  // A failed read says nothing about who exists, so no entry is judged on it.
  if (error) {
    console.error("[who-should-i-start] players read failed", error);
    return {
      slugs: [],
      players: [],
      defenderSlugs: [],
      side: "offense",
      unknownSlugs: [],
      lookupFailed: false,
      readFailed: true,
    };
  }

  const bySlug = new Map<string, PlayerIdentityRow>();
  for (const row of (data ?? []) as unknown as PlayerIdentityRow[]) {
    bySlug.set(row.slug, row);
  }

  const looked: (ResolvedEntry | null)[] = await Promise.all(
    rawEntries.map(async (entry): Promise<ResolvedEntry | null> => {
      const direct = bySlug.get(entry);
      if (direct) {
        return {
          slug: direct.slug,
          player: {
            slug: direct.slug,
            name: displayNameOf(direct),
            position: direct.position,
            team: direct.team,
            sleeperId: readSleeperId({ external_ids: direct.external_ids, slug: direct.slug }),
          },
        };
      }
      let failed = false;
      try {
        const results = await searchFantasyPlayers(supabase, {
          query: entry,
          limit: 1,
          // Defenders who pass the relevance gate, only while the switch is on.
          ...(allowDefenders ? { pool: "ranked+idp" as const } : {}),
          onPartialFailure: () => {
            failed = true;
          },
        });
        const match = results[0];
        if (match) {
          return {
            slug: match.slug,
            player: {
              slug: match.slug,
              name: displayNameOf({
                full_name: match.full_name,
                first_name: match.first_name,
                last_name: match.last_name,
                slug: match.slug,
              }),
              position: match.position,
              team: match.team,
              sleeperId: readSleeperId(match),
            },
          };
        }
      } catch {
        failed = true;
      }
      // Left out after a failed lookup, so the board never calls it unknown.
      // The page says a name may be missing.
      if (failed) {
        lookupFailed = true;
        return null;
      }
      return { slug: entry, player: null };
    }),
  );
  const resolved = looked.filter((r): r is ResolvedEntry => r !== null);

  const slugs = normalizeStartSitSlugs(resolved.map((r) => r.slug));
  // With the IDP switch on a defender is a real candidate and gets a chip.
  // With it off he keeps his slug, so the board refuses him in its own
  // sentence, but gets no chip: a chip says "this player is in the
  // comparison", and he is not (plan R-23, IDP-127).
  //
  // The side comes from the SAME rule the board applies (boardSide), so a
  // player the board will refuse as "other side" gets no chip either.
  const bySlugResolved = slugs.map((slug) => resolved.find((r) => r.slug === slug)?.player ?? null);
  const side = boardSide(
    bySlugResolved.map((p) => p?.position ?? null),
    allowDefenders,
  );
  const players = bySlugResolved.filter(
    (p): p is StartSitPickedPlayer => p !== null && getsPickerChip(p.position, allowDefenders, side),
  );
  const defenderSlugs = slugs.filter((slug) =>
    isDefender(resolved.find((r) => r.slug === slug)?.player?.position),
  );

  const unknownSlugs = slugs.filter((slug) => !resolved.find((r) => r.slug === slug)?.player);

  return { slugs, players, defenderSlugs, side, unknownSlugs, lookupFailed, readFailed: false };
}

/** One league lookup per request: the metadata and the page body both need it. */
const loadLeagueInputsOnce = cache(
  (leagueId: string | null, formatSlug: string, sourceSlug: string | null) =>
    loadStartSitLeagueInputs(createAdminClient(), leagueId, { formatSlug, sourceSlug }),
);

/* ------------------------------------------------------------------ */
/* Metadata                                                             */
/* ------------------------------------------------------------------ */

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<StartSitSearchParams>;
}): Promise<Metadata> {
  const params = await searchParams;
  const supabase = await createClient();

  const clock = await resolveSeasonClock(supabase);
  const description = buildStartSitDescription(clock.currentWeek);
  const canonical = buildStartSitCanonical();

  const rawEntries = parseRawPlayerEntries(params);
  let imagePath = "/api/og/page/beacon-breakdown";

  // With the season over there is no board to picture, so the page image stands.
  if (rawEntries.length >= MIN_START_SIT_PLAYERS && clock.currentWeek <= REGULAR_SEASON_WEEKS) {
    const [{ slugs }, formatResolution, sourceResolution, registry, activeFormats] =
      await Promise.all([
        resolveStartSitEntriesOnce(JSON.stringify(rawEntries)),
        resolveFormatSlug(supabase, params.format),
        resolveSourceSlug(supabase, params.source),
        getAvailableSources(supabase),
        getActiveFormats(supabase),
      ]);
    if (slugs.length >= MIN_START_SIT_PLAYERS) {
      // With a league in the address the image is priced and scored as the
      // page is (see the page body).
      const { found, failed, valueInputs } = await loadLeagueInputsOnce(
        requestedLeague(params)?.leagueId ?? null,
        formatResolution.slug,
        sourceResolution.slug,
      );
      imagePath = buildStartSitOgImagePath({
        slugs,
        start: clampStartCount(parseStartCountParam(params.start), slugs.length),
        week: resolveBoardWeek(params.week, clock.currentWeek),
        // The same reconciled format the page renders, so the card and the
        // board it shares agree.
        format: reconcileFormatWithSource(
          registry,
          activeFormats,
          valueInputs.sourceSlug,
          valueInputs.formatSlug,
        ).formatSlug,
        source: valueInputs.sourceSlug,
        // A failed read keeps the league: the image route reads it again.
        league: found || failed ? requestedLeague(params)?.leagueId : undefined,
      });
    }
  }

  const image = `${SITE.url}${imagePath}`;
  const url = `${SITE.url}${canonical}`;

  return {
    title: { absolute: START_SIT_TITLE },
    description,
    alternates: { canonical },
    openGraph: {
      title: START_SIT_TITLE,
      description,
      url,
      siteName: SITE.name,
      type: "website",
      images: [
        {
          url: image,
          width: 1200,
          height: 630,
          alt: "Beacon Breakdown, the free start/sit tool",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: START_SIT_TITLE,
      description,
      images: [image],
    },
  };
}

/* ------------------------------------------------------------------ */
/* Page                                                                 */
/* ------------------------------------------------------------------ */

export default async function WhoShouldIStartPage({
  searchParams,
}: {
  searchParams: Promise<StartSitSearchParams>;
}) {
  const params = await searchParams;
  const supabase = await createClient();
  const admin = createAdminClient();

  const rawEntries = parseRawPlayerEntries(params);
  // Started now, awaited below: it needs nothing from the first wave, so it
  // runs beside it rather than after it (one round trip saved per render).
  const entriesPromise = resolveStartSitEntriesOnce(JSON.stringify(rawEntries));

  const [clock, pulseSettings, formatResolution, sourceResolution, registry, activeFormats, isMember] =
    await Promise.all([
      resolveSeasonClock(supabase),
      loadPowerPulseSettings(admin),
      resolveFormatSlug(supabase, params.format),
      resolveSourceSlug(supabase, params.source),
      getAvailableSources(supabase),
      getActiveFormats(supabase),
      isDiscordMember(),
    ]);

  // Keep the reader's SOURCE and move the FORMAT when that source does not
  // cover it, with the same banner the rankings board shows. Read-time only:
  // the swap is never written to the cookie or the saved preference. The
  // board below is handed the reconciled slug, so every section of the page
  // reads the same format.
  //
  // With a league in the address (a decision tool, owner rule 2026-12-21) the
  // pair is replaced first: the league's own format and FF Beacon values. The
  // header's format and source, and ?format= and ?source=, are ignored for
  // pricing. Stored league row only: no Sleeper request.
  //
  // Not after the regular season: there is no lineup left to set, and no league
  // panel to leave a league with, so an old league link is priced as any visit.
  const offseason = remainingWeeksFrom(clock.currentWeek).length === 0;
  const league = offseason ? null : requestedLeague(params);
  const { found, failed, leagueContext, leagueScoring, valueInputs } = await loadLeagueInputsOnce(
    league?.leagueId ?? null,
    formatResolution.slug,
    sourceResolution.slug,
  );
  // Carried into the shared link and image when the league's row was found, and
  // when it could not be read: an unknown league is dropped, a failed read is not.
  const shareLeague = found || failed ? league : null;
  const leagueForced = valueInputs.leagueForced;
  const pricingSourceSlug = valueInputs.sourceSlug;

  const reconciled = reconcileFormatWithSource(
    registry,
    activeFormats,
    pricingSourceSlug,
    valueInputs.formatSlug,
  );
  const formatSlug = reconciled.formatSlug;
  const formatRow = activeFormats.find((f) => f.slug === formatSlug) ?? null;
  const formatDisplay = formatRow?.display_name ?? formatSlug;
  const engineFormat: ToughestCallsFormat = {
    slug: formatSlug,
    display: formatDisplay,
    scoring_type: formatRow?.scoring_type ?? "ppr",
    te_premium_bonus: formatRow?.te_premium_bonus ?? null,
  };

  const valueResolution = formatRow
    ? resolveSourceForFormat(registry, "player_value_history", formatRow.slug, pricingSourceSlug)
    : null;
  const sourceDisplay = valueResolution?.source ? describeSource(registry, valueResolution.source) : null;

  const rankingsResolution = formatRow
    ? resolveSourceForFormat(registry, "rankings", formatRow.slug, pricingSourceSlug)
    : null;
  const rankingsSource = rankingsResolution?.source ?? null;

  const {
    slugs: finalSlugs,
    players: initialPlayers,
    defenderSlugs,
    side: boardSideOfBall,
    unknownSlugs,
    lookupFailed,
    readFailed,
  } = await entriesPromise;
  // The breakdown compares offensive players only and refuses a whole group
  // that holds a defender, so it is handed the others (IDP-127 review): one
  // linebacker in a shared link must not take the receivers' tabs with him.
  //
  // The board takes its side of the ball from the first player that resolves
  // onto it (lib/start-sit/load.ts boardSide, the same rule the loader
  // applies). On a defensive board the offensive players were refused from
  // it, so the tabs must not go on to compare them as though they were the
  // question.
  const defensiveBoard = boardSideOfBall === "defense";
  const breakdownSlugs = defensiveBoard
    ? []
    : // An unknown entry is left out too: the loader refuses a whole group that
      // holds one, and the board already says a player was not found.
      finalSlugs.filter((slug) => !defenderSlugs.includes(slug) && !unknownSlugs.includes(slug));
  const hasPlayers = finalSlugs.length >= MIN_START_SIT_PLAYERS;
  const initialStart = clampStartCount(parseStartCountParam(params.start), finalSlugs.length);

  const remainingWeeks = remainingWeeksFrom(clock.currentWeek);
  // The heading names the week the board shows (?week= or the live week), so it
  // never disagrees with the "Week N, season" line under it.
  const selectedWeek = resolveBoardWeek(params.week, clock.currentWeek);

  // The projection engine named in the written sections and the page's own
  // structured data: resolved for the LIVE week (the same window the
  // toughest-calls block uses), never the reader's selected ?week=, and
  // never the no-argument currentProjectionSourceCached(). The board itself
  // (inside the Suspense boundary) resolves its own copy for the SELECTED
  // week; the two agree whenever the switch has not moved mid-render.
  // What the toughest calls cannot be built without, named on the page.
  const callsMissing = !formatRow?.id ? "format" : !rankingsSource ? "rankings" : null;
  const [projectionSourceSlug, toughestCalls] = await Promise.all([
    clock.season != null
      ? resolveProjectionSourceForWindow({
          supabase,
          season: clock.season,
          fromWeek: clock.currentWeek,
          toWeek: clock.currentWeek,
          settings: pulseSettings.beaconProjections,
        })
      : Promise.resolve(null),
    !offseason && clock.season != null && formatRow?.id && rankingsSource
      ? loadStartSitToughestCallsCached({
          supabase,
          formatConfigId: formatRow.id,
          format: engineFormat,
          rankingsSource,
          season: clock.season,
          week: clock.currentWeek,
        })
      : Promise.resolve<ToughestCallsResult | null>(
          clock.season != null && callsMissing ? null : emptyToughestCallsResult(),
        ),
  ]);

  const projectionSourceName = projectionSourceDisplay(projectionSourceSlug);

  const updatedAt = await loadFreshestProjectionTimestamp(
    supabase,
    clock.season,
    clock.currentWeek,
    projectionSourceSlug,
  );

  const closestCalls = toughestCalls
    ? buildStartSitClosestCalls(toughestCalls.byPosition, TOOL_PATH)
    : {};

  const description = buildStartSitDescription(clock.currentWeek);
  const jsonLd = [
    webApplicationJsonLd({
      name: "Beacon Breakdown Start/Sit Tool",
      description,
      url: TOOL_PATH,
      category: "SportsApplication",
      dateModified: updatedAt ?? undefined,
    }),
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: START_SIT_FAQ.map((faq) => ({
        "@type": "Question",
        name: faq.question,
        acceptedAnswer: { "@type": "Answer", text: faq.answer },
      })),
    },
  ];

  return (
    <main id="main">
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      <PageBody>
        <PageMasthead
          eyebrow="Tools"
          title={START_SIT_H1}
          description={
            offseason
              ? "The regular season is over. Start/sit verdicts return when projections for next season are published."
              : "Put your players in and get a start/sit verdict built from this week's projections and matchups, with a confidence figure to back it."
          }
        />

        {/* The league bar (CK-T141). Nothing at all for a guest, a member with
            no current league, or with the member home switch off. The "Use"
            link is worked out only once the bar is going to show, from stored
            rosters: no Sleeper request. */}
        <Suspense fallback={null}>
          <LeagueBar
            resolveAction={(league, handle, candidates) => {
              if (offseason || !hasPlayers || firstParamValue(params.league)) return null;
              if (!handle.sleeperUserId) return null;
              // The stored rosters the bar already read for its ownership
              // check, so the link costs no read of its own.
              const rosterId = matchViewerRoster(candidates, null, null, handle.sleeperUserId);
              return startSitLeagueBarAction({ hasPlayers, params, league, rosterId });
            }}
          />
        </Suspense>

        <BoardHeadingFocus />

        {leagueForced && leagueContext ? (
          <div className="mt-6 space-y-3">
            {leagueContext.coverage === "fallback" && (
              <ClosestMatchNote
                className="text-base leading-normal text-ink-muted"
                board={{
                  sourceDisplay: leagueContext.sourceDisplay,
                  formatDisplay: leagueContext.formatDisplay,
                  closestMatch: true,
                }}
              />
            )}
          </div>
        ) : (
          <FormatFallbackBanner fallback={reconciled.fallback} className="mt-6" />
        )}

        {/* The H2 and the picker render in BOTH the empty and loaded state
            (section 2.4): the indexed empty state must carry this heading
            too, not only the loaded board. Only the Suspense-wrapped board
            itself is conditional on there being enough players to show one;
            the empty state is the masthead, the picker, the toughest calls
            and the written outline, with no skeleton where content should
            be. */}
        <section
          id="start-sit-board-section"
          aria-labelledby={START_SIT_BOARD_HEADING_ID}
          className="mt-8 scroll-mt-4"
        >
          <div>
            <h2
              // tabIndex -1: the league bar's "Use" link ends in this id, and
              // focus is moved here when it is followed.
              id={START_SIT_BOARD_HEADING_ID}
              tabIndex={-1}
              className="ss-display scroll-mt-4 text-[clamp(32px,4.5vw,44px)] text-ink"
            >
              {offseason
                ? "Who should I start? Verdicts return next season"
                : `Who should I start in Week ${selectedWeek}?`}
            </h2>

            <div className="mt-6 space-y-6">
              {readFailed && (
                <p role="alert" className="text-base text-signal-danger">
                  The players in this link could not be loaded just now.{" "}
                  {/* A full page load: the same address again. */}
                  <a href={retryHref(params)} className="ss-link inline-flex min-h-11 items-center">
                    Try again
                  </a>
                </p>
              )}
              {lookupFailed && (
                <p role="alert" className="text-base text-signal-danger">
                  Some players could not be looked up just now, so a name may be
                  missing from this comparison. Reload the page to try again.
                </p>
              )}
              <StartSitPicker
                // Remounted when the resolved list changes, so a chip the
                // server refused (another side of the ball) cannot linger in
                // the client's own state after navigation.
                key={initialPlayers.map((p) => p.slug).join(",")}
                basePath={TOOL_PATH}
                initialPlayers={initialPlayers}
                initialStart={initialStart}
                // The chip names the scoring the cards are in: the league's own,
                // the IDP scoring on a defensive board, else the format.
                formatDisplay={
                  resolveBoardScoring({
                    defensive: boardSideOfBall === "defense",
                    format: engineFormat,
                    leagueScoring,
                  }).scoringLabel
                }
                sourceDisplay={sourceDisplay}
              />
              {offseason ? (
                <p className="text-base leading-relaxed text-ink-muted">
                  {`The ${clock.season ? `${clock.season} ` : ""}regular season is over, so there is no weekly verdict to give. Two or more offensive players can still be compared here.`}
                </p>
              ) : (
                <WeekSelect currentWeek={clock.currentWeek} weeks={remainingWeeks} />
              )}
            </div>

            {hasPlayers && (
              <div className="mt-8">
                <Suspense
                  fallback={
                    <AnalysisSkeleton
                      label={offseason ? "Loading the comparison." : "Working out who to start."}
                    />
                  }
                >
                  <BoardSection
                    finalSlugs={finalSlugs}
                    breakdownSlugs={breakdownSlugs}
                    params={!leagueForced && reconciled.fallback ? { ...params, format: formatSlug } : params}
                    leagueValues={
                      leagueForced && pricingSourceSlug
                        ? { formatSlug, sourceSlug: pricingSourceSlug }
                        : null
                    }
                    leagueScoring={leagueScoring}
                    shareLeague={shareLeague}
                    leagueReadFailed={failed}
                    leagueFormatHeld={leagueContext?.coverage !== "none"}
                    pulseSettings={pulseSettings}
                    basePath={TOOL_PATH}
                    offseason={offseason}
                  />
                </Suspense>
              </div>
            )}
            {/* Outside the hasPlayers branch so the indexed empty state links
                the weather page too. */}
            {!offseason && (
              <p className="mt-6 text-sm leading-relaxed text-ink-muted">
                Before you lock in a kicker or a quarterback, check{" "}
                <Link href="/season/weather" className="ss-link font-medium">
                  this week&apos;s game day weather
                </Link>
                .
              </p>
            )}

            {/* The rankings link sits below the tool: nothing but the title
                and the picker comes before the working control. */}
            <Link href="/rankings" className="ss-btn ss-btn-outline mt-6">
              Player Rankings
              <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
            </Link>
          </div>
        </section>

        {/* The page's column is the one measure for the tool and the blocks
            under it. */}
        {!offseason && (
          <div className="mt-12 md:mt-16">
            <ToughestCalls
              result={toughestCalls}
              missing={callsMissing}
              basePath={TOOL_PATH}
              week={clock.currentWeek}
            />
          </div>
        )}

        <div>
          <WrittenSections
            week={clock.currentWeek}
            season={clock.season ?? Number(currentNflSeason())}
            projectionSourceName={projectionSourceName}
            formatSlug={formatSlug}
            formatDisplay={formatDisplay}
            closestCalls={closestCalls}
          />
        </div>
      </PageBody>
      <DiscordCtaSection
        eyebrow="Still not sure?"
        heading="Still can't decide? Talk it out with real people."
        body="The confidence figure gives you a clear lean, but a close start/sit call can stay close. Bring it to our Discord and real fantasy managers will help you settle it for free. Want to know what's behind FF Beacon? Read about the project."
        isMember={isMember}
        memberHeading="Call made? Explore the rest of the toolkit."
        memberBody="You're already in the crew, so we'll skip the invite. Dig into the other free FF Beacon tools for your next close call."
      />
    </main>
  );
}

function emptyToughestCallsResult(): ToughestCallsResult {
  const byPosition = {} as Record<PulsePosition, ToughestCallsPair[]>;
  for (const position of OFFENSE_POSITIONS) byPosition[position] = [];
  return { grid: [], byPosition };
}

/**
 * The freshest player_weekly_projections.updated_at for the live week and
 * the resolved projection source, for the page's own dateModified. Mirrors
 * the same read lib/start-sit/load.ts makes for the board's own timestamp,
 * scoped to the live week rather than the reader's selected one, matching
 * projectionSourceSlug above.
 */
async function loadFreshestProjectionTimestamp(
  supabase: AnySupabase,
  season: number | null,
  week: number,
  source: string | null,
): Promise<string | null> {
  if (season == null || !source) return null;
  const db = supabase as SupabaseClient<Database>;
  const { data } = await db
    .from("player_weekly_projections")
    .select("updated_at")
    .eq("season", season)
    .eq("season_type", "regular")
    .eq("week", week)
    .eq("source", source)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.updated_at ?? null;
}

/** This page's own address, with every parameter it was asked for. */
function retryHref(params: StartSitSearchParams): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    const first = firstParamValue(value);
    if (first) query.set(key, first);
  }
  return `${TOOL_PATH}?${query.toString()}`;
}

function AnalysisSkeleton({ label }: { label: string }) {
  return (
    <div className="space-y-6">
      <p role="status" className="sr-only">
        {label}
      </p>
      <div aria-hidden="true" className="space-y-6">
        <div className="h-24 animate-pulse motion-reduce:animate-none bg-wash" />
        <div className="h-48 animate-pulse motion-reduce:animate-none bg-wash" />
        <div className="h-96 animate-pulse motion-reduce:animate-none bg-wash" />
      </div>
    </div>
  );
}

/**
 * The connected league's Sleeper image id, or null. Read through the admin
 * client because leagues.metadata is the stored raw Sleeper object and the
 * row may belong to a league the reader is not in. Never throws: a missing
 * logo renders the same-sized placeholder and the row stays aligned.
 */
async function loadLeagueAvatar(sleeperLeagueId: string): Promise<string | null> {
  try {
    const { data } = await createAdminClient()
      .from("leagues")
      .select("avatar:metadata->>avatar")
      .eq("sleeper_league_id", sleeperLeagueId)
      .maybeSingle<{ avatar: unknown }>();
    const avatar = data?.avatar;
    return typeof avatar === "string" && avatar.length > 0 ? avatar : null;
  } catch {
    return null;
  }
}

/** What a card's recent form chart is handed when its weeks could not be read. */
const FORM_NOT_LOADED = { season: null, weeks: [], failed: true };

/** A part of the comparison that did not load, said where it would have been. */
function LoadFailure({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="text-sm leading-relaxed text-ink-muted">
      {children}
    </p>
  );
}

/**
 * The measured half: the board, the market map, and (when the group loaded)
 * the background tabs. loadStartSitBoard and loadBreakdown run in parallel
 * over the SAME resolved slugs, then computeStartSit; everything the tabs
 * need beyond that (stats, trades, league mode) runs as a second parallel
 * wave, never a chain of awaits.
 */
async function BoardSection({
  finalSlugs,
  breakdownSlugs,
  params,
  leagueValues,
  leagueScoring,
  shareLeague,
  leagueReadFailed,
  leagueFormatHeld,
  pulseSettings,
  basePath,
  offseason,
}: {
  finalSlugs: string[];
  /** finalSlugs without defenders (empty on a defensive board): the breakdown compares offense only. */
  breakdownSlugs: string[];
  /** The address params, used for links. Never carries the league-derived format or source. */
  params: StartSitSearchParams;
  /** League mode: the pair that prices the board, in place of ?format= and ?source=. Null otherwise. */
  leagueValues: { formatSlug: string; sourceSlug: string } | null;
  /** The connected league's scoring_settings. Scores every projected point on the page. Null with no league. */
  leagueScoring: ScoringSettings | null;
  /** The league and roster the copied link and image carry, so they score the same way. */
  shareLeague: { leagueId: string; rosterId: number | null } | null;
  /** The league's row could not be read, so the points are not in its scoring. */
  leagueReadFailed: boolean;
  /** False when we hold no format close to the league's own. */
  leagueFormatHeld: boolean;
  pulseSettings: Awaited<ReturnType<typeof loadPowerPulseSettings>>;
  basePath: string;
  /** The regular season is over: the comparison only, with no verdict or league view. */
  offseason: boolean;
}) {
  const supabase = await createClient();

  // The comparison is the tabs under the board. When it cannot be read the
  // board still stands, so its failure is caught here and said below.
  let comparisonFailed = false;
  const [board, groupLookup] = await Promise.all([
    loadStartSitBoard({
      supabase,
      slugs: finalSlugs,
      weekParam: params.week,
      startParam: params.start,
      formatParam: leagueValues?.formatSlug ?? params.format,
      sourceParam: leagueValues?.sourceSlug ?? params.source,
      allowDefenders: idpEnabledFrom(pulseSettings),
      unadjustedPositions: unadjustedPositionsFrom(pulseSettings.opponent.positionReliability),
      leagueScoring,
      pulseSettings,
    }),
    breakdownSlugs.length >= MIN_START_SIT_PLAYERS
      ? loadBreakdown(supabase, breakdownSlugs, {
          formatParam: leagueValues?.formatSlug ?? firstParamValue(params.format),
          sourceParam: leagueValues?.sourceSlug ?? firstParamValue(params.source),
          pulseSettings,
          leagueScoring,
        })
          .then((lookup) => {
            // A group the loader refuses is said below, never silently dropped.
            if (!lookup.ok) comparisonFailed = true;
            return lookup;
          })
          .catch((err: unknown) => {
            console.error("[who-should-i-start] comparison load failed", err);
            comparisonFailed = true;
            return { ok: false as const, missing: [] as string[] };
          })
      : Promise.resolve({ ok: false as const, missing: [] as string[] }),
  ]);

  const verdict = computeStartSit({
    candidates: board.candidates,
    projections: Object.fromEntries(board.projections.map((p) => [p.playerId, p])),
    startCount: board.startCount,
    week: board.week,
    season: board.season ?? Number(currentNflSeason()),
    // The scoring every point on the board is in: the reader's format, or
    // Sleeper's default IDP scoring on a defensive board.
    formatDisplay: board.scoringLabel,
    projectionSource: board.projectionSource,
  });

  let market: StartSitBoardMarketMap | undefined;
  let recentForm: StartSitBoardFormMap | undefined;
  let tabsContent: ReactNode = null;

  if (groupLookup.ok) {
    const { group, extras, context, failedReads = [] } = groupLookup.result;
    const failed = new Set(failedReads);

    // The per-week actual against projected list the Reliability tab draws,
    // handed to each card's recent form chart. Same load, no extra read.
    //
    // Trimmed to FINISHED weeks. The loader already drops weeks still to
    // come (reliabilityWeekRows in lib/breakdown/load-extras.ts), but it
    // keeps a game already played in the live week. The cards leave the live
    // week out entirely: its games may still be in progress.
    recentForm = Object.fromEntries(
      group.sides.map((player) => {
        const reliability = extras.get(player.id)?.reliability ?? null;
        if (failed.has("reliability")) return [player.id, FORM_NOT_LOADED];
        if (!reliability) return [player.id, null];
        const inCurrentSeason =
          reliability.season != null &&
          reliability.season >= (board.season ?? Number(currentNflSeason()));
        const playedThrough = inCurrentSeason ? board.currentWeek - 1 : Number.POSITIVE_INFINITY;
        return [
          player.id,
          {
            season: reliability.season,
            weeks: reliability.weeks.filter((w) => w.week <= playedThrough),
          },
        ];
      }),
    );

    // The card would read a missing value or rank as one we do not hold.
    if (context.sourceDisplay && !failed.has("values") && !failed.has("ranks")) {
      market = Object.fromEntries(
        group.sides.map((player) => [
          player.id,
          {
            value: player.value,
            overallRank: player.overallRank,
            sourceName: context.sourceDisplay as string,
            isBeacon: context.valueIsBeacon,
          },
        ]),
      );
    }

    const rosterIdRaw = firstParamValue(params.roster);
    const leagueId = firstParamValue(params.league);
    const rosterId = rosterIdRaw ? Number(rosterIdRaw) : NaN;
    const wantsLeague =
      !offseason && Boolean(leagueId) && Number.isInteger(rosterId) && rosterId > 0;

    let accountUnread = false;
    const [resolvedGate, leagueAvatar, stats, tradesEntries, leagueMode, slates] = await Promise.all([
      resolveHandleGate(supabase, undefined, {
        onReadFailed: () => void (accountUnread = true),
      }),
      wantsLeague && leagueId ? loadLeagueAvatar(leagueId) : Promise.resolve(null),
      loadBreakdownStats(
        supabase,
        group.sides.map((p) => ({ id: p.id, name: p.name, position: p.position })),
      ),
      Promise.all(
        group.sides.map(async (p) => {
          if (!p.sleeperId) return [p.id, [] as PlayerTrade[]] as const;
          // The profile's cached read. Null is a failure, said on the Market tab.
          try {
            return [p.id, await findPlayerTradesCached(p.sleeperId, 3)] as const;
          } catch (err) {
            console.error("[who-should-i-start] trades read failed", err);
            return [p.id, null] as const;
          }
        }),
      ),
      wantsLeague && leagueId
        ? loadLeagueMode({
            sleeperLeagueId: leagueId,
            rosterId,
            sleeperIds: group.sides.map((p) => p.sleeperId),
          })
        : Promise.resolve<LeagueModeResult>({ report: null, notice: null }),
      !offseason && board.season != null
        ? loadSlates(supabase, board.season, board.currentWeek)
        : Promise.resolve<Slates>(new Map()),
    ]);

    const handleGate = withReadFailed(resolvedGate, accountUnread);
    const tradesById = new Map(tradesEntries);
    const leagueReport = leagueMode.report;
    // "Your" is only said of a team the saved account owns. A link or a lookup
    // can open anybody's.
    const savedSleeperId = gateHandle(handleGate)?.sleeperUserId ?? null;
    const ownTeam = savedSleeperId !== null && leagueReport?.team.ownerUserId === savedSleeperId;

    const metricSides: MetricSide[] = group.sides.map((player, i) => ({
      player,
      extras: extras.get(player.id) ?? EMPTY_EXTRAS,
      league: leagueReport?.impacts[i] ?? null,
    }));

    // This week is only a question about players who can still go in a lineup.
    const openSides = sidesStillToPlay(metricSides);
    const weekClosed = openSides.length < 2;
    const someClosed = openSides.length < metricSides.length;

    const panels = Object.fromEntries(
      LENSES.map((lens) => {
        const narrowed = lens.id === "this-week" && someClosed;
        if (narrowed && weekClosed) {
          return [
            lens.id,
            <p key={lens.id} className="text-sm leading-relaxed text-ink-muted">
              {openSides.length === 1
                ? `Only ${openSides[0].player.name} still has a game to play in Week ${board.currentWeek}, so there is nothing to compare for this week.`
                : `None of these players has a game left to play in Week ${board.currentWeek}, so there is nothing to compare for this week.`}
            </p>,
          ];
        }
        const compared = narrowed ? openSides : metricSides;
        return [
          lens.id,
          <div key={lens.id}>
            {narrowed && (
              <p className="mb-4 text-sm leading-relaxed text-ink-muted">
                Only players with a game still to play in Week {board.currentWeek} are compared here.
              </p>
            )}
            <HeadToHeadPanel
              sides={compared.map((s) => s.player)}
              metricSides={compared}
              edge={narrowed ? computeGroupEdge(compared, lens.id) : group.edges[lens.id]}
              lens={lens.id}
              valueIsBeacon={context.valueIsBeacon}
            />
          </div>,
        ];
      }),
    ) as Record<LensId, ReactNode>;

    const tabs: BreakdownTab[] = [
      {
        id: "head-to-head",
        label: "Head to head",
        icon: <Swords className="h-4 w-4" />,
        content: affectsEdge(failedReads) ? (
          <LoadFailure>
            The head to head is not worked out because some figures did not load. Reload the page
            to try again.
          </LoadFailure>
        ) : (
          <LensSwitch
            panels={panels}
            defaultLens={weekClosed ? "win-now" : undefined}
            only={offseason ? "dynasty" : undefined}
          />
        ),
      },
    ];

    if (leagueReport) {
      tabs.push({
        id: "your-lineup",
        label: ownTeam ? "Your lineup" : "Lineup",
        icon: <Users className="h-4 w-4" />,
        content: (
          <LeagueTab
            sides={group.sides.map((p, i) => ({ player: p, impact: leagueReport.impacts[i] ?? null }))}
            report={leagueReport}
            ownTeam={ownTeam}
          />
        ),
      });
    }

    tabs.push(
      {
        id: "projections",
        label: "Projections",
        icon: <CalendarRange className="h-4 w-4" />,
        content: failed.has("projections") ? (
          <LoadFailure>Projections could not be loaded. Reload the page to try again.</LoadFailure>
        ) : (
          <ProjectionsTab
            sides={group.sides}
            extras={extras}
            projectionSourceDisplay={projectionSourceDisplay(board.projectionSource)}
            slates={slates}
          />
        ),
      },
      {
        id: "reliability",
        label: "Reliability",
        icon: <Activity className="h-4 w-4" />,
        content: failed.has("reliability") ? (
          <LoadFailure>Reliability could not be loaded. Reload the page to try again.</LoadFailure>
        ) : (
          <ReliabilityTab sides={group.sides} extras={extras} />
        ),
      },
      {
        id: "market",
        label: "Market",
        icon: <LineChart className="h-4 w-4" />,
        content: (
          <MarketTab
            sides={group.sides.map((player) => ({
              player,
              market: extras.get(player.id)?.market ?? null,
              trades: tradesById.get(player.id) ?? [],
              tradesFailed: tradesById.get(player.id) === null,
            }))}
            failedReads={failedReads}
            sourceDisplay={context.sourceDisplay}
            formatDisplay={context.formatDisplay}
          />
        ),
      },
      {
        id: "stats",
        label: "Stats",
        icon: <BarChart3 className="h-4 w-4" />,
        content: <StatsCompare players={stats} />,
      },
    );

    tabsContent = (
      <div className="mt-6 space-y-6">
        {/* A league chosen in this tool becomes the member's current league
            (owner rule 2026-12-21), and the "Working in" bar is told so it
            names it. The slot decides on the server and the action checks
            ownership again; it paints nothing. */}
        {wantsLeague && leagueId && leagueReport && (
          <Suspense fallback={null}>
            <RememberLeagueSlot
              sleeperLeagueId={leagueId}
              viewer={gateViewer(handleGate)}
              announce
            />
          </Suspense>
        )}
        {!offseason && (
          <LeaguePanel
            active={
              leagueReport
                ? {
                    sleeperLeagueId: leagueReport.league.sleeperLeagueId,
                    name: leagueReport.league.name,
                    teamName: leagueReport.team.name,
                    record: leagueReport.team.record,
                    season: leagueReport.league.season,
                    scoringDescription: leagueReport.league.scoringDescription,
                    avatar: leagueAvatar,
                  }
                : null
            }
            handleGate={handleGate}
            defaultSeason={currentNflSeason()}
            applyHrefBase={buildBoardUrl(basePath, params, { league: undefined, roster: undefined })}
            clearHref={buildBoardUrl(basePath, params, { league: undefined, roster: undefined })}
          />
        )}

        {leagueMode.notice && (
          <p
            role="status"
            className="text-sm leading-relaxed text-ink-muted"
          >
            {leagueMode.notice}
          </p>
        )}

        {failedReads.length > 0 && (
          <LoadFailure>
            {`Some figures could not be loaded: ${(Object.keys(BREAKDOWN_READ_LABEL) as BreakdownRead[])
              .filter((read) => failed.has(read))
              .map((read) => BREAKDOWN_READ_LABEL[read])
              .join(", ")}. A blank here does not mean we have no data. Reload the page to try again.`}
          </LoadFailure>
        )}

        <BreakdownTabs tabs={tabs} />

        <PackageHandoff />
      </div>
    );
  }

  if (comparisonFailed) {
    recentForm = Object.fromEntries(board.candidates.map((c) => [c.playerId, FORM_NOT_LOADED]));
    tabsContent = (
      <div className="mt-6">
        <LoadFailure>
          The player comparison could not be loaded. Reload the page to try again.
        </LoadFailure>
      </div>
    );
  }

  if (offseason) {
    // The board is all verdict, so only its note about left out players stays.
    const missing = buildMissingPlayersAlert(board);
    return (
      <div className="space-y-6">
        {missing && (
          <p role="alert" className="text-sm font-medium text-ink">
            {missing}
          </p>
        )}
        {tabsContent ?? (
          <p role="status" className="text-sm leading-relaxed text-ink-muted">
            Add at least two offensive players to compare them. Defensive players cannot be
            compared until next season&apos;s projections are published.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {board.updatedAt && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
          <Clock aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          <span>
            <span className="font-semibold text-ink">
              {weekLabel(board.week, board.season ?? Number(currentNflSeason()))}.
            </span>{" "}
            Projections updated {formatEastern(board.updatedAt)}.
          </span>
        </p>
      )}
      {board.scheduleUnread && (
        <p className="text-sm text-ink-muted">
          {SCHEDULE_UNREAD_NOTICE} Until then, this verdict may include a player whose game has already started.
        </p>
      )}
      <StartSitBoard
        board={board}
        verdict={verdict}
        market={market}
        recentForm={recentForm}
        league={shareLeague}
        basePath={basePath}
      />
      {board.side === "defense" && board.candidates.length >= MIN_START_SIT_PLAYERS && (
        <p className="text-sm leading-relaxed text-ink-muted">
          {board.usesLeagueScoring ? (
            <>
              Defensive players are scored here under this league&apos;s IDP scoring. The comparison
              tabs and the league view cover offensive players only.
            </>
          ) : (
            <>
              Defensive players are scored here under the {board.scoringLabel}, not under your format,
              so a league with its own IDP scoring will see different totals. The comparison tabs and
              the league view cover offensive players only.
            </>
          )}
        </p>
      )}
      {board.candidates.length >= MIN_START_SIT_PLAYERS && (
        <LeagueScoringNote
          side={board.side}
          usesLeagueScoring={board.usesLeagueScoring}
          readFailed={leagueReadFailed}
          formatHeld={leagueFormatHeld}
          formatDisplay={board.format.display}
          scoringLabel={board.scoringLabel}
        />
      )}
      {tabsContent}
    </div>
  );
}

/** One lens's worth of the Head to head tab: the meter, the contribution chart, the table, and the takeaways. */
function HeadToHeadPanel({
  sides,
  metricSides,
  edge,
  lens,
  valueIsBeacon,
}: {
  sides: BreakdownPlayer[];
  metricSides: MetricSide[];
  edge: GroupEdge;
  lens: LensId;
  valueIsBeacon: boolean;
}) {
  return (
    <div className="space-y-6">
      <UnconfirmedStatusNote sides={metricSides} lens={lens} />
      <div className="grid gap-6 xl:grid-cols-2 xl:items-start">
        <BeaconEdgeMeter sides={sides} edge={edge} />
        <EdgeContributionChart sides={sides} edge={edge} />
      </div>

      <div>
        <h3 className="ss-display mb-6 text-[22px] text-ink sm:text-[24px]">Category comparison</h3>
        <BreakdownTable sides={metricSides} edge={edge} valueIsBeacon={valueIsBeacon} />
      </div>

      <QuickTakeaways sides={sides} edge={edge} lens={lens} />
    </div>
  );
}

/**
 * The exit to Signal Check. A head-to-head board is the wrong shape for a
 * real trade, which is usually two for one or three for two. Signal Check
 * already prices multi-asset packages, values picks, and grades the whole
 * deal, so the board points at it rather than growing a second, weaker copy
 * of that engine.
 */
function PackageHandoff() {
  return (
    <section
      aria-labelledby="package-heading"
      className="border-t border-line pt-6"
    >
      <h3 id="package-heading" className="ss-display text-[22px] text-ink sm:text-[24px]">
        Is this actually a bigger trade?
      </h3>
      <p className="mt-4 text-sm leading-relaxed text-ink-muted">
        Real trades are rarely one player for one player. If these players are only part of a bigger deal,
        build the whole thing in the Signal Check trade calculator: it prices multi-player packages and draft
        picks together and grades the trade end to end.
      </p>
      <Link
        href="/tools/trade-calculator"
        className="ss-btn ss-btn-outline mt-6"
      >
        Build the full trade in the Signal Check Trade Calculator
        <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
      </Link>
    </section>
  );
}
