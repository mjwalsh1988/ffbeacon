import type { Metadata } from "next";
import { Suspense, cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { isDefender } from "@/lib/site";
import { loadPowerPulseSettings } from "@/lib/power-pulse/settings";
import { idpEnabledFrom } from "@/lib/power-pulse/default-settings";
import { idpReadsFor } from "@/lib/power-pulse/idp-reads";
import { resolveSleeperViewer } from "@/lib/sleeper-handle/resolve";
import { viewerLinkUsername } from "@/lib/sleeper-handle/types";
import { managerPulseHref } from "@/lib/manager-pulse-href";
import { loadSiteLayout } from "@/lib/site-layout/settings";
import {
  leagueHref as buildLeagueHref,
  leagueHrefWithParams,
  leaguePath,
} from "@/lib/league-links";
import { LEAGUE_CORE_COLUMNS, pulseLeagueCore, pulseLeagueDerived } from "@/lib/league-pulse";
import { resolveSourceSlug } from "@/lib/preferences";
import { resolveLeagueContext } from "@/lib/league-format-resolution";
import { getAvailableSources, describeSource } from "@/lib/source";
import { FFBEACON_SOURCE_SLUG } from "@/lib/signal-check/format";
import { DecisionValuesNotice } from "@/components/decision-values-notice";
import { loadLeagueHeaderActions } from "@/lib/league-header-data";
import { leagueMastheadProps } from "@/lib/league-masthead";
import { LeagueShell } from "@/components/league-shell";
import { PostSeasonNotice } from "@/components/league-season/post-season-notice";
import { loadLeagueSeasonView } from "@/lib/league-season/load";
import { Panel } from "@/components/dashboard-panel";
import { ChoppedState } from "@/components/league-season/chopped-state";
import { tradeGateCopy } from "@/lib/trade-finder/season-gate";
import type { PlayerOption } from "@/components/trade-finder";
import { KeptTradeFinder } from "@/components/trade-ideas/kept-trade-finder";
import {
  ModeTabs,
  type TradeIdeasMode,
} from "@/components/trade-ideas/mode-tabs";
import {
  EvaluationState,
  OFFSEASON_LOADING,
} from "@/components/trade-ideas/evaluation-states";
import { TradeVerdict } from "@/components/trade-ideas/trade-verdict";
import { AnnouncedLoadLink } from "@/components/announced-load-link";
import { YourTeamPanel } from "@/components/trade-ideas/your-team-panel";
import { PickSourceNotice } from "@/components/trade-ideas/pick-source-notice";
import type { BuilderTeam } from "@/components/trade-ideas/trade-builder";
import { leagueBuilderFor } from "@/components/trade-builder/choose-league-builder";
import { LeagueSignalReport } from "@/components/trade-builder/league-signal-report";
import { loadTradeFinderLeague } from "@/lib/trade-finder-data";
import { loadDeclinedKeys } from "@/lib/trade-finder-declines";
import {
  choicesKey,
  dealLimits,
  hasDealLimits,
  isEmptyChoices,
  strategyFor,
} from "@/lib/league-blueprint/choices";
import { choiceLeagueOf, loadMemberChoices, type ChoiceLeague } from "@/lib/league-blueprint/choices-store";
import { teamStatusWords } from "@/lib/league-team-status";
import { withUsername } from "@/lib/league-links";
import { ChoicesNotice, type ChoicesNoticeState } from "@/components/game-plan-choices/choices-notice";
import { ChoicesResult } from "@/components/game-plan-choices/choices-result";
import { ChoicesSection } from "@/components/game-plan-choices/choices-section";
import { findTrades } from "@/lib/trade-finder/engine";
import { getManagerTendencies } from "@/lib/manager-pulse/service";
import { loadManagerPulseSettings, type ManagerPulseSettings } from "@/lib/manager-pulse/settings";
import type { ManagerTendency } from "@/lib/manager-pulse/types";
import { gradeSuggestions } from "@/lib/trade-finder-grade";
import { loadSavedKeys } from "@/lib/trade-finder-saves";
import { loadSignalCheckSettings } from "@/lib/signal-check/settings";
import { DEFAULT_TRADE_QUALITY_CONFIG } from "@/lib/trade-quality";
import { loadPowerPulseView } from "@/lib/league-power-pulse-data";
import {
  decodeProposal,
  encodeProposalQuery,
  type ProposalParams,
} from "@/lib/trade-impact/proposal-url";
import {
  claimTradeEntrySlot,
  claimTradeEvaluationSlot,
  claimTradeSuggestionSlot,
} from "@/lib/trade-impact/rate-limit";
import {
  evaluateValidatedTrade,
  validateProposal,
} from "@/lib/trade-impact/evaluate";
import { loadPositionalWarContext } from "@/lib/trade-impact/positional-war-context";
import type { TradeProposal } from "@/lib/trade-impact/types";
import {
  emphasisForCategory,
  type LeagueEmphasis,
} from "@/lib/league-emphasis";
import { categorizeLeague } from "@/lib/league-category";
import { noticeText } from "@/lib/trade-finder/notice";
import {
  TRADE_POSITIONS,
  TRADE_STRATEGIES,
  inferStrategy,
  readTradePosition,
  readTradeStrategy,
  type TradePosition,
  type TradeStrategy,
} from "@/lib/trade-finder/types";
import { refuseLeagueView } from "@/components/league-view-refused";
import { lockedLeaguePage } from "@/lib/league-locked-pages";
import { lockedLeagueMetadata, storedLeagueForMetadata } from "@/lib/league-reader";
import { loadViewerCandidates } from "@/lib/league-positional-war-data";
import { matchViewerRoster } from "@/lib/league-viewer";
import {
  carriesOver,
  finderChoicesNotice,
  isOwnTeam,
  OFFSEASON_SENTENCE,
  showsPostSeasonNotice,
  withoutFinishedSeason,
} from "./season-view";
import type { SleeperLeague } from "@/lib/sleeper";

/**
 * Suggestions handed to the client on first paint.
 *
 * Matches the search action's window, so the tab opens with the same amount of
 * ranking behind the arrows that a Search press would hand back.
 */
const INITIAL_WINDOW = 12;

export const dynamic = "force-dynamic";

/**
 * The core sync and the league row, once per request.
 *
 * The page body only, behind its refusals, cached per request (React's
 * `cache()`, not the Next data cache). generateMetadata reads the stored row
 * (storedLeagueForMetadata) and never syncs.
 *
 * Reads the row off `pulseLeagueCore`'s own result rather than selecting it
 * again: every column this page asks for is already in LEAGUE_CORE_COLUMNS.
 * The fallback select only runs on the null branch the core's own contract
 * allows.
 *
 * `resyncSettled` because a trade builder never opens on old rosters: a
 * finished dynasty or keeper league keeps trading all offseason. The 60 minute
 * cache still applies. A finished one-year league only shows the season-over
 * notice, so it stays on the stored copy: a resync drops the stored brackets,
 * and the notice path never runs the derived pass that puts them back.
 */
const getSyncedLeague = cache(async (sleeperLeagueId: string) => {
  const stored = await storedLeagueForMetadata(sleeperLeagueId);
  const pulse = await pulseLeagueCore(createAdminClient(), sleeperLeagueId, {
    resyncSettled:
      stored !== null && carriesOver({ settings: stored.settings } as unknown as SleeperLeague),
  });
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

/**
 * Build mode's league read, done once per request.
 *
 * Three separate places on the page need the same rosters, values, and picks:
 * the builder's asset lists, the rail's "your team" figures, and the identity
 * check that works out which roster belongs to the reader. Wrapped in
 * `React.cache` and keyed on primitives, so those three are one read rather than
 * three, without any of them having to know about the others or be reordered
 * into a single component.
 *
 * The derived pulse runs inside it for the same reason the suggestion section
 * awaits it: the Power Pulse cache and the transaction history are what the
 * status labels and the rail figures come from, and they have to exist before
 * either is read.
 */
const loadBuilderLeague = cache(
  async (
    sleeperLeagueId: string,
    leagueRowId: string,
    resynced: boolean,
    sourceSlug: string | null,
    searchedUsername: string | null,
    viewerSleeperUserId: string | null,
    rosterParam: number | null,
    /** The season is over in a league that carries on. See withoutFinishedSeason. */
    offseason: boolean,
  ) => {
    const supabase = await createClient();
    const adminClient = createAdminClient();
    await pulseLeagueDerived(adminClient, leagueRowId, { resynced });
    // A failed read is "failed", never null: null means "no value source
    // covers this league", and telling a reader that because a query timed out
    // sends them looking for a problem that is not there.
    return loadTradeFinderLeague(supabase, {
      sleeperLeagueId,
      sourceSlug,
      // The Sleeper user id first (resolveMyRosterId tries roster, then id,
      // then handle), because a saved handle is a username and the teams carry
      // display names.
      identity: {
        sleeperUserId: viewerSleeperUserId,
        username: searchedUsername,
        rosterId: rosterParam,
      },
    })
      .then((league) => (offseason && league ? withoutFinishedSeason(league) : league))
      .catch((err: unknown) => {
      console.error("[trade-ideas] league read failed", err);
      return "failed" as const;
    });
  },
);

/** What a section renders when the league read failed. */
function LeagueReadFailed() {
  return (
    <EvaluationState
      kind="error"
      message="We could not read this league just now. Reload the page to try again."
    />
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ league_id: string }>;
}): Promise<Metadata> {
  const { league_id } = await params;
  // Signed out: the preview card only, from the stored row, with no sync
  // (lib/league-locked-pages.ts).
  const lockedMetadata = await lockedLeagueMetadata(
    league_id,
    lockedLeaguePage("trade-ideas"),
    `/api/og/league/${league_id}`,
  );
  if (lockedMetadata) return lockedMetadata;
  const league = await storedLeagueForMetadata(league_id);
  if (!league) return { title: "Trade Ideas", robots: { index: false, follow: true } };

  const title = `${league.name} Trade Ideas`;
  const description = `Trades worth offering in ${league.name}, and a builder that grades any deal you propose against your lineup and your value.`;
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
    twitter: { card: "summary_large_image", title, images: [ogPath] },
  };
}

export default async function LeagueTradeFinderPage({
  params,
  searchParams,
}: {
  params: Promise<{ league_id: string }>;
  searchParams: Promise<
    {
      source?: string;
      username?: string;
      roster?: string;
      mode?: string;
      /** Build mode, dynasty only: "contender" (Compete) or "value" (Rebuild). */
      strategy?: string;
      /** "standard" leaves the member's saved choices out of the suggestions. */
      plan?: string;
    } & ProposalParams
  >;
}) {
  const { league_id: sleeperLeagueId } = await params;
  // The league page budget (lib/league-view-gate.ts). First, before any read.
  const refused = await refuseLeagueView(
    sleeperLeagueId,
    lockedLeaguePage("trade-ideas"),
    searchParams,
  );
  if (refused) return refused;
  const sp = await searchParams;
  const mode: TradeIdeasMode = sp.mode === "build" ? "build" : "suggested";
  const rosterParam = (() => {
    if (typeof sp.roster !== "string" || !sp.roster.trim()) return null;
    const n = Number.parseInt(sp.roster, 10);
    return Number.isFinite(n) ? n : null;
  })();

  // The same first-touch pulse every deep-view surface runs, so this tab works
  // as a direct link rather than only after somebody visited Overview. Core
  // only: the derived half feeds the suggestion engine, so it runs inside the
  // streamed section below instead of holding the header back.
  const adminClient = createAdminClient();
  const synced = await getSyncedLeague(sleeperLeagueId);
  if (!synced) notFound();
  const { league, cached: pulseCached } = synced;

  const supabase = await createClient();

  // Who this page is acting for: the ?username= handle when there is one,
  // otherwise the reader's own saved handle (lib/sleeper-handle/resolve.ts).
  // `linkUsername` is what a link built here may carry, which is the handle
  // only when the reader arrived on one.
  const viewer = await resolveSleeperViewer(supabase, sp.username);
  const searchedUsername = viewer?.username ?? null;
  const linkUsername = viewerLinkUsername(viewer);

  const sleeperLeague = league.metadata as unknown as Parameters<
    typeof resolveLeagueContext
  >[1];

  // WAVE (post-league). None of these four needs another's result: the header
  // actions need league.id and the viewer resolved above; the source
  // preference and the signed-in check need only the request's own session.
  //
  // The season view rides in this wave rather than in front of it. Trade Ideas
  // prices a deal by what it does to the rest of the season, and with no weeks
  // left there is no rest of the season: the engine would run against an empty
  // slate and return a confident zero for every offer, which is the same
  // defect Power Pulse refuses to cache. It needs nothing the others produce,
  // so awaiting it on its own line would put a whole round trip in front of
  // the wave that exists to avoid one.
  const [{ otherLeagues }, resolvedSource, userResult, seasonView, registry] =
    await Promise.all([
      loadLeagueHeaderActions(
        supabase,
        league.id,
        sleeperLeagueId,
        viewer,
        league.season != null ? String(league.season) : null,
      ),
      resolveSourceSlug(supabase, sp.source),
      supabase.auth.getUser(),
      loadLeagueSeasonView(supabase, league.id),
      getAvailableSources(supabase),
    ]);
  // Owner rule 2026-12-21: a tool that returns a decision always prices on FF
  // Beacon values, whatever source the reader chose. The reader's own source
  // only feeds the mode tab links and the notice below.
  const decisionSource = FFBEACON_SOURCE_SLUG;
  const readerName =
    resolvedSource.slug && resolvedSource.slug !== decisionSource
      ? describeSource(registry, resolvedSource.slug)
      : null;
  const user = userResult.data.user;

  // No handle on the crumbs for a saved reader: /tools/league-pulse resolves
  // the same identity itself, and the deep view matches on the Sleeper user id.
  const qs = linkUsername
    ? `?username=${encodeURIComponent(linkUsername)}`
    : "";
  const homeHref = `/tools/league-pulse${qs}`;
  const leagueHref = buildLeagueHref(sleeperLeagueId, "", linkUsername);

  // Format is the league's own and the value source is always FF Beacon.
  const context = await resolveLeagueContext(
    adminClient,
    sleeperLeague,
    decisionSource,
  );

  const mastheadProps = leagueMastheadProps(league, context, pulseCached);

  // A dynasty or keeper league keeps trading after its season, so only a
  // one-year league is closed by the notice.
  const seasonComplete = seasonView?.phase === "complete";
  const postSeason = showsPostSeasonNotice({
    complete: seasonComplete,
    sleeperLeague,
    isDynasty: context.derived.league_type === "dynasty",
  });

  return (
    <LeagueShell
      sleeperLeagueId={sleeperLeagueId}
      activeTab="trade-ideas"
      activeSection={mode === "build" ? "trade" : "trade-ideas"}
      viewer={viewer}
      homeHref={homeHref}
      crumbs={[
        { label: league.name, href: leagueHref },
        { label: "Trade Ideas" },
      ]}
      copyHref={leaguePath(sleeperLeagueId, "/trade-ideas")}
      copyAriaLabel="Copy link to this league's Trade Ideas"
      otherLeagues={otherLeagues}
      masthead={{ ...mastheadProps, sourceIsFixed: true }}
    >
      {postSeason ? (
        <PostSeasonNotice
          title="This league's season is over"
          explanation="There is nothing to trade for in this league now."
          champion={null}
          season={league.season != null ? Number(league.season) : null}
          links={[
            {
              href: leagueHref,
              label: "League overview",
              hint: "Every team in this league",
            },
          ]}
        />
      ) : (
      <>
        <section
          aria-labelledby="tf-intro"
        >
          {/* The masthead above already says League Pulse, so this eyebrow
              names what the section does instead of repeating the brand. */}
          <p className="ss-kicker">
            Offer builder
          </p>
          {/* An h2: the masthead above owns this page's h1 (the league name). */}
          <h2
            id="tf-intro"
            className="ss-display mt-2 text-[28px] text-ink sm:text-[32px]"
          >
            Trade Ideas
          </h2>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-ink-muted">
            One deal at a time, built from every roster in this league.
          </p>
        </section>

        {seasonComplete && (
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink">
            {OFFSEASON_SENTENCE}
          </p>
        )}

        {/* Both modes are addresses, so the tabs sit above whichever one is
            showing rather than inside it. */}
        <div className="mt-4">
          <ModeTabs
            active={mode}
            sleeperLeagueId={sleeperLeagueId}
            linkUsername={linkUsername}
            source={sp.source ?? null}
            rosterId={rosterParam}
          />
        </div>

        <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0">
            {mode === "build" ? (
              // Streamed for the same reason the suggestion browser is: the
              // rosters, values, and projections behind the asset lists take a
              // couple of seconds, and the masthead, the tabs, and the rail have
              // no reason to wait on them.
              <Suspense fallback={<BuilderSkeleton />}>
                <BuildSection
                  emphasis={emphasisForCategory(
                    categorizeLeague(sleeperLeague as never),
                  )}
                  sleeperLeagueId={sleeperLeagueId}
                  leagueRowId={league.id}
                  resynced={!pulseCached}
                  sourceSlug={decisionSource}
                  linkSource={sp.source ?? null}
                  season={league.season ?? null}
                  searchedUsername={searchedUsername}
                  viewerSleeperUserId={viewer?.sleeperUserId ?? null}
                  linkUsername={linkUsername}
                  rosterParam={rosterParam}
                  proposalParams={{ with: sp.with, in: sp.in, out: sp.out }}
                  strategyParam={readTradeStrategy(sp.strategy)}
                  seasonComplete={seasonComplete}
                />
              </Suspense>
            ) : (
              <>
                {/* The intro strip above owns an h2, so the working area needs
                    one of its own rather than opening on an h3 inside the
                    card. */}
                <h2 className="sr-only">Suggested trade</h2>
                {/* Streamed. Reading a league is a couple of seconds of rosters,
                    values, and projections, and holding the whole page on it
                    would mean the tabs and the league identity arrive at the
                    same time as the deal. The header paints first and this fills
                    in behind it, matching how the Overview tab streams its
                    rankings. */}
                <Suspense fallback={<FinderSkeleton />}>
                  <TradeFinderSection
                    league={league}
                    sleeperLeagueId={sleeperLeagueId}
                    leagueRowId={league.id}
                    resynced={!pulseCached}
                    sourceSlug={decisionSource}
                    linkSource={sp.source ?? null}
                    season={league.season ?? null}
                    searchedUsername={searchedUsername}
                    viewerSleeperUserId={viewer?.sleeperUserId ?? null}
                    linkUsername={linkUsername}
                    rosterParam={rosterParam}
                    isSignedIn={Boolean(user)}
                    seasonComplete={seasonComplete}
                    standard={sp.plan === "standard"}
                  />
                </Suspense>
              </>
            )}

            {/* Once, under whichever mode's result is showing. */}
            <DecisionValuesNotice
              decisionSourceName={describeSource(registry, decisionSource)}
              readerSourceName={readerName}
              className="mt-6"
            />
          </div>

          <aside
            aria-label="About these numbers"
            className="space-y-6 xl:sticky xl:top-4 xl:self-start"
          >
            {/* Build mode only. It is the scale the evaluation's figures are
                read against: "adds 4.3 points a week" means something different
                next to 6.4 projected wins than next to 9.1. On the suggested
                tab the card carries its own before-and-after, so the panel would
                be repeating what is already on screen. */}
            {mode === "build" && (
              <Suspense fallback={<YourTeamSkeleton />}>
                <YourTeamRail
                  sleeperLeagueId={sleeperLeagueId}
                  leagueRowId={league.id}
                  resynced={!pulseCached}
                  sourceSlug={decisionSource}
                  formatConfigId={context.formatConfigId}
                  season={league.season ?? null}
                  searchedUsername={searchedUsername}
                  viewerSleeperUserId={viewer?.sleeperUserId ?? null}
                  rosterParam={rosterParam}
                  seasonComplete={seasonComplete}
                />
              </Suspense>
            )}

            {/* Sources, not a lesson. Each line names one input and stops; the
                reasoning behind them belongs in the docs, not in a rail the
                reader passes every time they open the tab. */}
            <Panel eyebrow="How this works" title="Where the numbers come from">
              <dl className="space-y-2 text-sm text-ink-muted">
                {!seasonComplete && (
                  <>
                    <SourceLine
                      term="Standings"
                      detail="Power Pulse, same as the rankings table"
                    />
                    <SourceLine
                      term="Lineup impact"
                      detail="your optimal lineup under this league's scoring"
                    />
                  </>
                )}
                <SourceLine
                  term="Values"
                  detail={`${mastheadProps.formatDisplay} via ${mastheadProps.sourceDisplay}`}
                />
              </dl>
              <p className="mt-3 border-t border-line-soft pt-3 text-xs leading-relaxed text-ink-muted">
                We cannot see what another manager is attached to. These are
                offers, not predictions.
              </p>
            </Panel>
          </aside>
        </div>
      </>
      )}
    </LeagueShell>
  );
}

/**
 * Manager Pulse tendencies, keyed by Sleeper roster id so the engine never
 * has to know a Sleeper user id exists.
 *
 * ONE query against `rosters` for (sleeper_roster_id, owner_user_id), which
 * is the only new read this feature adds to the page: `owner_user_id` is
 * already the raw Sleeper user id (lib/league-pulse.ts writes it straight
 * from Sleeper's own `owner_id`, and lib/trade-finder-data.ts already
 * compares it against a searched `sleeperUserId` for the same reason), so no
 * separate join against `league_users` is needed to get from a roster to the
 * id Manager Pulse keys tendencies on.
 *
 * `getManagerTendencies` is its own single batched, cache-only read (see
 * lib/manager-pulse/service.ts): it never queries Sleeper and never queues a
 * capture, so a league nobody has ever looked up in Manager Pulse costs this
 * page nothing beyond the one query above and comes back an empty map, which
 * the engine reads as "no opinion" rather than as a neutral one.
 *
 * Split into two steps (finding 6) so the roster-owner read below can run
 * IN PARALLEL with `loadManagerPulseSettings`, rather than after it. The
 * settings row is loaded exactly once by the caller and threaded through to
 * `getManagerTendencies`, so it never issues its own second read of
 * manager_pulse_settings on top of the one this page already needs for
 * `tendencyThresholds`.
 */

/** Every roster's Sleeper owner id, for the tendency lookup below. */
async function loadRosterOwners(
  admin: ReturnType<typeof createAdminClient>,
  leagueRowId: string,
): Promise<Array<{ rosterId: number; ownerUserId: string }>> {
  const { data, error } = await admin
    .from("rosters")
    .select("sleeper_roster_id, owner_user_id")
    .eq("league_id", leagueRowId);
  if (error || !data) return [];

  return data
    .filter(
      (r): r is typeof r & { owner_user_id: string } =>
        typeof r.owner_user_id === "string" && r.owner_user_id.length > 0,
    )
    .map((r) => ({ rosterId: Number(r.sleeper_roster_id), ownerUserId: r.owner_user_id }));
}

/** Manager Pulse tendencies for the given roster owners, keyed by Sleeper
 *  roster id. `settings` is the caller's already-loaded settings row. */
async function tendenciesFromRosterOwners(
  admin: ReturnType<typeof createAdminClient>,
  rosterOwners: Array<{ rosterId: number; ownerUserId: string }>,
  settings: ManagerPulseSettings,
): Promise<Map<number, ManagerTendency>> {
  const out = new Map<number, ManagerTendency>();
  const sleeperUserIds = Array.from(new Set(rosterOwners.map((r) => r.ownerUserId)));
  if (sleeperUserIds.length === 0) return out;

  const tendenciesByUser = await getManagerTendencies(admin, { sleeperUserIds }, settings);
  for (const { rosterId, ownerUserId } of rosterOwners) {
    const tendency = tendenciesByUser.get(ownerUserId);
    if (tendency) out.set(rosterId, tendency);
  }
  return out;
}

/**
 * The choices panel with `state` where the suggestions would be, for a load that
 * was refused or failed. Saving a choice refreshes this page, so a refusal must
 * never take away the panel the member is working in. The team is matched from
 * two small reads, the same rule the full league read uses. The panel stays the
 * first child of the section, as it is beside the suggestions, so it keeps its
 * place, its message and the reader's focus. The suggestion browser keeps its
 * place the same way, with the reader's filters (KeptTradeFinder), and `state`
 * shows only when there is no earlier list.
 */
async function choicesWithState({
  league,
  rosterParam,
  searchedUsername,
  viewerSleeperUserId,
  standard,
  state,
}: {
  league: ChoiceLeague;
  rosterParam: number | null;
  searchedUsername: string | null;
  viewerSleeperUserId: string | null;
  standard: boolean;
  state: React.ReactNode;
}) {
  const candidates = [...(await loadViewerCandidates(await createClient(), league.id))].sort(
    (a, b) => a.sleeperRosterId - b.sleeperRosterId,
  );
  const rosterId = matchViewerRoster(candidates, searchedUsername, rosterParam, viewerSleeperUserId);
  if (rosterId === null) return state;
  const member = await loadMemberChoices(createAdminClient(), league, rosterId);
  return (
    <>
      <ChoicesSection
        member={member}
        league={league}
        rosterId={rosterId}
        place="trade-ideas"
        headingLevel={3}
        modelRead={null}
      />
      {null}
      <div className={member.kind === "none" ? "" : "mt-6"}>
        <KeptTradeFinder key={rosterId} finder={null} refused={state} standardPlan={standard} />
      </div>
      <ChoicesResult outcome="refused" />
    </>
  );
}

/**
 * The part that actually costs something.
 *
 * Split out so it can stream. It opens the league (rosters, values,
 * projections), runs the engine once for the reader's own team, and grades the
 * one suggestion it is about to show. Everything above it on the page, the
 * header, the tabs, the league identity card, renders without waiting for any
 * of it.
 *
 * The first suggestion is produced HERE rather than by a button press, so the
 * tab opens on a deal instead of on an empty form.
 */
async function TradeFinderSection({
  league,
  sleeperLeagueId,
  leagueRowId,
  resynced,
  sourceSlug,
  linkSource,
  season,
  searchedUsername,
  viewerSleeperUserId,
  linkUsername,
  rosterParam,
  isSignedIn,
  seasonComplete,
  standard,
}: {
  /** ?plan=standard: the member asked for suggestions without their choices. */
  standard: boolean;
  /** The stored league row, for the choices when the suggestions are refused. */
  league: ChoiceLeague;
  sleeperLeagueId: string;
  leagueRowId: string;
  resynced: boolean;
  /** Null when the registry has no active value source at all. */
  sourceSlug: string | null;
  /** The reader's own `source` address parameter, for links only. */
  linkSource: string | null;
  season: number | null;
  searchedUsername: string | null;
  /** The viewer's Sleeper user id, which decides whose team is theirs before
   *  the handle does: a saved handle is a Sleeper USERNAME while league_users
   *  carries a DISPLAY NAME, and Sleeper lets the two differ. */
  viewerSleeperUserId: string | null;
  /** The handle a link built in this section may carry, or null. */
  linkUsername: string | null;
  rosterParam: number | null;
  isSignedIn: boolean;
  seasonComplete: boolean;
}) {
  // THE SUGGESTION ENGINE RUNS ON A PLAIN GET, so it needs a meter of its own.
  //
  // `mode` defaults to suggested, so loading this page runs `findTrades` (a
  // combinatorial search over every counterparty) and grades the shortlist
  // through the Signal Check pipeline. The server action that produces the SAME
  // suggestions from the SAME engine has claimed a slot since it was written,
  // which meant an attacker who never pressed Search got the engine for free,
  // and `force-dynamic` guarantees no CDN absorbs it. Matched to the action's
  // own ceiling, because it is the same work.
  const instead = (state: React.ReactNode) =>
    choicesWithState({ league, rosterParam, searchedUsername, viewerSleeperUserId, standard, state });
  const suggestAllowed = await claimTradeSuggestionSlot();
  if (!suggestAllowed) {
    return instead(
      <EvaluationState
        kind="rate-limited"
        message="You have loaded a lot of suggestions in the last minute. Give it a moment and reload."
      />,
    );
  }

  const supabase = await createClient();
  const adminClient = createAdminClient();

  // Through the request-scoped cache, not a second direct read. The two modes
  // are mutually exclusive today so this costs nothing yet, and it is a loaded
  // gun otherwise: the moment anything else on suggested mode needs the league,
  // the page does two full loadTradeFinderLeague reads. loadBuilderLeague also
  // awaits the derived pulse, which the engine needs for transaction history and
  // the Power Pulse cache.
  const finderLeague = await loadBuilderLeague(
    sleeperLeagueId,
    leagueRowId,
    resynced,
    sourceSlug,
    searchedUsername,
    viewerSleeperUserId,
    rosterParam,
    seasonComplete,
  );

  if (finderLeague === "failed") return instead(<LeagueReadFailed />);
  if (!finderLeague) {
    return (
      <Panel eyebrow="Not ready" title="Nothing to search yet">
        <p className="text-sm leading-relaxed text-ink-muted">
          No value source covers this league&apos;s format, so there is nothing
          to price trades against. See the Overview tab.
        </p>
      </Panel>
    );
  }

  const myRosterId = finderLeague.myRosterId;
  if (myRosterId === null) {
    return (
      <TeamChooser
        teams={finderLeague.teams.map((t) => ({
          rosterId: t.rosterId,
          teamName: t.teamName,
          ownerHandle: t.ownerHandle,
        }))}
        sleeperLeagueId={sleeperLeagueId}
        linkUsername={linkUsername}
      />
    );
  }

  // No search for a league whose season a trade can no longer help.
  const gate = finderLeague.seasonGate ?? { state: "open" };
  if (gate.state === "chopped-out") {
    return (
      <ChoppedTeam
        week={gate.outWeek}
        teams={finderLeague.teams}
        leagueRowId={leagueRowId}
        viewedRosterId={myRosterId}
        rosterParam={rosterParam}
        searchedUsername={searchedUsername}
        viewerSleeperUserId={viewerSleeperUserId}
      />
    );
  }
  const closed = tradeGateCopy(gate);
  if (closed) {
    return (
      <Panel eyebrow="Trade Ideas" title={closed.title}>
        <p className="text-sm leading-relaxed text-ink-muted">{closed.body}</p>
      </Panel>
    );
  }

  // The member's saved choices, for a team proven to be theirs. "none" for any
  // other team, whatever ?username= or ?roster= says.
  const choiceLeague = choiceLeagueOf(finderLeague);
  const member = await loadMemberChoices(adminClient, choiceLeague, myRosterId);
  const choices = member.kind === "ready" && !standard ? member.choices : null;

  // A member's passes came with their choices. Any other signed-in reader's are
  // read through their own session client, so the owner policies scope them. A
  // signed-out reader has none, and their passes live in the component for the
  // visit.
  const declined =
    member.kind === "ready"
      ? member.passedKeys
      : isSignedIn
        ? await loadDeclinedKeys(supabase, sleeperLeagueId)
        : [];

  // The consolidation model, read from the same admin settings Signal Check and
  // the search action use. Without it this first paint would be assembled by
  // plain addition while every later search used the quality gate, so the tab
  // would open on a deal its own Search button could not reproduce.
  const signalCheckSettings = await loadSignalCheckSettings(adminClient).catch(
    () => null,
  );
  const qualityConfig =
    signalCheckSettings && signalCheckSettings.qualityEnabled
      ? signalCheckSettings.quality
      : DEFAULT_TRADE_QUALITY_CONFIG;

  /**
   * Which mode this tab opens on, and the one line saying why.
   *
   * Redraft and chopped leagues are always Compete (win now). A dynasty team
   * opens on the mode its own Power Pulse standing implies: Rebuild for a
   * Rebuilder, Compete otherwise. See inferStrategy in lib/trade-finder/types.ts.
   */
  const myStatusKey =
    finderLeague.teams.find((t) => t.rosterId === myRosterId)?.statusKey ?? null;
  const inferred = inferStrategy(finderLeague.leagueKind, myStatusKey, finderLeague.seasonDone);
  // A saved direction opens the same control. With no games left the league has
  // nothing to compete for, so the season's own answer stands.
  const gamesDone = finderLeague.seasonDone === true || seasonComplete;
  const chosenStrategy = choices && !gamesDone ? strategyFor(choices, finderLeague.isDynasty) : null;
  const defaultStrategy: TradeStrategy = chosenStrategy ?? inferred.strategy;
  const strategyReason = chosenStrategy
    ? `${chosenStrategy === "contender" ? "Compete" : "Rebuild"}, because that is the direction you saved.`
    : inferred.reason;

  // SIGNED-IN READERS ONLY.
  //
  // A tendency is a set of conclusions about a NAMED REAL PERSON drawn from
  // several seasons of their history, which is exactly why
  // /tools/manager-pulse is behind a sign-in gate and why
  // manager_pulse_tendencies is closed to `authenticated` at the database
  // level. This page is public. Without this check the second consumer of the
  // data would hand a stranger, with no account at all, sentences about eleven
  // named managers' trading habits that the first consumer requires an account
  // to see. The gate belongs on the read, not on the rendering, so nothing
  // downstream has to remember it.
  //
  // The settings read and the roster-owner read are independent (neither's
  // input depends on the other's output), so they run together rather than
  // one after the other. `managerPulseSettings` is loaded exactly once here
  // and threaded into `tendenciesFromRosterOwners` below, which is what stops
  // `getManagerTendencies` from loading manager_pulse_settings a second time
  // on its own (finding 6).
  const [managerPulseSettings, rosterOwners] = await Promise.all([
    loadManagerPulseSettings(adminClient),
    isSignedIn
      ? loadRosterOwners(adminClient, leagueRowId)
      : Promise.resolve([] as Array<{ rosterId: number; ownerUserId: string }>),
  ]);

  const managerTendencies = isSignedIn
    ? await tendenciesFromRosterOwners(adminClient, rosterOwners, managerPulseSettings)
    : new Map<number, ManagerTendency>();

  // The three tendency thresholds an admin owns, read above and passed into
  // the pure engine. The engine cannot read the settings row itself, and a
  // copy of an admin number is a number that eventually disagrees with its
  // original: raising the sample floor at /admin/manager-pulse has to make
  // Trade Ideas go quieter, not leave it talking on a stale constant.
  const tendencyThresholds = {
    minSample: managerPulseSettings.samples.minTradesForMargin,
    bandStepMax: managerPulseSettings.tendency.bandStepMax,
    frequentTradesPerSeason: managerPulseSettings.wording.tradesOftenPerSeason,
  };

  const limits = choices && hasDealLimits(choices) ? dealLimits(choices) : null;
  const wantPositions = TRADE_POSITIONS.filter((p) => (choices?.wantPositions as string[] | undefined)?.includes(p));

  const initialResult = findTrades({
    myRosterId,
    teams: finderLeague.teams,
    startingSlots: finderLeague.startingSlots,
    isDynasty: finderLeague.isDynasty,
    leagueKind: finderLeague.leagueKind,
    allowPicks: finderLeague.allowPicks,
    // The same strategy the toggle will open on, so the deal this tab paints on
    // arrival is one its own Search button reproduces. A first paint ranked by a
    // different question from the control beside it is a tab that changes its
    // mind the first time anybody presses anything.
    strategy: defaultStrategy,
    targetPlayerIds: [],
    offerPlayerIds: [],
    excludeKeys: declined,
    quality: { config: qualityConfig, poolMax: finderLeague.poolMax },
    // Manager Pulse tendencies. Read-only and cache-only (see
    // lib/manager-pulse/service.ts getManagerTendencies): a league nobody has
    // looked up in Manager Pulse hands back an empty map, and the engine reads
    // that exactly as it reads "no tendency data at all" today.
    managerTendencies,
    tendencyThresholds,
    ...(limits ? { limits } : {}),
    ...(wantPositions.length > 0 ? { wantPositions } : {}),
  });
  const initialSuggestions = initialResult.suggestions.slice(0, INITIAL_WINDOW);
  const initialGrades = await gradeSuggestions(
    adminClient,
    finderLeague.sleeperLeague,
    initialSuggestions,
  );
  const initialSavedKeys = isSignedIn ? await loadSavedKeys(supabase) : [];

  // Picker options. Both lists carry position and team so two players with the
  // same surname are told apart in a select a screen reader is reading aloud.
  //
  // The same walk records which position groups this league actually holds a
  // priced player at, which is what the position chips are drawn from. Derived
  // rather than assumed: a league with no kicker slot must not be offered a
  // kicker chip whose only possible answer is "no trade found", and a league
  // that starts two of them must be.
  const myPlayers: PlayerOption[] = [];
  const theirPlayers: PlayerOption[] = [];
  const positionsHeld = new Set<TradePosition>();
  for (const team of finderLeague.teams) {
    for (const p of team.players) {
      if (!p.hasValue) continue;
      // A player the saved choices rule out cannot be asked for by name.
      if (team.rosterId === myRosterId ? limits?.neverGiveIds?.has(p.playerId) : limits?.neverGetPlayerIds?.has(p.playerId)) {
        continue;
      }
      if (limits?.skipRosterIds?.has(team.rosterId)) continue;
      const position = readTradePosition(p.position);
      if (position) positionsHeld.add(position);
      const option: PlayerOption = {
        playerId: p.playerId,
        label: `${p.name} (${p.position}${p.team ? `, ${p.team}` : ""})`,
        group: team.teamName,
      };
      if (team.rosterId === myRosterId) myPlayers.push(option);
      else theirPlayers.push(option);
    }
  }
  const byLabel = (a: PlayerOption, b: PlayerOption) =>
    a.label.localeCompare(b.label);
  myPlayers.sort(byLabel);
  theirPlayers.sort(byLabel);
  const availablePositions = TRADE_POSITIONS.filter((p) =>
    positionsHeld.has(p),
  );

  // Read only: the six rows league_positional_war_cache already holds for this
  // league season, or an empty map on a league with no cached curve yet. Never
  // a compute trigger, and cache()'d so BuildSection's read of the same league
  // season is one query rather than two.
  const positionalWarByPlayer = await loadPositionalWarContext(
    leagueRowId,
    season,
  );

  // What the member is told before they read a filtered suggestion.
  let notice: ChoicesNoticeState | null = null;
  let choicesNote: string | null = null;
  // Passes are hidden here in both views, so with nothing else set they match.
  const passesOnly = member.kind === "ready" && isEmptyChoices(member.choices);
  // True once the choices in effect leave the standard view nothing to differ on.
  let sameEitherWay = passesOnly;
  if (member.kind === "failed") notice = { kind: "unavailable", reason: "unreadable" };
  if (member.kind === "ready") {
    const { notice: said, inEffect } = finderChoicesNotice({
      choices: member.choices,
      passes: member.passedKeys.length,
      isDynasty: finderLeague.isDynasty,
      gamesDone,
      standard,
    });
    notice = said;
    sameEitherWay = isEmptyChoices(inEffect);
    if (chosenStrategy || wantPositions.length > 0) {
      choicesNote = `Your saved ${[chosenStrategy ? "direction" : null, wantPositions.length > 0 ? "positions" : null]
        .filter(Boolean)
        .join(" and ")} ${chosenStrategy && wantPositions.length === 0 ? "is" : "are"} filled in below. A change here is for this search only.`;
    }
  }
  const finderHref = (standardView: boolean) => {
    const qs = new URLSearchParams();
    if (rosterParam !== null) qs.set("roster", String(rosterParam));
    if (linkSource) qs.set("source", linkSource);
    if (standardView) qs.set("plan", "standard");
    return withUsername(leagueHrefWithParams(sleeperLeagueId, "/trade-ideas", qs), linkUsername);
  };

  return (
    <>
    <ChoicesSection
      member={member}
      league={choiceLeague}
      rosterId={myRosterId}
      place="trade-ideas"
      headingLevel={3}
      modelRead={
        myStatusKey ? teamStatusWords(myStatusKey, finderLeague.isDynasty ? "dynasty" : "redraft").label : null
      }
    />
    {notice && (
      <ChoicesNotice
        state={notice}
        noun="trade ideas"
        standardHref={sameEitherWay ? null : finderHref(true)}
        customHref={finderHref(false)}
      />
    )}
    <div className={member.kind === "none" ? "" : "mt-6"}>
    <KeptTradeFinder
      // Another team is a new start. A new set of choices is not: the reader may
      // be in here when the refresh lands, so it is taken in place.
      key={myRosterId}
      standardPlan={standard}
      finder={{
        choicesVersion: member.kind === "ready" ? `${standard}|${choicesKey(member.choices)}` : member.kind,
        defaultWantPositions: wantPositions,
        choicesNote,
        mode: "league",
        isSignedIn,
        sleeperLeagueId,
        searchedUsername,
        linkUsername,
        source: sourceSlug,
        linkSource,
        // What makes "Open in builder" possible on a card: the builder needs to
        // know whose side of the deal is whose, and only the page knows that.
        myRosterId,
        myTeamName: finderLeague.teams.find((t) => t.rosterId === myRosterId)?.teamName ?? null,
        myPlayers,
        theirPlayers,
        isDynasty: finderLeague.isDynasty,
        seasonComplete,
        defaultStrategy,
        strategyReason,
        availablePositions,
        positionalWarByPlayer,
        initial: {
          suggestions: initialSuggestions,
          grades: initialGrades,
          savedKeys: initialSavedKeys,
          meta: {
            leagueName: finderLeague.leagueName,
            formatDisplay: finderLeague.formatDisplay,
            sourceDisplay: finderLeague.sourceDisplay,
            pickSourceDisplay: finderLeague.pickSourceDisplay,
            consideredTeams: initialResult.consideredTeams,
            lineupUnavailable: initialResult.lineupUnavailable,
            beyondWindow: Math.max(0, initialResult.suggestions.length - initialSuggestions.length),
            // The first paint names no player, so it can never hit one of the
            // reasons a named package fails. It CAN hit the contender floor,
            // though: a redraft league where nothing on the board improves this
            // lineup opens with an empty panel, and the reason is the only thing
            // on it worth reading. Taken from the result rather than hardcoded,
            // so the tab's first answer explains itself exactly as its own Search
            // button would.
            notice: noticeText(initialResult.notice),
            limited: limits !== null,
          },
        },
      }}
    />
    </div>
    {member.kind !== "none" && (
      <ChoicesResult
        outcome={member.kind === "failed" ? "unavailable" : standard && !passesOnly ? "standard" : "applied"}
      />
    )}
    </>
  );
}

/**
 * Build mode: the evaluation of whatever is in the URL, then the builder.
 *
 * THE EVALUATION IS RENDERED HERE, ON THE SERVER, FROM THE ADDRESS
 *   `?mode=build&with=4&in=...&out=...` is a complete description of a trade, so
 *   the page can answer it without JavaScript, without a session, and without an
 *   action id. That is what makes a built trade shareable and what makes the
 *   back button work. It is also an entry point a loop of GET requests can hit,
 *   which is why the gates below are the same three the server action runs, in
 *   the same order.
 *
 *   1. decodeProposal   shape only, no database, free.
 *   2. validateProposal ownership against `rosters.player_ids`. One league read,
 *                       no projection and no simulation.
 *   3. claimTradeEvaluationSlot, then the expensive half.
 *
 *   Validation before the claim, deliberately. A stale link a reader clicked
 *   must not cost them a slot, and a flood of garbage must gain an attacker
 *   nothing. Reversing the two would charge the honest reader for the dishonest
 *   caller's traffic.
 */
/**
 * True when this league's trade builder may offer defenders (plan R-5,
 * IDP-311): the IDP switch is on and the league starts a defensive slot. They
 * join with "No market value" on the value side and are counted on the wins
 * side. Suggested packages never include them; that engine is value-driven
 * and has nothing to price a defender with.
 */
async function builderAcceptsDefenders(leagueRowId: string): Promise<boolean> {
  const admin = createAdminClient();
  // Settings first and alone: they are memoised, so with the switch off this
  // makes no read of its own.
  const settings = await loadPowerPulseSettings(admin);
  if (!idpEnabledFrom(settings)) return false;
  const leagueRes = await admin
    .from("leagues")
    .select("roster_positions")
    .eq("id", leagueRowId)
    .maybeSingle();
  const raw = leagueRes.data?.roster_positions;
  const rosterPositions = Array.isArray(raw)
    ? raw.filter((t): t is string => typeof t === "string")
    : [];
  return idpReadsFor(idpEnabledFrom(settings), rosterPositions, "pts_ppr").loadsDefenders;
}

async function BuildSection({
  sleeperLeagueId,
  leagueRowId,
  resynced,
  sourceSlug,
  linkSource,
  season,
  searchedUsername,
  viewerSleeperUserId,
  linkUsername,
  rosterParam,
  proposalParams,
  emphasis,
  strategyParam,
  seasonComplete,
}: {
  seasonComplete: boolean;
  sleeperLeagueId: string;
  leagueRowId: string;
  resynced: boolean;
  sourceSlug: string | null;
  /** The reader's own `source` address parameter, for links only. */
  linkSource: string | null;
  season: number | null;
  searchedUsername: string | null;
  /** The viewer's Sleeper user id, which decides whose team is theirs before
   *  the handle does: a saved handle is a Sleeper USERNAME while league_users
   *  carries a DISPLAY NAME, and Sleeper lets the two differ. */
  viewerSleeperUserId: string | null;
  /** The handle a link built in this section may carry, or null. */
  linkUsername: string | null;
  rosterParam: number | null;
  proposalParams: ProposalParams;
  /** Names the value half for this league. See lib/league-emphasis.ts. */
  emphasis: LeagueEmphasis;
  /** The reader's Compete or Rebuild choice from the URL, or null. */
  strategyParam: TradeStrategy | null;
}) {
  // The cheap outer meter, before any read. Loose enough that no real reader
  // meets it; see lib/trade-impact/rate-limit.ts for why it exists at all.
  const entryAllowed = await claimTradeEntrySlot();
  if (!entryAllowed) {
    return (
      <EvaluationState
        kind="rate-limited"
        message="That is a lot of requests in one minute. Give it a moment and reload."
      />
    );
  }

  const [finderLeague, acceptsDefenders] = await Promise.all([
    loadBuilderLeague(
      sleeperLeagueId,
      leagueRowId,
      resynced,
      sourceSlug,
      searchedUsername,
      viewerSleeperUserId,
      rosterParam,
      seasonComplete,
    ),
    builderAcceptsDefenders(leagueRowId),
  ]);

  if (finderLeague === "failed") return <LeagueReadFailed />;
  if (!finderLeague) {
    return (
      <Panel eyebrow="Not ready" title="Nothing to price a trade against">
        <p className="text-sm leading-relaxed text-ink-muted">
          No value source covers this league&apos;s format, so a proposed trade
          has nothing to be measured in. See the Overview tab.
        </p>
      </Panel>
    );
  }

  const myRosterId = finderLeague.myRosterId;
  if (myRosterId === null) {
    return (
      <TeamChooser
        teams={finderLeague.teams.map((t) => ({
          rosterId: t.rosterId,
          teamName: t.teamName,
          ownerHandle: t.ownerHandle,
        }))}
        sleeperLeagueId={sleeperLeagueId}
        linkUsername={linkUsername}
        mode="build"
      />
    );
  }

  // A one-year league past its last week has nothing left to trade for. A
  // league that carries over never gets this gate.
  if (finderLeague.seasonGate?.state === "season-over") {
    const closed = tradeGateCopy(finderLeague.seasonGate);
    return (
      <Panel eyebrow="Trade Ideas" title={closed?.title ?? "This season is over"}>
        <p className="text-sm leading-relaxed text-ink-muted">{closed?.body}</p>
      </Panel>
    );
  }

  // A chopped-out team has no players to trade. Every other closed gate keeps
  // the builder.
  if (finderLeague.seasonGate?.state === "chopped-out") {
    return (
      <ChoppedTeam
        week={finderLeague.seasonGate.outWeek}
        teams={finderLeague.teams}
        leagueRowId={leagueRowId}
        viewedRosterId={myRosterId}
        rosterParam={rosterParam}
        searchedUsername={searchedUsername}
        viewerSleeperUserId={viewerSleeperUserId}
      />
    );
  }

  // Gate 1. Shape only, and `myRosterId` comes from the identity we just
  // resolved rather than from the link, so a shared address cannot quietly
  // evaluate somebody else's team.
  const decoded = decodeProposal(proposalParams, myRosterId);

  const teams: BuilderTeam[] = finderLeague.teams.map((team) => ({
    rosterId: team.rosterId,
    teamName: team.teamName,
    ownerHandle: team.ownerHandle,
    // Only assets we hold a price for, plus defenders once the IDP switch is on
    // in a league that starts them. Any other player with no value row cannot
    // be put in a package by the engine either, and offering one here would
    // produce a total that quietly understates the side he is on. A defender
    // is different: no value source prices one, so he carries "No market
    // value" in words and is counted on the wins side (plan R-5, IDP-311).
    players: team.players
      .filter((p) => p.hasValue || (acceptsDefenders && isDefender(p.position)))
      .map((p) => ({
        playerId: p.playerId,
        name: p.name,
        position: p.position,
        team: p.team,
        value: p.hasValue ? p.value : 0,
        ...(p.hasValue ? {} : { noValue: true }),
        projPoints: p.projPoints,
      })),
    // Priced picks, plus round 5 and later: no source publishes a value that
    // deep, so they join with "No market value" in words rather than being
    // missing from the builder (a deep league trades them).
    picks: team.picks
      .filter((p) => p.hasValue || p.round >= 5)
      .map((p) => ({
        season: p.season,
        round: p.round,
        pickPosition: p.pickPosition,
        // Identity, not decoration. Two 2027 1sts on one roster are two assets
        // with two values, and without the original owner the builder can only
        // offer one of them.
        originalRosterId: p.originalRosterId,
        isOwnPick: p.isOwnPick,
        originalOwnerHandle: p.originalOwnerHandle,
        originalTeamName: p.originalTeamName,
        positionEstimated: p.positionEstimated,
        label: p.label,
        value: p.hasValue ? p.value : 0,
        ...(p.hasValue ? {} : { noValue: true }),
      })),
  }));

  const myTeam = teams.find((t) => t.rosterId === myRosterId);
  const theirTeam =
    decoded.proposal === null
      ? null
      : (teams.find((t) => t.rosterId === decoded.proposal?.theirRosterId) ??
        null);

  /** The builder with nothing in it. Where an unusable link sends the reader. */
  const emptyBuilderHref = (() => {
    const qs = new URLSearchParams({
      mode: "build",
      roster: String(myRosterId),
    });
    if (linkUsername) qs.set("username", linkUsername);
    if (linkSource) qs.set("source", linkSource);
    return leagueHrefWithParams(sleeperLeagueId, "/trade-ideas", qs);
  })();

  /**
   * Compete or Rebuild, in a dynasty league only. The URL carries the reader's
   * choice (`strategy=`) so a judged trade stays shareable; without it the
   * mode is inferred from the reader's own team, as on the suggestion tab.
   */
  const myStatusKey =
    finderLeague.teams.find((t) => t.rosterId === myRosterId)?.statusKey ?? null;
  const inferredMode = inferStrategy(
    finderLeague.leagueKind,
    myStatusKey,
    finderLeague.seasonDone,
  );
  const isDynastyKind = finderLeague.leagueKind === "dynasty";
  const activeStrategy: TradeStrategy =
    (isDynastyKind && !seasonComplete ? strategyParam : null) ?? inferredMode.strategy;
  const strategyQuery = (strategy: TradeStrategy | null) =>
    isDynastyKind && strategy && strategy !== inferredMode.strategy
      ? `&strategy=${strategy}`
      : "";

  /** This exact trade again. What a rate-limited reader presses in a moment. */
  const retryHref =
    decoded.proposal === null
      ? emptyBuilderHref
      : `${leaguePath(sleeperLeagueId, "/trade-ideas")}?${encodeProposalQuery(
          decoded.proposal,
          {
            searchedUsername: linkUsername,
            source: linkSource,
          },
        )}${strategyQuery(activeStrategy)}#trade-evaluation`;

  /** The same trade judged in the other mode. */
  const modeHref = (strategy: TradeStrategy) =>
    decoded.proposal === null
      ? emptyBuilderHref
      : `${leaguePath(sleeperLeagueId, "/trade-ideas")}?${encodeProposalQuery(
          decoded.proposal,
          {
            searchedUsername: linkUsername,
            source: linkSource,
          },
        )}${strategyQuery(strategy)}#trade-evaluation`;

  // Read here, after the rate limit gate, so the switch moves nothing ahead of it.
  const Builder = leagueBuilderFor((await loadSiteLayout()).cockpit.oneBuilder);

  return (
    <div className="space-y-6">
      {/* THE BUILDER SITS ABOVE THE ANSWER.
          It is the thing a reader came here to use, and the deal they just
          assembled is the context for everything under it. Below the evaluation
          it also meant that pressing Evaluate moved the page UP, away from the
          form, with the result somewhere off the bottom. Above it, the anchor
          jump on Evaluate lands on the evaluation as a forward move, which is
          what "show me the answer" should feel like.

          Keyed on the trade in the address. Pressing Evaluate is a navigation
          to the same route, which re-renders this server component but does NOT
          remount the client one, so without a key the builder would keep the
          state it had before the URL moved. The key makes the address the
          authority; the state it rebuilds is identical, because the address was
          written from it. */}
      <Builder
        key={`${decoded.proposal?.theirRosterId ?? "none"}|${proposalParams.in ?? ""}|${proposalParams.out ?? ""}`}
        sleeperLeagueId={sleeperLeagueId}
        linkUsername={linkUsername}
        linkSource={linkSource}
        myRosterId={myRosterId}
        teams={teams}
        isDynasty={finderLeague.isDynasty}
        allowPicks={finderLeague.allowPicks}
        initialProposal={decoded.proposal}
      />

      {/* Null unless a pick listed above was priced by another source. */}
      <PickSourceNotice
        pickSourceDisplay={finderLeague.pickSourceDisplay}
        sourceDisplay={finderLeague.sourceDisplay}
        partial={finderLeague.pickSourcePartial}
      />

      {/* Always rendered, and the shell of it renders OUTSIDE the Suspense
          boundary on purpose. `#trade-evaluation` has to be a real element at
          first paint: put inside the boundary it would not exist when the
          browser went looking for it, and the jump from the Evaluate button
          would land nowhere. Present with nothing in it, it also tells a reader
          arriving on an empty builder where the answer is going to appear.
          tabIndex -1 makes it a focus target without adding it to the tab
          order. */}
      <section
        id="trade-evaluation"
        tabIndex={-1}
        aria-labelledby="trade-evaluation-title"
        className="scroll-mt-24 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <h2 id="trade-evaluation-title" className="sr-only">
          Trade evaluation
        </h2>
        {decoded.droppedTokens > 0 && (
          <p className="mb-3 text-sm leading-relaxed text-ink-muted">
            This link was partial.{" "}
            {decoded.droppedTokens === 1
              ? "One piece of it"
              : `${decoded.droppedTokens} pieces of it`}{" "}
            could not be read, so the trade below is smaller than the one that
            was shared with you.
          </p>
        )}
        {decoded.proposal !== null && isDynastyKind && !seasonComplete && (
          // Links, not a form: each mode is an address, so the choice survives
          // a reload and a shared link opens judged the same way.
          <nav aria-label="Judge this trade as" className="mb-3 flex flex-wrap items-center gap-2">
            {TRADE_STRATEGIES.map((option) => {
              const active = option.key === activeStrategy;
              return (
                // A plain anchor: a client navigation to this same path was
                // fetched and not shown.
                <a
                  key={option.key}
                  href={modeHref(option.key)}
                  aria-current={active ? "true" : undefined}
                  className={`inline-flex min-h-11 items-center border px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus ${
                    active
                      ? "border-line bg-wash text-ink"
                      : "border-line text-ink-muted hover:border-ink hover:text-ink"
                  }`}
                >
                  {option.label}
                </a>
              );
            })}
          </nav>
        )}
        {decoded.proposal === null ? (
          <EvaluationState kind="empty" />
        ) : (
          <Suspense
            fallback={
              seasonComplete ? (
                <EvaluationState kind="loading" {...OFFSEASON_LOADING} />
              ) : (
                <EvaluationState kind="loading" />
              )
            }
          >
            <ProposalEvaluation
              sleeperLeagueId={sleeperLeagueId}
              leagueRowId={leagueRowId}
              resynced={resynced}
              rosterParam={rosterParam}
              sourceSlug={sourceSlug}
              season={season}
              searchedUsername={searchedUsername}
              viewerSleeperUserId={viewerSleeperUserId}
              proposal={decoded.proposal}
              myTeamLabel={myTeam?.teamName ?? "Your team"}
              theirTeamLabel={theirTeam?.teamName ?? "The other team"}
              retryHref={retryHref}
              builderHref={emptyBuilderHref}
              emphasis={emphasis}
              strategy={isDynastyKind && !seasonComplete ? strategyParam : null}
              seasonComplete={seasonComplete}
            />
          </Suspense>
        )}
      </section>
    </div>
  );
}

/**
 * The chopped state for the team being viewed, which `?roster=` can make
 * somebody else's. Only then is the reader's own team looked up again.
 */
async function ChoppedTeam({
  week,
  teams,
  leagueRowId,
  viewedRosterId,
  rosterParam,
  searchedUsername,
  viewerSleeperUserId,
}: {
  week: number;
  teams: { rosterId: number; teamName: string }[];
  leagueRowId: string;
  viewedRosterId: number;
  rosterParam: number | null;
  searchedUsername: string | null;
  viewerSleeperUserId: string | null;
}) {
  let identityRosterId: number | null = null;
  if (rosterParam === viewedRosterId) {
    const candidates = [
      ...(await loadViewerCandidates(await createClient(), leagueRowId)),
    ].sort((a, b) => a.sleeperRosterId - b.sleeperRosterId);
    identityRosterId = matchViewerRoster(
      candidates,
      searchedUsername,
      null,
      viewerSleeperUserId,
    );
  }
  return (
    <ChoppedState
      week={week}
      teamName={teams.find((t) => t.rosterId === viewedRosterId)?.teamName ?? "This team"}
      own={isOwnTeam({ viewedRosterId, rosterParam, identityRosterId })}
    />
  );
}

/**
 * Gates two and three, then the answer.
 *
 * Every failure is a state rendered in this slot, never a thrown response. A 429
 * for the whole document would take the masthead, the tabs, and the navigation
 * down with the one panel that could not be computed, and it would do it to a
 * reader who was using the feature exactly as intended.
 */
async function ProposalEvaluation({
  sleeperLeagueId,
  leagueRowId,
  resynced,
  rosterParam,
  sourceSlug,
  season,
  searchedUsername,
  viewerSleeperUserId,
  proposal,
  myTeamLabel,
  theirTeamLabel,
  retryHref,
  builderHref,
  emphasis,
  strategy,
  seasonComplete,
}: {
  seasonComplete: boolean;
  /** The reader's Compete or Rebuild choice, or null to infer it. */
  strategy: TradeStrategy | null;
  sleeperLeagueId: string;
  leagueRowId: string;
  resynced: boolean;
  rosterParam: number | null;
  sourceSlug: string | null;
  season: number | null;
  searchedUsername: string | null;
  /** The viewer's Sleeper user id, tried before the handle when ownership is
   *  re-derived. */
  viewerSleeperUserId: string | null;
  proposal: TradeProposal;
  myTeamLabel: string;
  theirTeamLabel: string;
  retryHref: string;
  builderHref: string;
  /** Names the value half for this league. See lib/league-emphasis.ts. */
  emphasis: LeagueEmphasis;
}) {
  const supabase = await createClient();
  const adminClient = createAdminClient();

  // The league the builder, the rail, and the identity resolution already read.
  // loadBuilderLeague is React-cached on primitives, so this is the same object
  // they got rather than a second identical query. Without handing it over,
  // validateProposal would re-read the whole finder league on every evaluated
  // request: same query, same answer, twice the work on the hot path.
  const finder = await loadBuilderLeague(
    sleeperLeagueId,
    leagueRowId,
    resynced,
    sourceSlug,
    searchedUsername,
    viewerSleeperUserId,
    rosterParam,
    seasonComplete,
  );
  if (finder === "failed") return <LeagueReadFailed />;

  // Gate 2. Ownership re-derived from the database. One league read, and on this
  // path it is a read the page has already made, handed over as `finder`.
  //
  // EVERYTHING FROM HERE CAN THROW, and on a server-rendered path an unhandled
  // throw escapes the Suspense boundary and replaces the whole document with the
  // error page: masthead, tabs and navigation included. That is the outcome this
  // component exists to avoid, so the whole sequence sits in a try.
  let result: Awaited<ReturnType<typeof evaluateValidatedTrade>>;
  try {
    const validated = await validateProposal(supabase, adminClient, {
      sleeperLeagueId,
      sourceSlug,
      identity: {
        sleeperUserId: viewerSleeperUserId,
        username: searchedUsername,
        rosterId: proposal.myRosterId,
      },
      proposal,
      finder,
    });
    if (!validated.ok) {
      return (
        <EvaluationState
          kind="invalid-link"
          message={validated.error}
          retryHref={builderHref}
        />
      );
    }

    // Gate 3. The evaluation claim, now that we know the request is real. The
    // same bucket the server action claims from, so alternating between the two
    // cannot buy a second budget. The expensive read happens INSIDE
    // evaluateValidatedTrade, behind this line.
    const allowed = await claimTradeEvaluationSlot();
    if (!allowed) {
      return <EvaluationState kind="rate-limited" retryHref={retryHref} />;
    }

    result = await evaluateValidatedTrade(
      supabase,
      adminClient,
      validated.validated,
      { strategy },
    );
  } catch (err) {
    console.error("[trade-ideas] server-rendered evaluation failed", err);
    return <EvaluationState kind="error" retryHref={retryHref} />;
  }

  if (!result.ok) {
    return (
      <EvaluationState
        kind="error"
        message={result.error}
        retryHref={retryHref}
      />
    );
  }

  // Read only: the six rows league_positional_war_cache already holds for this
  // league season, or an empty map on a league with no cached curve yet. Same
  // cache()'d read TradeFinderSection makes, so a reader who has visited both
  // modes on this request pays for one query.
  const positionalWarByPlayer = await loadPositionalWarContext(
    leagueRowId,
    season,
  );

  const verdict = (
    <TradeVerdict
      emphasis={emphasis}
      impact={result.impact}
      myTeamLabel={myTeamLabel}
      theirTeamLabel={theirTeamLabel}
      sleeperLeagueId={sleeperLeagueId}
      positionalWarByPlayer={positionalWarByPlayer}
      seasonOver={seasonComplete}
    />
  );

  const report = result.impact.gradeReport;
  if (!report || !(await loadSiteLayout()).cockpit.oneBuilder) return verdict;
  return (
    <>
      {verdict}
      <LeagueSignalReport report={report} theirTeamLabel={theirTeamLabel} />
    </>
  );
}

/**
 * Where your team stands, in the rail beside the evaluation.
 *
 * Reads the same league the builder does, through the request-scoped cache, so
 * the rail costs one extra query set (the Power Pulse view) rather than a second
 * read of every roster. Anything that view does not carry is passed as null and
 * the panel says "Not available" in words, because a zero in a rail full of real
 * figures reads as a measurement.
 */
async function YourTeamRail({
  sleeperLeagueId,
  leagueRowId,
  resynced,
  sourceSlug,
  formatConfigId,
  season,
  searchedUsername,
  viewerSleeperUserId,
  rosterParam,
  seasonComplete,
}: {
  sleeperLeagueId: string;
  leagueRowId: string;
  resynced: boolean;
  sourceSlug: string | null;
  seasonComplete: boolean;
  formatConfigId: string | null;
  season: number | null;
  searchedUsername: string | null;
  /** The viewer's Sleeper user id, tried before the handle. */
  viewerSleeperUserId: string | null;
  rosterParam: number | null;
}) {
  const finderLeague = await loadBuilderLeague(
    sleeperLeagueId,
    leagueRowId,
    resynced,
    sourceSlug,
    searchedUsername,
    viewerSleeperUserId,
    rosterParam,
    seasonComplete,
  );
  // The builder section beside this already says the read failed.
  if (finderLeague === "failed" || !finderLeague || finderLeague.myRosterId === null) {
    return null;
  }
  // A chopped-out team has no standing left to read a trade against.
  if (finderLeague.seasonGate?.state === "chopped-out") return null;

  const me = finderLeague.teams.find(
    (t) => t.rosterId === finderLeague.myRosterId,
  );
  if (!me) return null;

  const supabase = await createClient();
  // A failed Power Pulse read drops the rail rather than drawing it with every
  // figure missing, which would read as a team with no standing.
  // A finished season has no standing to read; the panel shows value alone.
  const view =
    season === null || seasonComplete
      ? null
      : await loadPowerPulseView(
          supabase,
          leagueRowId,
          season,
          formatConfigId,
          sourceSlug,
        ).catch((err: unknown) => {
          console.error("[trade-ideas] power pulse read failed", err);
          return "failed" as const;
        });
  if (view === "failed") return null;
  const pulse =
    view?.teams.find((t) => t.sleeperRosterId === me.rosterId) ?? null;

  // The lowest-scoring player in the optimal lineup: the slot a trade has the
  // most room to improve. Named by his position rather than by a slot token,
  // because the lineup fill records the player's position and inventing a slot
  // label for him would be a detail we did not compute.
  const weakest = (() => {
    const starters = pulse?.starters ?? [];
    if (starters.length === 0) return null;
    let worst = starters[0];
    for (const starter of starters) {
      if (starter.points < worst.points) worst = starter;
    }
    return { label: `${worst.position}, ${worst.name}`, points: worst.points };
  })();

  return (
    <YourTeamPanel
      teamName={me.teamName}
      pulseRank={me.pulseRank}
      pulseScore={pulse === null ? null : Math.round(pulse.powerPulse)}
      teamCount={finderLeague.teams.length}
      statusLabel={me.statusLabel}
      projectedWins={pulse?.projectedWins ?? null}
      projectedLosses={pulse?.projectedLosses ?? null}
      playoffOdds={pulse?.playoffOdds ?? null}
      seasonComplete={seasonComplete}
      valueRank={me.valueRank}
      weakestSlot={weakest}
    />
  );
}

/**
 * One input, one source. A dt/dd pair rather than a sentence, so the rail reads
 * as a reference and a screen reader gets the term before the value.
 */
function SourceLine({ term, detail }: { term: string; detail: string }) {
  return (
    <div>
      <dt className="inline font-semibold text-ink">{term}: </dt>
      <dd className="inline">{detail}</dd>
    </div>
  );
}

/** What sits there while the league is being read. */
function FinderSkeleton() {
  return (
    <Panel eyebrow="Working" title="Reading every roster in this league">
      <p className="text-sm text-ink-muted">This takes a moment.</p>
    </Panel>
  );
}

/** The same wait, named for what the builder is waiting on. */
function BuilderSkeleton() {
  return (
    <Panel eyebrow="Working" title="Loading every roster you can trade with">
      <p className="text-sm text-ink-muted">This takes a moment.</p>
    </Panel>
  );
}

function YourTeamSkeleton() {
  return (
    <Panel eyebrow="Your team" title="Reading your standing">
      <p className="text-sm text-ink-muted">This takes a moment.</p>
    </Panel>
  );
}

/**
 * Which of these teams is yours?
 *
 * Every other deep-view surface can render without knowing, because they are
 * describing the league. This one cannot: a trade suggestion is advice to one
 * manager, and guessing would be advice to the wrong one. Arriving from My
 * Sleeper Leagues or from a search carries the handle and skips this entirely;
 * a cold link does not, so it asks once and remembers through the URL.
 */
async function TeamChooser({
  teams,
  sleeperLeagueId,
  linkUsername,
  mode,
}: {
  teams: { rosterId: number; teamName: string; ownerHandle: string | null }[];
  sleeperLeagueId: string;
  /** The handle each choice link may carry, or null. */
  linkUsername: string | null;
  /** Carried through the answer, so picking a team does not also switch tab. */
  mode?: TradeIdeasMode;
}) {
  // CK-T225: a scouting link beside each team, behind the league jobs switch.
  // The layout read is cached per request.
  const showScouting = (await loadSiteLayout()).cockpit.leagueJobs;
  return (
    <Panel eyebrow="First" title="Which team is yours?">
      <p className="text-sm leading-relaxed text-ink-muted">
        Offers are built for one manager, so we need to know which one.
      </p>
      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {teams.map((team) => {
          const qs = new URLSearchParams({ roster: String(team.rosterId) });
          if (mode) qs.set("mode", mode);
          if (linkUsername) qs.set("username", linkUsername);
          const scoutingHref = showScouting ? managerPulseHref(team.ownerHandle) : null;
          return (
            <li key={team.rosterId} className={scoutingHref ? "flex flex-wrap items-center gap-x-4" : undefined}>
              {/* Same page, another query, so a full load. Focus goes to the
                  tab this answer opens: the chooser is gone by then. */}
              <AnnouncedLoadLink
                href={leagueHrefWithParams(sleeperLeagueId, "/trade-ideas", qs)}
                focusId={`trade-mode-${mode ?? "suggested"}`}
                message={`Loading trades for ${team.teamName}`}
                className="ss-row-edge flex min-h-11 items-center border-b border-line-soft py-2 text-sm font-semibold text-ink transition-colors hover:bg-wash focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                {/* teamName already pairs the name with the handle, so this
                    is one line rather than two. */}
                <span>{team.teamName}</span>
              </AnnouncedLoadLink>
              {scoutingHref && (
                <Link href={scoutingHref} className="ss-link inline-flex min-h-11 min-w-11 items-center text-sm">
                  Scouting report for {team.teamName}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
