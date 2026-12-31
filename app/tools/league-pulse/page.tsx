import type { Metadata } from "next";
import { Suspense } from "react";
import { LeagueBar } from "@/components/cockpit/league-bar";
import { pageShareMetadata } from "@/lib/page-og";
import { serializeJsonLd, webApplicationJsonLd } from "@/lib/json-ld";
import Link from "next/link";
import { Workflow, Sparkles, Lock, ArrowRight, Activity } from "lucide-react";
import { LeagueResults } from "./league-results";
import { PulseHandleGate } from "./pulse-handle-gate";
import { guestListNoticeCount } from "./guest-list-notice";
import { SaveHandleNotice } from "@/components/sleeper-handle/save-handle-notice";
import { noticeNextPath as buildNoticeNextPath } from "@/components/sleeper-handle/notice-next-path";
import { ScrollToResults } from "./scroll-to-results";
import { LookedUpUnavailable } from "./looked-up-unavailable";
import { SleeperUnavailable } from "@/components/sleeper-unavailable";
import { StepRail } from "./step-rail";
import { WrittenSections } from "./written-sections";
import {
  currentNflSeason,
  lookupSleeperUser,
  type SleeperLeague,
} from "@/lib/sleeper";
import { getMemberLeagueListOrNull } from "@/lib/sleeper-leagues/cached-league-list";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import { createClient } from "@/lib/supabase/server";
import {
  resolveHandleGate,
  resolveSleeperViewer,
} from "@/lib/sleeper-handle/resolve";
import {
  gateHandle,
  gateViewer,
  viewerLinkUsername,
  withReadFailed,
} from "@/lib/sleeper-handle/types";
import {
  INVALID_HANDLE_MESSAGE,
  normalizeSleeperHandle,
} from "@/lib/sleeper-handle/validate";
import { deriveStatusVariant } from "@/lib/sleeper-to-format";
import { resolveSourceSlug } from "@/lib/preferences";
import {
  loadSearchedTeamStatuses,
  type LeagueTeamStatusSummary,
} from "@/lib/league-team-status-data";
import { DiscordCtaSection } from "@/components/discord-cta-section";
import { MemberHeroCta } from "@/components/member-hero-cta";
import { PageBody } from "@/components/app-shell/page-body";
import { PageMasthead } from "@/components/app-shell/page-masthead";
import { isDiscordMember } from "@/lib/discord-membership";
import { suspendedPage } from "@/lib/account-tracking/reader-access";

const META_TITLE = "Sleeper League Pulse: All Your Leagues, One Page";
const META_DESCRIPTION =
  "Type your Sleeper username and see every league you are in: real rosters, recent trades, and who is actually winning. No login needed to look around.";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ username?: string | string[] }>;
}): Promise<Metadata> {
  // An address naming a person lists their leagues: kept out of search, with no
  // canonical pointing it at the plain page.
  const named = Boolean([(await searchParams).username].flat()[0]?.trim());
  return {
    ...(named
      ? { robots: { index: false, follow: true } }
      : { alternates: { canonical: "/tools/league-pulse" } }),
    title: META_TITLE,
    description: META_DESCRIPTION,
    ...pageShareMetadata({
      key: "league-pulse",
      title: META_TITLE,
      description: META_DESCRIPTION,
      path: "/tools/league-pulse",
    }),
  };
}

export const dynamic = "force-dynamic";

const PATH = "/tools/league-pulse";
const ERROR_ID = "league-pulse-error";

/** Address lookups per visitor per minute, signed out included. */
const LOOKUP_MAX = 20;
const LOOKUP_WINDOW_SECONDS = 60;

/** Nothing about the username: the limit was reached. */
const THROTTLED_MESSAGE =
  "That was a lot of lookups in a short time. Wait a minute, then reload the page.";

export default async function LeaguePulsePage({
  searchParams,
}: {
  searchParams: Promise<{
    username?: string | string[];
    season?: string | string[];
  }>;
}) {
  const params = await searchParams;
  const usernameInput = [params.username].flat()[0]?.trim();
  // The season goes into a Sleeper address, so only four digits are taken from
  // the page's own. Anything else is the current season.
  const seasonParam = [params.season].flat()[0]?.trim() ?? "";
  const requestedSeason = /^\d{4}$/.test(seasonParam) ? seasonParam : null;
  const season = requestedSeason ?? currentNflSeason();

  // Before any lookup: a suspended account reads as a guest to the resolver
  // below, which would let a `?username=` link spend Sleeper requests for it.
  const blocked = await suspendedPage();
  if (blocked) {
    return (
      <main id="main">
        <PageBody>{blocked}</PageBody>
      </main>
    );
  }

  const supabase = await createClient();

  // D1: one resolver. This page does not read the saved handle out of the
  // preferences jsonb itself; the gate decides which of the four states it is
  // in (guest, member-unsaved, member-saved, member-overridden) and everything
  // below reads off that.
  // D3, the pre-0268 backfill, happens INSIDE the resolver and not here.
  // `resolveHandleGate` fills a missing Sleeper user id through the same
  // metered, memoized path the ten league deep views use. Repeating it here
  // was a second `getSleeperUser` in the same render whenever the first one
  // failed, on a page that is force-dynamic and has no boundary in front of
  // it, and the lookup further down would then make a third.
  let accountUnread = false;
  const resolvedGate = await resolveHandleGate(supabase, params.username, {
    onReadFailed: () => void (accountUnread = true),
  });
  const gate = withReadFailed(resolvedGate, accountUnread);

  // D2: the URL wins, then the saved handle, then nothing. `gateViewer` answers
  // that for the two states carrying an identity; a signed-out reader following
  // a shareable link is the remaining case, and it is the resolver's to answer.
  // Both reads are memoized per request, so this costs no extra query.
  const viewer =
    gateViewer(gate) ?? (await resolveSleeperViewer(supabase, params.username));

  // Drives the "sign in to save" copy and the bottom CTA, nothing else. A reader
  // we could not check may well be signed in, so they are not asked to.
  const isLoggedIn = gate.kind !== "guest" || accountUnread;

  // What we actually look up. A signed-in reader who has already told us their
  // handle should not have to press a button to be told what we already know,
  // so the saved handle searches itself. A link naming someone else still wins,
  // because the URL param is checked first.
  const lookupUsername = viewer?.username ?? "";
  // True only when the reader asked for this search. Drives the auto-scroll:
  // yanking someone down past the hero on a plain page visit, and moving their
  // focus while they are still reading the top of the page, is the opposite of
  // helpful. Tied to the URL param alone, so an auto-run never scrolls.
  const searchWasRequested = Boolean(usernameInput);
  // Where the save notice's sign-in link comes back to: this page with the
  // username and season it was opened with, so a guest who creates an account
  // lands on the leagues they were looking at.
  const noticeNextPath = buildNoticeNextPath(PATH, {
    username: usernameInput,
    season: requestedSeason,
  });
  // Set when the leagues on screen are not the reader's own saved account, so
  // every label can name the person they belong to.
  const lookedUp =
    usernameInput &&
    usernameInput.toLowerCase() !== gateHandle(gate)?.username.toLowerCase()
      ? usernameInput
      : null;

  // The saved identity already carries these for a reader who saved one, which
  // is what lets the lookup below be a single Sleeper call.
  let sleeperUserId = viewer?.sleeperUserId ?? null;
  let sleeperDisplayName = viewer?.displayName ?? null;
  let leagues: SleeperLeague[] = [];
  // The league list request failed, which is never evidence of zero leagues.
  let leaguesFailed = false;
  let error: string | null = null;
  // True when Sleeper answered that the saved account is not there any more,
  // the one failure the reader has to act on.
  let savedHandleGone = false;

  // Where this user's own team stands in each league, for the leagues we have
  // already pulsed. Read-only: the entry point never syncs on render, so leagues
  // nobody has opened stay unsynced and say so, with a Sync button on the row
  // for a reader who wants the number without leaving the list.
  let teamStatuses: Record<string, LeagueTeamStatusSummary> = {};
  let teamStatusesFailed = false;
  const resolvedSource = await resolveSourceSlug(supabase, undefined);

  if (lookupUsername) {
    // Validate, then claim a slot, then ask Sleeper. A lookup from the address
    // works signed out and costs a script nothing to repeat, so it is metered.
    // A plain visit with a stored id is one call and is not.
    const name = normalizeSleeperHandle(lookupUsername);
    if (searchWasRequested && !name) {
      error = INVALID_HANDLE_MESSAGE;
    } else if (
      (searchWasRequested || !sleeperUserId) &&
      !(await claimRateLimitSlot({
        bucket: "league_pulse_lookup",
        max: LOOKUP_MAX,
        windowSeconds: LOOKUP_WINDOW_SECONDS,
      }))
    ) {
      error = THROTTLED_MESSAGE;
    } else if (!sleeperUserId) {
      // D3: with the cached id in hand this is ONE Sleeper call, not two. A
      // Sleeper user id never changes, so it stays correct even for a reader
      // who renamed themselves after saving.
      const lookup = name
        ? await lookupSleeperUser(name)
        : ({ status: "not_found" } as const);
      if (lookup.status === "found") {
        sleeperUserId = lookup.user.user_id;
        sleeperDisplayName = lookup.user.display_name ?? null;
      } else if (lookup.status === "failed") {
        error = `Sleeper did not answer, so we could not look up "${lookupUsername}". Reload the page in a minute.`;
      } else if (searchWasRequested) {
        error = `No Sleeper user found for "${lookupUsername}".`;
      } else {
        savedHandleGone = true;
        error = `Sleeper has no user called "${lookupUsername}" now. If you changed your Sleeper username, save the new one under Change my Sleeper account.`;
      }
    }

    if (error) {
      sleeperUserId = null;
    } else if (sleeperUserId) {
      const answer = await getMemberLeagueListOrNull(sleeperUserId, season);
      leaguesFailed = answer === null;
      leagues = answer ?? [];
      if (leagues.length > 0) {
        const statusMap = await loadSearchedTeamStatuses(
          supabase,
          leagues.map((l) => l.league_id),
          sleeperUserId,
          Number(season),
          resolvedSource.slug,
          // Redraft rooms get the redraft wording on their tag. Read off the
          // Sleeper payload we already have rather than our own table.
          Object.fromEntries(
            leagues.map((l) => [l.league_id, deriveStatusVariant(l)]),
          ),
        );
        teamStatuses = Object.fromEntries(statusMap);
        teamStatusesFailed = statusMap.readFailed === true;
      }
    }
  }

  // Who the results are for, in the wording a reader recognizes. The display
  // name and the username are different strings on Sleeper, so the fallback
  // matters rather than being defensive noise.
  const viewerLabel = sleeperDisplayName ?? lookupUsername;

  // Drive the lookup step rail: once a valid user resolved (leagues below), the
  // flow has advanced to "choose a league". A failed lookup stays on step 1.
  // A reader with a saved handle therefore lands on step 2 on arrival, because
  // their auto-run already answered step 1 for them.
  const currentStep: 1 | 2 | 3 = sleeperUserId ? 2 : 1;

  // The card is on screen for these two states, so it carries the "your saved
  // handle no longer resolves" sentence and opens its own form (D3). The page
  // does not also print it underneath: one failure, said once.
  // Only an account that is gone opens the form. A Sleeper that did not answer
  // says nothing about the saved username.
  const savedHandleFailed =
    gate.kind === "member-saved" && !searchWasRequested && error !== null;
  const savedHandleStatus = savedHandleGone ? "failed" : "idle";
  const pageError = savedHandleFailed ? null : error;
  // The same lookup again, for a retry.
  const retryHref = buildNoticeNextPath(PATH, {
    username: usernameInput,
    season: requestedSeason,
  });

  // A reader with a handle on file has already done the connecting, so the
  // cockpit around the card (icon badge, eyebrow, blurb, step rail, panel
  // padding) is a screen of scaffolding explaining a step they finished on a
  // previous visit. It costs roughly 300px of the first screen, which is
  // exactly the space their leagues wanted. So the two card states collapse to
  // the card alone, and only the states that still need the guided form keep
  // the cockpit.
  const showsIdentityCard =
    gate.kind === "member-saved" || gate.kind === "member-overridden";
  // The save notice sits above a guest's league list, with the count. When it
  // does, the gate leaves its own notice out, so the page carries it once.
  const guestNoticeCount = guestListNoticeCount({
    signedIn: isLoggedIn,
    lookupResolved: Boolean(sleeperUserId),
    leagueCount: leagues.length,
  });

  // Confirmed Discord members skip the invite: the hero button scrolls them
  // down to the lookup form, and the bottom CTA points at the rest of the tools.
  const isMember = await isDiscordMember();

  const webApplicationLd = webApplicationJsonLd({
    name: META_TITLE,
    description: META_DESCRIPTION,
    url: "/tools/league-pulse",
    category: "SportsApplication",
  });

  return (
    <main id="main">
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(webApplicationLd) }}
      />
      <PageBody>
        {/* The "sign in to save" sentence is only true for a reader who has
            nothing saved. Saying it to someone whose handle is already on file
            sends them to a page to do a thing they did. */}
        <Masthead />
        {/* The league bar (CK-T143). Nothing at all for a guest, a member with
            no current league, or with the member home switch off. */}
        <Suspense fallback={null}>
          <LeagueBar />
        </Suspense>
        <section
          id="league-pulse-connect"
          aria-labelledby="sync-heading"
          className="scroll-mt-4"
        >
          {showsIdentityCard ? (
            // The card alone, at full container width so it lines up with the
            // league table under it and reads as that table's status line. It
            // is also the shortest arrangement: the narrow cockpit column made
            // the heading wrap on a phone.
            <div>
              {/* The section is aria-labelledby this, and the card's own h3
                  already names the state on screen, so the visible h2 would be
                  the same sentence twice. sr-only rather than deleted: the
                  label has to resolve to a real node, and the document outline
                  still needs the h2 above the card's h3. */}
              <h2 id="sync-heading" className="sr-only">
                {lookedUp ? "Sleeper account" : "Your Sleeper account"}
              </h2>
              <PulseHandleGate
                state={gate}
                defaultUsername={lookupUsername}
                defaultSeason={season}
                nextPath={noticeNextPath}
                status={savedHandleStatus}
                statusMessage={savedHandleFailed ? error : null}
                clearHref={`/tools/league-pulse?season=${encodeURIComponent(season)}`}
                compact
              />
              {pageError && (
                <LookupError className="mt-4">{pageError}</LookupError>
              )}
            </div>
          ) : (
            /* The lookup is the first thing on the page: the one white form
               box, with the step list under the form. A reader with nothing
               on file still has the whole lookup to do. */
            <div className="max-w-3xl">
              <div className="ss-form-box">
                <div className="flex items-center gap-3">
                  <Activity aria-hidden="true" className="h-5 w-5 shrink-0" />
                  <div className="min-w-0">
                    <p className="ss-kicker">League lookup</p>
                    {/* Only ever rendered for a reader with no handle on file,
                      so it asks for one. The saved states carry their own
                      sr-only h2 above the card instead. */}
                    <h2
                      id="sync-heading"
                      className="text-xl font-bold text-ink"
                    >
                      Find your Sleeper leagues
                    </h2>
                  </div>
                </div>
                <p className="mt-2 text-[15px] leading-normal text-ink-muted">
                  Paste your Sleeper handle and pick a season. We get the
                  leagues from Sleeper and list every active one for that user,
                  no account required.
                </p>

                <div className="mt-5">
                  <PulseHandleGate
                    state={gate}
                    defaultUsername={lookupUsername}
                    defaultSeason={season}
                    nextPath={noticeNextPath}
                    // A guest with a league list gets the notice above that
                    // list instead, so it is on the page once.
                    hideNotice={guestNoticeCount !== null}
                    status={savedHandleStatus}
                    statusMessage={savedHandleFailed ? error : null}
                    // Dropping the param is what hands the page back to the saved
                    // handle, so the way out of a shared link is a plain link.
                    clearHref={`/tools/league-pulse?season=${encodeURIComponent(season)}`}
                  />
                </div>

                {pageError && (
                  <LookupError className="mt-6">{pageError}</LookupError>
                )}
              </div>
              <div className="mt-6">
                <StepRail current={currentStep} />
              </div>
            </div>
          )}
        </section>

        {/* A lookup is a full page load, so the page takes the reader to what
            it found: this message, or the heading further down. */}
        {searchWasRequested && pageError && (
          <ScrollToResults targetId={ERROR_ID} headingId={ERROR_ID} />
        )}

        {sleeperUserId && leaguesFailed && (
          <div id="league-results" className="scroll-mt-4 pt-10">
            {searchWasRequested && (
              <ScrollToResults
                targetId="league-results"
                headingId="results-heading"
              />
            )}
            {lookedUp ? (
              <LookedUpUnavailable
                username={lookedUp}
                href={retryHref}
                headingId="results-heading"
              />
            ) : (
              <SleeperUnavailable
                href={retryHref}
                headingId="results-heading"
              />
            )}
          </div>
        )}

        {sleeperUserId && !leaguesFailed && (
          <section
            id="league-results"
            aria-labelledby="results-heading"
            className="scroll-mt-4"
          >
            {searchWasRequested && (
              <ScrollToResults
                key={`${sleeperUserId}-${season}`}
                targetId="league-results"
                headingId="results-heading"
              />
            )}
            {/* A reader who arrived with their handle already on file did not
                ask for a lookup, so there is no lookup to put distance from.
                The gap that separates a search from its results is just the
                distance between them and their leagues. */}
            <div
              className={showsIdentityCard ? "pt-5 sm:pt-6" : "pt-10 sm:pt-12"}
            >
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <SectionEyebrow>
                    {lookedUp ? `Leagues of @${lookedUp}` : "Your leagues"}
                  </SectionEyebrow>
                  <h2
                    id="results-heading"
                    className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl"
                  >
                    {leagues.length}{" "}
                    {leagues.length === 1 ? "league" : "leagues"} for{" "}
                    <span className="text-accent">{viewerLabel}</span>
                  </h2>
                  <p className="mt-2 text-sm text-ink-muted">
                    {season} season. From Sleeper, never more than 15
                    minutes old.
                  </p>
                </div>
              </div>

              {leagues.length === 0 ? (
                <div className="ss-rule-section mt-6 flex items-start gap-4 py-6">
                  <Workflow aria-hidden="true" className="h-5 w-5 shrink-0" />
                  <div>
                    <p className="text-base font-semibold text-ink">
                      No active leagues for {season}.
                    </p>
                    <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                      Double-check the season above, or try the previous year if
                      you&apos;re looking at off-season state.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  {guestNoticeCount !== null && (
                    <SaveHandleNotice
                      leagueCount={guestNoticeCount}
                      nextPath={noticeNextPath}
                    />
                  )}
                  <LeagueResults
                    leagues={leagues}
                    season={season}
                    sleeperUsername={viewerLinkUsername(viewer)}
                    lookedUpUsername={lookedUp}
                    teamStatuses={teamStatuses}
                    teamStatusesFailed={teamStatusesFailed}
                    sourceSlug={resolvedSource.slug}
                  />
                </>
              )}
            </div>
          </section>
        )}

        <Intro isMember={isMember} showSaveHint={!isLoggedIn} />

        {!isLoggedIn && <CtaSection />}

        <p className="mt-10 text-sm leading-relaxed text-ink-muted">
          Power Pulse, Positional WAR, and the Lineups projections behind every league here all
          run on the same engine.{" "}
          <Link
            href="/guides/how-ff-beacon-works"
            className="ss-link font-medium text-ink"
          >
            See how FF Beacon's numbers are put together
          </Link>
          .
        </p>
        <WrittenSections />
      </PageBody>
      <DiscordCtaSection
        eyebrow="Need a hand with your league?"
        heading="Questions about your league? Ask a real person."
        body="Confused by a power ranking or an odd Sleeper setting? Drop into our Discord and a real fantasy player will help you sort it out, free. Curious what else drives FF Beacon? Read about the project."
        isMember={isMember}
        memberHeading="League loaded. Explore the rest of the toolkit."
        memberBody="You're already in the crew, so we'll skip the invite. Take the other free FF Beacon tools for a spin to get even more out of your leagues."
      />
    </main>
  );
}

/* ---------- Masthead ---------- */

function Masthead() {
  // Title only: the lookup form is the first thing under it. The description,
  // actions and highlights are in Intro, below the tool.
  return (
    <PageMasthead
      eyebrow="Tools"
      title="Every Sleeper league you own, in one accessible table."
    />
  );
}

function Intro({
  isMember,
  showSaveHint,
}: {
  isMember: boolean;
  /** For guests only. A signed-in reader has the save form or a saved account. */
  showSaveHint: boolean;
}) {
  return (
    <div className="ss-rule-section mt-12 pt-6">
      <div className="max-w-[70ch] text-[17px] leading-normal text-ink">
        <>
          Drop in your Sleeper username and we&apos;ll pull every active league
          (roster shape, season, status) right from the source. No account
          required for this view.
          {showSaveHint && (
            <>
              {" "}
              <Link
                href="/my-beacon/sleeper-leagues"
                className="ss-link text-violet-ink"
              >
                Sign in to save your username
              </Link>{" "}
              and load it instantly each visit.
            </>
          )}
        </>
      </div>
      <div className="mt-5 flex flex-wrap gap-3">
        <>
          {/* Short labels on purpose: the hero shows two of these three buttons
              at once, and the longer wording pushed the pair onto two rows at
              phone width. */}
          <MemberHeroCta
            isMember={isMember}
            size="lg"
            memberMode="scroll"
            memberScrollTargetId="league-pulse-connect"
            memberLabel="Pulse Leagues"
            memberIcon="arrow-down"
            joinLabel="Join Discord"
          />
          <Link
            href="/rankings"
            className="ss-btn ss-btn-outline"
          >
            Player Rankings
            <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
          </Link>
        </>
      </div>
      <ul
        role="list"
        aria-label="What this tool does"
        // Three across at every width. On a phone they stack down as three
        // full cards, which is a screen of marketing between the hero and the
        // search box, so there they compress to icon and title on one line and
        // the supporting line goes screen-reader-only. It is still announced,
        // and it comes back into view from sm up.
        className="mt-6 grid grid-cols-1 gap-x-10 sm:grid-cols-3"
      >
        <HeroBullet
          icon={Sparkles}
          title="Sleeper data"
          body="Your league list comes from Sleeper and is never more than 15 minutes old."
        />
        <HeroBullet
          icon={Workflow}
          title="One click open"
          body="Open any league for rosters, transactions, and power rankings."
        />
        <HeroBullet
          icon={Lock}
          title="No tracking"
          body="Your username is never stored unless you sign in to save it."
        />
      </ul>
    </div>
  );
}

function HeroBullet({
  icon: Icon,
  title,
  body,
}: {
  icon: typeof Workflow;
  title: string;
  body: string;
}) {
  return (
    <li className="border-t border-line py-3.5">
      <p className="flex items-center gap-2 font-bold text-ink">
        <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
        {title}
      </p>
      <p className="mt-1 text-[15px] leading-snug text-ink-muted">{body}</p>
    </li>
  );
}

/* ---------- CTA ---------- */

function CtaSection() {
  return (
    <section aria-labelledby="cta-heading">
      <div className="pt-12 sm:pt-16">
        <div className="ss-rule-section pt-6">
          <SectionEyebrow>Save the hassle</SectionEyebrow>
          <h2
            id="cta-heading"
            className="mt-2 max-w-xl text-2xl font-semibold tracking-tight sm:text-3xl"
          >
            Sign in once, never paste your username again.
          </h2>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-ink-muted">
            Linked Sleeper handles auto-load on visit. Your default format and
            data source travel with you, too.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              href="/my-beacon/sleeper-leagues"
              className="ss-btn ss-btn-violet"
            >
              Open My Beacon
              <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/login"
              className="ss-btn ss-btn-outline"
            >
              Sign in or create account
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- Shared ---------- */

/**
 * Why a lookup from the address found nothing. No alert role: it is in the
 * first HTML, where one is not reliably read, and focus moves here instead.
 */
function LookupError({
  className,
  children,
}: {
  className: string;
  children: React.ReactNode;
}) {
  return (
    <p
      id={ERROR_ID}
      className={`${className} scroll-mt-4 border-l-2 border-signal-danger pl-3 text-[15px] font-semibold text-signal-danger`}
    >
      {children}
    </p>
  );
}

function SectionEyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="ss-kicker">{children}</p>
  );
}
