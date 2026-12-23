import type { Metadata } from "next";
import { Suspense, cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { resolveSleeperViewer } from "@/lib/sleeper-handle/resolve";
import { viewerLinkUsername } from "@/lib/sleeper-handle/types";
import {
  leagueHref as buildLeagueHref,
  leagueHrefWithParams,
  leaguePath,
} from "@/lib/league-links";
import { formatTeamLabelCompact } from "@/lib/team-label";
import { LEAGUE_CORE_COLUMNS, pulseLeagueCore, pulseLeagueDerived } from "@/lib/league-pulse";
import { resolveSourceSlug } from "@/lib/preferences";
import { describeSource, getAvailableSources } from "@/lib/source";
import { FFBEACON_SOURCE_SLUG } from "@/lib/signal-check/format";
import { DecisionValuesNotice } from "@/components/decision-values-notice";
import {
  resolveLeagueContext,
  type LeagueContext,
  type LeagueContextEmpty,
} from "@/lib/league-format-resolution";
import {
  loadLeagueTransactions,
  loadTradeAnalyses,
  countTransactionFacets,
  ALL_TYPES_SENTINEL,
  DEFAULT_TYPE_FILTER,
  type TransactionFilter,
} from "@/lib/league-transactions-data";
import { loadLeagueHeaderActions } from "@/lib/league-header-data";
import {
  analyzeLeagueTrades,
  type LeagueTradeSignalCheck,
} from "@/lib/league-signal-check";
import {
  loadStartupPickIndex,
  collectStartupPickQueries,
} from "@/lib/league-startup-picks";
import type { SleeperLeague } from "@/lib/sleeper";
import { loadPickOutcomes, TRANSACTIONS_PAGE_SIZE } from "@/lib/pick-outcomes";
import { TransactionRow } from "@/components/transaction-row";
import { SignalCheckTradeCard } from "@/components/signal-check-trade-card";
import { TransactionFilters } from "@/components/transaction-filters";
import { LeagueShell } from "@/components/league-shell";
import { loadLeagueSeasonView } from "@/lib/league-season/load";
import { Panel } from "@/components/dashboard-panel";
import { leagueMastheadProps } from "@/lib/league-masthead";
import { LayoutDashboard, Users, ArrowRight, type LucideIcon } from "lucide-react";
import { refuseLeagueView } from "@/components/league-view-refused";
import {
  leagueReaderSignedIn,
  storedLeagueForMetadata,
  missingLeagueMetadata,
} from "@/lib/league-reader";
import { LeagueSignInPanel } from "@/components/league-sign-in-panel";
import { LeagueViewLink } from "@/components/league-shell/load-league-view";
import { emptyFeedSentence } from "./empty-feed-sentence";

export const dynamic = "force-dynamic";

/**
 * The core sync, for the page body only, behind its refusals. Cached per
 * request (React's `cache()`, not the Next data cache).
 *
 * generateMetadata reads the stored row (storedLeagueForMetadata) and never
 * syncs. A league we hold no row for is titled "Transactions" unless Sleeper says
 * it does not exist, because the body may be writing that row at the same moment.
 */
const getSyncedLeague = cache(async (sleeperLeagueId: string) => {
  const pulse = await pulseLeagueCore(createAdminClient(), sleeperLeagueId);
  if (!pulse.ok) return null;

  const league =
    pulse.league ??
    (
      await (
        await createClient()
      )
        .from("leagues")
        .select(LEAGUE_CORE_COLUMNS)
        .eq("sleeper_league_id", sleeperLeagueId)
        .maybeSingle()
    ).data;
  return league ? { league, cached: pulse.cached } : null;
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ league_id: string }>;
}): Promise<Metadata> {
  const { league_id } = await params;
  const missing = await missingLeagueMetadata(league_id);
  if (missing) return missing;
  const league = await storedLeagueForMetadata(league_id);
  if (!league) return { title: "Transactions", robots: { index: false, follow: true } };

  const title = `${league.name} Trades & Transactions`;
  const description = `All trades, waiver claims, and free agent moves for ${league.name}.`;
  const ogPath = `/api/og/league/${league_id}`;
  return {
    title,
    description,
    // Never indexed: relevant only to the people in this league. See
    // app/leagues/[league_id]/page.tsx and section 7 of
    // docs/seo/who-should-i-start-and-site-seo-plan.md.
    robots: { index: false, follow: true },
    openGraph: {
      title,
      description,
      images: [{ url: ogPath, width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      images: [ogPath],
    },
  };
}

const PAGE_SIZE = TRANSACTIONS_PAGE_SIZE;

export default async function LeagueTransactionsPage({
  params,
  searchParams,
}: {
  params: Promise<{ league_id: string }>;
  searchParams: Promise<{
    type?: string;
    team?: string;
    week?: string;
    offset?: string;
    source?: string;
    username?: string;
  }>;
}) {
  const { league_id: sleeperLeagueId } = await params;
  // The league page budget (lib/league-view-gate.ts). First, before any read.
  const refused = await refuseLeagueView(sleeperLeagueId);
  if (refused) return refused;
  // The transaction log is public. Trade grades and values need an account
  // (lib/league-locked-pages.ts).
  const signedIn = await leagueReaderSignedIn();
  const sp = await searchParams;
  const adminClient = createAdminClient();
  const supabase = await createClient();

  // Neither of these needs the other's result, so they run together rather
  // than one after another. The core sync (split from the derived half
  // exactly as the deep view does: transaction history, trade values and
  // Power Pulse wait inside a Suspense boundary below, so the page paints
  // its shell immediately instead of holding a blank screen for the whole
  // sync) starts here and nowhere else.
  // Who this page is acting for: the ?username= handle when there is one,
  // otherwise the reader's own saved handle (lib/sleeper-handle/resolve.ts).
  // `linkUsername` is what a link built here may carry, which is the handle
  // only when the reader arrived on one.
  const [synced, viewer] = await Promise.all([
    getSyncedLeague(sleeperLeagueId),
    resolveSleeperViewer(supabase, sp.username),
  ]);
  if (!synced) notFound();
  const { league, cached: pulseCached } = synced;
  const linkUsername = viewerLinkUsername(viewer);

  // The two shell reads. Both are needed before first paint (the switcher, and
  // the source/format line on the info panel), and neither feeds the other.
  const sleeperLeague = league.metadata as unknown as Parameters<
    typeof resolveLeagueContext
  >[1];
  //
  // The season view rides along. This page keeps its feed after the season
  // ends, because a transaction log is a record rather than a forecast; what
  // changes is one sentence above it. A sentence must not cost a round trip of
  // its own in front of the shell, and it fails soft: if the read errors the
  // note simply does not render (see the catch below).
  let readerSourceSlug: string | null = null;
  const [{ otherLeagues }, context, seasonView, sourceRegistry] = await Promise.all([
    loadLeagueHeaderActions(
      supabase,
      league.id,
      sleeperLeagueId,
      viewer,
      league.season != null ? String(league.season) : null,
    ),
    // Format is derived from the Sleeper league settings; only the value source
    // follows the user's preference.
    resolveSourceSlug(supabase, sp.source).then((resolved) => {
      readerSourceSlug = resolved.slug;
      return resolveLeagueContext(adminClient, sleeperLeague, resolved.slug);
    }),
    // Fails soft on purpose. Its only job here is one explanatory sentence, and
    // a sentence must never be able to take the page down.
    loadLeagueSeasonView(supabase, league.id).catch(() => null),
    getAvailableSources(supabase),
  ]);
  // The trade grades always use FF Beacon values; a reader on another source is
  // told so. The page's other values still follow the reader's source.
  const decisionSourceName = describeSource(sourceRegistry, FFBEACON_SOURCE_SLUG);
  const readerSourceName =
    readerSourceSlug && readerSourceSlug !== FFBEACON_SOURCE_SLUG
      ? describeSource(sourceRegistry, readerSourceSlug)
      : null;
  const seasonComplete = seasonView?.phase === "complete";

  // Back-links carry the handle only for a reader who arrived on one, so the
  // switcher and overview context survive a shared link without a saved reader
  // publishing their own handle into every hop.
  const homeHref = linkUsername
    ? `/tools/league-pulse?username=${encodeURIComponent(linkUsername)}`
    : "/tools/league-pulse";
  const leagueHref = buildLeagueHref(sleeperLeagueId, "", linkUsername);
  // Copy link is the clean, shareable canonical URL (no personal username).
  const copyHref = leaguePath(sleeperLeagueId, "/transactions");

  const filter = parseFiltersFromSearchParams(sp);

  // League identity + context for the masthead the shell renders above this
  // section, mirroring every other deep-view surface. Format is derived from
  // the league's Sleeper settings; only the value source respects the user's
  // pick (CLAUDE.md: League Pulse Format Resolution).
  const mastheadProps = leagueMastheadProps(league, context, pulseCached);

  // In-view links back to the other deep-view surfaces. The handle rides along
  // only for a reader who arrived on one; a saved reader's own team is still
  // found on the other side, by their Sleeper user id.
  const overviewHref = leagueHref;
  const teamsHref = buildLeagueHref(sleeperLeagueId, "?tab=teams", linkUsername);

  return (
    <LeagueShell
      sleeperLeagueId={sleeperLeagueId}
      activeTab="transactions"
      viewer={viewer}
      homeHref={homeHref}
      crumbs={[{ label: league.name, href: leagueHref }, { label: "Trades & Transactions" }]}
      copyHref={copyHref}
      copyAriaLabel="Copy link to this league's transactions"
      otherLeagues={otherLeagues}
      masthead={mastheadProps}
    >
      {/* The filter bar and the feed take the main column; the tally and the
          cross-links sit in a right rail. Below xl the grid collapses to one
          column, and the rail lands after the feed rather than in front of it,
          which is why these panels no longer need to be hidden on mobile. */}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          {/* Said out loud rather than left to be discovered. The trade grades
              below are priced at TODAY's player values, which is fine while a
              league is playing and misleading once it has finished: a deal that
              looked even in October can read as a fleecing in May because a
              rookie broke out, and nobody in that league had any way of knowing.
              The rankings on the overview are frozen at the end of the season;
              these grades are not, because pricing a trade as of the day it was
              made needs a dated value lookup this page does not do yet. */}
          <p className="text-xs leading-relaxed text-ink-muted">
            {seasonComplete ? (
              <span className="font-medium text-ink">This season is finished. </span>
            ) : null}
            {signedIn
              ? "Trades are graded at today's player values, not the values on the day of the deal."
              : "This is the league's own record from Sleeper."}
          </p>
          <Suspense fallback={<FeedSkeleton />}>
            <TransactionsFeed
              leagueRowId={league.id}
              sleeperLeagueId={sleeperLeagueId}
              sleeperLeague={league.metadata as unknown as SleeperLeague}
              context={context}
              filter={filter}
              sp={sp}
              resynced={!pulseCached}
              signedIn={signedIn}
              decisionSourceName={decisionSourceName}
              readerSourceName={readerSourceName}
            />
          </Suspense>
        </div>

        <aside
          aria-label="Activity summary and links"
          className="space-y-6 xl:sticky xl:top-4 xl:self-start"
        >
          <Panel eyebrow="Go deeper" title="Explore this league">
            <ul className="space-y-2">
              <li>
                <ExploreLink
                  href={overviewHref}
                  icon={LayoutDashboard}
                  label="League overview"
                  hint="Power rankings and league snapshot"
                />
              </li>
              <li>
                <ExploreLink
                  href={teamsHref}
                  icon={Users}
                  label="Teams and rosters"
                  hint="Compare every roster side by side"
                />
              </li>
            </ul>
          </Panel>
        </aside>
      </div>
    </LeagueShell>
  );
}

/**
 * Everything below the filter bar, and the filter bar itself.
 *
 * All of it depends on the derived half of the pulse (the transaction history),
 * so it lives behind a Suspense boundary and the rest of the page does not wait
 * for it. pulseLeagueDerived coalesces per league, so this boundary and the
 * Activity tally beside it share one sync rather than racing for it.
 */
async function TransactionsFeed({
  leagueRowId,
  sleeperLeagueId,
  sleeperLeague,
  context,
  filter,
  sp,
  resynced,
  signedIn,
  decisionSourceName,
  readerSourceName,
}: {
  /** False for a signed-out reader: the log with no trade grades or values. */
  signedIn: boolean;
  /** Display name of the values the trade grades use (FF Beacon). */
  decisionSourceName: string;
  /** The reader's chosen source when it is not FF Beacon, else null. */
  readerSourceName: string | null;
  leagueRowId: string;
  sleeperLeagueId: string;
  sleeperLeague: SleeperLeague;
  context: LeagueContext | LeagueContextEmpty;
  filter: TransactionFilter;
  sp: Record<string, string | undefined>;
  resynced: boolean;
}) {
  const adminClient = createAdminClient();
  // includePositionalWar: false. Nothing on this page renders a curve.
  await pulseLeagueDerived(adminClient, leagueRowId, {
    resynced,
    includePositionalWar: false,
  });

  const supabase = await createClient();
  const [facets, loaded] = await Promise.all([
    // Facet counts come from the unfiltered set, so a user can see every filter
    // without first picking one.
    loadFacets(supabase, leagueRowId),
    loadLeagueTransactions(supabase, leagueRowId, { ...filter, limit: PAGE_SIZE }),
  ]);
  const { total, rows } = loaded;

  const currentOffset = filter.offset ?? 0;
  const hasPrev = currentOffset > 0;
  const hasNext = currentOffset + rows.length < total;

  // Grade every trade on this page through the real Signal Check pipeline (FF
  // Beacon values, the league's derived format, the published ruleset), so each
  // trade shows the same verdict a user gets typing it into /tools/trade-calculator.
  // Signed out: nothing is graded, so no valuation runs and every trade
  // renders as the plain exchange it is.
  const tradeRows = signedIn ? rows.filter((r) => r.type === "trade") : [];
  // From the loaded identity map rather than the first row, so the labels are
  // right on a page whose first row happens to be a non-trade (or is empty).
  const rosterLabels: Record<number, string> = {};
  for (const [rid, identity] of Object.entries(loaded.rosterIdentities)) {
    rosterLabels[Number(rid)] = identity.teamName;
  }
  // Trades whose grade or values could not be read: said in words on the row,
  // never graded on part of the data.
  const failedTrades = new Set<string>();
  const failTrades = (which: string, ids: typeof tradeRows) => (err: unknown) => {
    console.error(`[transactions] ${which} failed`, leagueRowId, err);
    for (const r of ids) failedTrades.add(r.sleeperTransactionId);
    return null;
  };
  const tradeAnalysis =
    tradeRows.length > 0
      ? await analyzeLeagueTrades(adminClient, {
          sleeperLeague,
          trades: tradeRows.map((r) => ({
            sleeperTransactionId: r.sleeperTransactionId,
            adds: r.adds,
            draftPicks: r.draftPicks,
            createdAtSleeper: r.createdAtSleeper,
          })),
          rosterLabels,
          leagueRowId,
        }).catch(failTrades("trade grades", tradeRows))
      : null;
  const gradedTrades: Map<string, LeagueTradeSignalCheck> =
    tradeAnalysis?.results ?? new Map();

  // Only the trades Signal Check could not take (a three-team deal, an
  // unmatched player) need the plain value analyzer, and they get it
  // concurrently. Normally this list is empty and no valuation runs at all.
  const ungradedTrades = tradeRows.filter(
    (r) => !gradedTrades.has(r.sleeperTransactionId) && !failedTrades.has(r.sleeperTransactionId),
  );

  // The startup index, always with the ADMIN client, because draft_selections is
  // service-role only and the page's user client would read nothing and report
  // every startup pick as unloaded. Signal Check normally builds it and hands it
  // back; it returns without one when Signal Check is disabled or the league's
  // format has no published values, and this feed still has to price startup
  // picks correctly in both of those cases.
  const startupIndex =
    ungradedTrades.length === 0
      ? null
      : (tradeAnalysis?.startupIndex ??
        (context.coverage === "none"
          ? null
          : await loadStartupPickIndex(adminClient, {
              throwOnError: true,
              leagueRowId,
              formatSlug: (context as LeagueContext).formatSlug,
              picks: ungradedTrades.flatMap((r) =>
                collectStartupPickQueries(r.draftPicks, r.createdAtSleeper),
              ),
            }).catch(failTrades("startup picks", ungradedTrades))));

  const fallbackAnalyses = await loadTradeAnalyses(
    supabase,
    leagueRowId,
    context.coverage === "none" ? null : (context as LeagueContext),
    ungradedTrades.filter((r) => !failedTrades.has(r.sleeperTransactionId)),
    loaded,
    startupIndex,
    failedTrades,
  );

  // What each used pick became. League record, so it does not wait on sign-in.
  const pickOutcomes = await loadPickOutcomes(adminClient, {
    leagueRowId,
    trades: rows.filter((r) => r.type === "trade"),
    onPageIds: new Set(rows.map((r) => r.sleeperTransactionId)),
  });

  const coverageOk = signedIn && context.coverage !== "none";
  const sourceDisplay = coverageOk ? context.sourceDisplay : "N/A";
  const formatDisplay = coverageOk ? (context as LeagueContext).formatDisplay : "N/A";

  // `total` is the count AFTER filtering, and the feed is filtered by default,
  // so "N total transactions" would have read as the league's whole history
  // while showing only its trades. Name what is actually on screen instead.
  const showingOnlyTrades =
    filter.types?.length === 1 && filter.types[0] === DEFAULT_TYPE_FILTER;
  const noun = showingOnlyTrades
    ? total === 1
      ? "trade"
      : "trades"
    : total === 1
      ? "transaction"
      : "transactions";
  const feedTitle = showingOnlyTrades ? "Trades" : "Transactions";
  const countLabel = `${total} ${noun}`;

  return (
    <>
      <TransactionFilters
        sleeperLeagueId={sleeperLeagueId}
        types={facets.types}
        teams={facets.teams}
        weeks={facets.weeks}
        defaultType={DEFAULT_TYPE_FILTER}
        allTypesValue={ALL_TYPES_SENTINEL}
        resultLabel={countLabel}
      />

      {signedIn ? null : (
        <LeagueSignInPanel
          sleeperLeagueId={sleeperLeagueId}
          title="Sign in for trade grades and values"
          body="Every trade, waiver claim and FAAB bid in this league is open to everyone. Signal Check grades and player values need a free FF Beacon account."
          returnPath={leaguePath(sleeperLeagueId, "/transactions")}
        />
      )}

      <Panel
              eyebrow="Feed"
              title={feedTitle}
              helper={
                gradedTrades.size > 0
                  ? `${countLabel}. Graded by Signal Check using FF Beacon values${tradeAnalysis?.formatDisplay ? ` in ${tradeAnalysis.formatDisplay}` : ""}.`
                  : coverageOk
                    ? `${countLabel}, values via ${sourceDisplay} in ${formatDisplay}.`
                    : `${countLabel}.`
              }
              bodyClassName="pt-4"
            >
              {tradeAnalysis?.formatNotice && (
                <p
                  role="status"
                  className="mb-4 text-xs leading-relaxed text-ink-muted"
                >
                  {tradeAnalysis.formatNotice}
                </p>
              )}

              {rows.length === 0 ? (
                <div className="py-12">
                  <p className="text-sm text-ink-muted">
                    {emptyFeedSentence(showingOnlyTrades, filter.week ?? null, filter.rosterIds !== undefined)}
                  </p>
                  {filter.week != null ? (
                    <LeagueViewLink
                      sleeperLeagueId={sleeperLeagueId}
                      rest="/transactions"
                      linkUsername={null}
                      changes={{ week: null, offset: null }}
                      focusId="transaction-filters-show"
                      className="mt-2 inline-flex min-h-11 items-center text-sm text-accent underline"
                    >
                      Show all weeks
                    </LeagueViewLink>
                  ) : null}
                </div>
              ) : (
                // Wide gaps. Each entry opens on its own top rule, and the
                // empty space between entries says one has ended.
                <ol
                  className="space-y-8"
                  role="list"
                  aria-label={showingOnlyTrades ? "League trades" : "League transactions"}
                >
                  {rows.map((row) => {
                    const graded =
                      row.type === "trade"
                        ? gradedTrades.get(row.sleeperTransactionId)
                        : undefined;
                    return (
                      <li key={row.sleeperTransactionId} id={`tx-${row.sleeperTransactionId}`}>
                        {graded ? (
                          <SignalCheckTradeCard
                            view={graded.view}
                            assetMeta={graded.assetMeta}
                            sleeperLeagueId={sleeperLeagueId}
                            sleeperTransactionId={row.sleeperTransactionId}
                            week={row.week}
                            createdAtSleeper={row.createdAtSleeper}
                            status={row.status}
                            sourceSlug={coverageOk ? context.sourceSlug : null}
                            startup={graded.startup}
                            pickOutcomes={pickOutcomes.get(row.sleeperTransactionId)}
                          />
                        ) : (
                          <TransactionRow
                            data={{
                              ...row,
                              analysis: fallbackAnalyses.get(row.sleeperTransactionId) ?? null,
                              valuesFailed: failedTrades.has(row.sleeperTransactionId),
                            }}
                            sleeperLeagueId={sleeperLeagueId}
                            pickOutcomes={pickOutcomes.get(row.sleeperTransactionId)}
                          />
                        )}
                      </li>
                    );
                  })}
                </ol>
              )}

              {gradedTrades.size > 0 ? (
                <DecisionValuesNotice
                  decisionSourceName={decisionSourceName}
                  readerSourceName={readerSourceName}
                  className="mt-6"
                />
              ) : null}

              {(hasPrev || hasNext) && (
                <nav
                  aria-label="Transactions pagination"
                  className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line-soft pt-4"
                >
                  <p className="text-xs text-ink-subtle">
                    Showing {currentOffset + 1}-{currentOffset + rows.length} of {total}
                  </p>
                  <div className="flex gap-2">
                    <PaginationLink
                      disabled={!hasPrev}
                      href={buildHref(sleeperLeagueId, sp, Math.max(0, currentOffset - PAGE_SIZE))}
                      label="Previous"
                    />
                    <PaginationLink
                      disabled={!hasNext}
                      href={buildHref(sleeperLeagueId, sp, currentOffset + PAGE_SIZE)}
                      label="Next"
                    />
                  </div>
                </nav>
              )}
      </Panel>
    </>
  );
}

/**
 * Stand-in for the feed while the derived sync finishes. Announced politely so
 * a screen reader hears that work is in progress rather than sitting on
 * silence, and replaced in place the moment the real feed streams in.
 */
function FeedSkeleton() {
  return (
    <div role="status" aria-live="polite" className="space-y-6">
      <div>
        <p className="text-sm text-ink-muted">Loading filters</p>
      </div>
      <div>
        <p className="text-sm text-ink-muted">Loading transactions</p>
        <div aria-hidden="true" className="mt-4 space-y-8">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-40 animate-pulse motion-reduce:animate-none bg-wash" />
          ))}
        </div>
      </div>
    </div>
  );
}

function ExploreLink({
  href,
  icon: Icon,
  label,
  hint,
}: {
  href: string;
  icon: LucideIcon;
  label: string;
  hint: string;
}) {
  return (
    <Link
      href={href}
      className="ss-row-edge group flex min-h-11 items-center gap-3 border-b border-line-soft py-3 transition-colors hover:bg-wash focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <span
        aria-hidden="true"
        className="flex h-8 w-8 shrink-0 items-center justify-center text-ink"
      >
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-ink">{label}</span>
        <span className="block truncate text-xs text-ink-subtle">{hint}</span>
      </span>
      <ArrowRight
        aria-hidden="true"
        className="h-4 w-4 shrink-0 text-ink-subtle transition-colors group-hover:text-ink"
      />
    </Link>
  );
}

function PaginationLink({
  disabled,
  href,
  label,
}: {
  disabled: boolean;
  href: string;
  label: string;
}) {
  if (disabled) {
    return (
      <span
        className="ss-btn ss-btn-outline ss-btn-sm"
        aria-disabled="true"
      >
        {label}
      </span>
    );
  }
  return (
    <Link
      href={href}
      className="ss-btn ss-btn-outline ss-btn-sm"
    >
      {label}
    </Link>
  );
}

function buildHref(
  sleeperLeagueId: string,
  sp: Awaited<Promise<Record<string, string | undefined>>>,
  offset: number,
): string {
  const params = new URLSearchParams();
  if (sp.type) params.set("type", sp.type);
  if (sp.team) params.set("team", sp.team);
  if (sp.week) params.set("week", sp.week);
  if (sp.source) params.set("source", sp.source);
  if (sp.username) params.set("username", sp.username);
  if (offset > 0) params.set("offset", String(offset));
  return leagueHrefWithParams(sleeperLeagueId, "/transactions", params);
}

function parseFiltersFromSearchParams(sp: {
  type?: string;
  team?: string;
  week?: string;
  offset?: string;
}): TransactionFilter {
  const explicitTypes = sp.type
    ? sp.type.split(",").map((v) => v.trim()).filter((v) => v.length > 0)
    : [];
  const types =
    sp.type === ALL_TYPES_SENTINEL
      ? undefined
      : explicitTypes.length > 0
        ? explicitTypes
        : [DEFAULT_TYPE_FILTER];
  const rosterIds = sp.team
    ? sp.team
        .split(",")
        .map((v) => Number.parseInt(v.trim(), 10))
        .filter((n) => Number.isFinite(n))
    : undefined;
  const week = sp.week ? Number.parseInt(sp.week, 10) : null;
  const offset = sp.offset ? Math.max(0, Number.parseInt(sp.offset, 10)) : 0;
  // Sleeper's transactions endpoint only returns the league's current season,
  // so there's no season filter, the synced rows already share one season.
  return {
    types,
    rosterIds: rosterIds && rosterIds.length > 0 ? rosterIds : undefined,
    week: Number.isFinite(week) ? week : null,
    offset,
  };
}

async function loadFacets(
  supabase: Awaited<ReturnType<typeof createClient>>,
  leagueRowId: string,
): Promise<{
  types: Array<{ value: string; label: string; count: number }>;
  teams: Array<{ rosterId: number; label: string }>;
  weeks: number[];
}> {
  // No season facet, Sleeper's transactions endpoint only returns the
  // league's current season, so the synced rows already share one season.
  // Paged: a league can hold more than 1000 transactions. A failed read throws
  // rather than showing empty or undercounted facets.
  const allRows: Array<{ type: string; week: number | null; status: string | null }> =
    await fetchAllRows("transaction facets", (from, to) =>
      supabase
        .from("league_transactions")
        .select("type, week, status")
        .eq("league_id", leagueRowId)
        .order("id", { ascending: true })
        .range(from, to),
    );

  const { typeCounts, weeks: weekSet } = countTransactionFacets(allRows);

  const labelMap: Record<string, string> = {
    trade: "Trade",
    waiver: "Waiver",
    free_agent: "Free agent",
    commissioner: "Commissioner",
  };
  const types = Array.from(typeCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([value, count]) => ({
      value,
      label: labelMap[value] ?? value,
      count,
    }));

  // Build team facet
  const [{ data: rosterRows }, { data: userRows }] = await Promise.all([
    supabase
      .from("rosters")
      .select("sleeper_roster_id, owner_user_id")
      .eq("league_id", leagueRowId)
      .order("sleeper_roster_id", { ascending: true }),
    supabase
      .from("league_users")
      .select("sleeper_user_id, display_name, team_name")
      .eq("league_id", leagueRowId),
  ]);
  const userBySleeperId = new Map(userRows?.map((u) => [u.sleeper_user_id, u]) ?? []);
  const teams = (rosterRows ?? []).map((r) => {
    const u = r.owner_user_id ? userBySleeperId.get(r.owner_user_id) : null;
    return {
      rosterId: r.sleeper_roster_id,
      // Compact, because these are dropdown options with a fixed width. The
      // handle survives the trim; the team name is what gets clipped.
      label: formatTeamLabelCompact({
        teamName: u?.team_name,
        username: u?.display_name,
        sleeperRosterId: r.sleeper_roster_id,
      }),
    };
  });

  return {
    types,
    teams,
    weeks: Array.from(weekSet).sort((a, b) => b - a),
  };
}
