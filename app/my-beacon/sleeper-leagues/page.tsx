import { suspendedPage } from "@/lib/account-tracking/reader-access";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Trophy } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { FFBEACON_SOURCE_SLUG } from "@/lib/signal-check/format";
import { describeSource, getAvailableSources } from "@/lib/source";
import {
  handleUnconfirmedMessage,
  loadMemberLeagues,
} from "@/lib/cockpit/member-leagues";
import type { ProjectionInput } from "@/lib/league-projections";
import { LeagueResults } from "@/app/tools/league-pulse/league-results";
import { LeagueListRefresh } from "@/components/league-list-refresh";
import { LeagueQuickLinks } from "@/components/league-quick-links";
import { SleeperIdentityCard } from "@/components/sleeper-handle/identity-card";
import { AccountUnreadNote } from "@/components/sleeper-handle/account-unread-note";
import { SleeperAccountManager } from "@/components/sleeper-handle/account-manager";
import { loadSleeperSaveLimit } from "@/lib/sleeper-handle/limit";

export const metadata: Metadata = {
  title: "My Sleeper Leagues",
  description:
    "Save your Sleeper username and view every active league in one accessible table.",
};

/**
 * The settings page for the reader's Sleeper connection, and the league table
 * that connection produces.
 *
 * THIS PAGE IS THE DESTINATION, NOT A PROMPT
 *   Every tool that shows an identity card links here with "Manage your Sleeper
 *   connection", so there is no save-your-handle notice on this page: a notice
 *   pointing at the page you are already reading is noise. For the same reason
 *   the form here saves the reader's own account, with the rules and the
 *   disconnect button that go with it.
 *
 * ONE SLEEPER CALL, NOT TWO
 *   The saved identity carries the Sleeper user id (D3), so the league list is
 *   fetched straight from it. `ensureSleeperUserId` fills that id in for a row
 *   saved before migration 0268 and writes it back, so the next visit is one
 *   call too. A handle that no longer resolves leaves the id null, which is the
 *   `failed` state: the card opens its own form and says so as an alert.
 */
export default async function SleeperLeaguesPage() {
  const blocked = await suspendedPage();
  if (blocked) return blocked;

  const supabase = await createClient();
  // Layout already gated on auth, but re-fetching the user here is cheap
  // and keeps this page self-contained for the data fetches below.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // The loading itself is lib/cockpit/member-leagues.ts, shared with the
  // cockpit home. Player exposure is this page's own extra, so it is asked for.
  //
  const limitRead = loadSleeperSaveLimit(user!.id);
  const {
    handle,
    sleeperUserId,
    handleLookupFailed: lookupFailed,
    handleTaken,
    handleReadFailed,
    season,
    leagues,
    leaguesFailed,
    teamStatuses,
    teamStatusesFailed,
    sourceSlug,
    bulkSync,
    exposure,
  } = await loadMemberLeagues(supabase, user!.id, { includeExposure: true });

  const limit = await limitRead;

  // Trade Ideas across leagues always prices on FF Beacon values (owner rule
  // 2026-12-21). A reader on another source is told so in the panel.
  const decisionSourceName =
    sourceSlug && sourceSlug !== FFBEACON_SOURCE_SLUG
      ? describeSource(await getAvailableSources(supabase), FFBEACON_SOURCE_SLUG)
      : undefined;
  const readerSourceName =
    sourceSlug && sourceSlug !== FFBEACON_SOURCE_SLUG
      ? describeSource(await getAvailableSources(supabase), sourceSlug)
      : null;

  // This page is only for a member on their saved handle, so the league links
  // below carry no ?username= (viewerLinkUsername in lib/sleeper-handle/types).
  // Every league Sleeper reports, paired with whatever standing we already hold
  // for it. Leagues with no Power Pulse row arrive with a null seed and are
  // counted as unranked rather than dropped, so the panel can say how many are
  // still waiting to be synced.
  const projections: ProjectionInput[] = leagues.map((league) => {
    const summary = teamStatuses[league.league_id] ?? null;
    return {
      sleeperLeagueId: league.league_id,
      leagueName: league.name,
      // Straight off the live Sleeper payload; there is no avatar column on
      // `leagues` and none is to be added.
      avatar: league.avatar ?? null,
      projectedSeed: summary?.projectedSeed ?? null,
      rankedTeamCount: summary?.rankedTeamCount ?? null,
      statusLabel: summary?.status?.label ?? null,
    };
  });

  return (
    /* Connected, the card is a status line and the leagues are what the reader
       came for, so the gaps close up. Not connected, the form IS the page and
       it keeps its room. */
    <div className="ss-stack">
      {handle ? (
        /* The card is its own labeled section, so it is not wrapped in a
           second one. Connected, the whole connection is one row plus the way
           back into the form, instead of the pitch a returning reader has
           already read. */
        <SleeperIdentityCard
          // This page IS the settings page, so the footer link would point here.
          manageHref={null}
          toolName="My Beacon"
          handle={handle}
          headingLevel={2}
          compact
          changeLabel="Change my Sleeper account"
          status={lookupFailed ? "failed" : "idle"}
          statusMessage={
            lookupFailed ? handleUnconfirmedMessage(handle.username, handleTaken) : null
          }
        >
          {handleTaken && (
            <p className="mb-4">
              <Link href="/contact" className="ss-link inline-flex min-h-11 items-center">
                Contact us
              </Link>
            </p>
          )}
          <SleeperAccountManager username={handle.username} limit={limit} />
        </SleeperIdentityCard>
      ) : handleReadFailed ? (
        <section aria-labelledby="connect-heading">
          <SectionEyebrow>Sleeper connection</SectionEyebrow>
          <h2
            id="connect-heading"
            className="ss-display mt-2 text-[28px] sm:text-[32px]"
          >
            My Sleeper account.
          </h2>
          <AccountUnreadNote className="mt-4" />
        </section>
      ) : (
        <section aria-labelledby="connect-heading">
          <SectionEyebrow>Sleeper connection</SectionEyebrow>
          <h2
            id="connect-heading"
            className="ss-display mt-2 text-[28px] sm:text-[32px]"
          >
            Link your Sleeper username.
          </h2>
          <p className="mt-4 max-w-[65ch] text-base leading-relaxed text-ink-muted">
            Save your own Sleeper account and every visit opens with your
            leagues loaded.
          </p>
          <div className="mt-6">
            <SleeperAccountManager username={null} limit={limit} />
          </div>
        </section>
      )}

      {/* Not "leagues-heading": LeagueResults renders its own sr-only h2 under
          that id, and two of them on one page means this section's
          aria-labelledby resolves to whichever came first. */}
      <section
        aria-labelledby="my-leagues-heading"
        className="border-t border-line pt-6"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <SectionEyebrow>Active leagues</SectionEyebrow>
            <h2
              id="my-leagues-heading"
              className="ss-display mt-2 text-[28px] sm:text-[32px]"
            >
              Your {season} season
            </h2>
            <p className="mt-4 max-w-[65ch] text-base leading-relaxed text-ink-muted">
              Every league in one place. Click a name to open its deep view, and
              use the quick links below to look across all of them at once.
            </p>
          </div>
          <div className="flex flex-col items-start gap-2 sm:items-end">
            <Link
              href="/tools/league-pulse"
              className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-accent hover:text-violet-ink"
            >
              Use the public League Pulse tool
              <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/tools/trade-calculator#sleeper-import"
              className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-accent hover:text-violet-ink"
            >
              Analyze a completed trade in the Signal Check Trade Calculator
              <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {handleReadFailed && (
          <EmptyState
            title="We could not load your leagues."
            body="They come from your saved Sleeper account, and we could not read it right now."
          />
        )}

        {!handle && !handleReadFailed && (
          <EmptyState
            title="No Sleeper username saved yet."
            body="Add yours above and we'll pull every active league for the current season."
          />
        )}

        {/* Outside the branches below, so a refresh that ends with no list
            keeps the button focused and its status line on the page. That line
            is the one that speaks, so the message under it is not a live one. */}
        {sleeperUserId && (
          <div className="mt-4">
            <LeagueListRefresh
              outcome={leaguesFailed ? "failed" : leagues.length === 0 ? "empty" : "listed"}
            />
          </div>
        )}

        {/* A request Sleeper did not answer is not an empty list. */}
        {leaguesFailed && (
          <EmptyState
            title="Sleeper did not answer, so we could not load your leagues."
            body="Reload the page in a minute."
          />
        )}

        {sleeperUserId && !leaguesFailed && leagues.length === 0 && (
          <EmptyState
            title={`No active leagues found for ${season}.`}
            body="If you joined a league after this page loaded, refresh to pick it up."
          />
        )}

        {leagues.length > 0 && (
          <div className="mt-4">
            {/* Cross-league views sit above the per-league table, because they
                are the summary and the table is the detail. Dashboard only:
                the public tool has no account to gather leagues against. */}
            <LeagueQuickLinks
              exposure={exposure}
              projections={projections}
              sleeperUsername={null}
              sleeperLeagueIds={leagues.map((l) => l.league_id)}
              sleeperUserId={sleeperUserId}
              sourceSlug={sourceSlug}
              decisionSourceName={decisionSourceName}
              readerSourceName={readerSourceName}
            />
            <LeagueResults
              variant="dashboard"
              leagues={leagues}
              season={season}
              sleeperUsername={null}
              teamStatuses={teamStatuses}
              teamStatusesFailed={teamStatusesFailed}
              sourceSlug={sourceSlug}
              bulkSync={bulkSync}
            />
          </div>
        )}
      </section>
    </div>
  );
}

/* ---------- UI helpers ---------- */

function EmptyState({
  title,
  body,
}: {
  title: string;
  body: string;
}) {
  return (
    <div className="mt-6 flex items-start gap-4 border-y border-line py-5">
      <Trophy aria-hidden="true" className="h-5 w-5 shrink-0 text-accent" />
      <div>
        <p className="text-base font-bold text-ink">{title}</p>
        <p className="mt-1 text-base leading-relaxed text-ink-muted">{body}</p>
      </div>
    </div>
  );
}

function SectionEyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="ss-kicker">{children}</p>
  );
}
