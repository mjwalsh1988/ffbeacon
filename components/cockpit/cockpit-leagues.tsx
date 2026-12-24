import type { ReactNode } from "react";
import { Trophy } from "lucide-react";
import {
  handleUnconfirmedMessage,
  type MemberLeagues,
} from "@/lib/cockpit/member-leagues";
import {
  COCKPIT_SIGN_IN_HREF,
  memberHomeState,
} from "@/lib/cockpit/member-home";
import { leaguePhaseLabels, leaguePlayoffFlags } from "@/lib/cockpit/league-phase";
import { LeagueResults } from "@/app/tools/league-pulse/league-results";
import { LeagueListRefresh, type LeagueListOutcome } from "@/components/league-list-refresh";
import { SleeperIdentityCard } from "@/components/sleeper-handle/identity-card";
import { AccountUnreadNote } from "@/components/sleeper-handle/account-unread-note";
import { SaveHandleForm } from "@/components/sleeper-handle/save-handle-form";
import { SleeperUnavailable } from "@/components/sleeper-unavailable";
import { CockpitSaveHandle } from "@/components/cockpit/cockpit-save-handle";
import { createClient } from "@/lib/supabase/server";
import { loadSleeperSaveLimit } from "@/lib/sleeper-handle/limit";
import { signedInUserId } from "@/lib/sleeper-handle/resolve";
import type { SleeperSaveLimit } from "@/lib/sleeper-handle/types";
import { loadSiteLayout } from "@/lib/site-layout/settings";
import { readDraftJobLeagueIds } from "@/components/league-shell/read-draft-job";
import { AttentionList } from "@/components/cockpit/attention-list";
import {
  buildAttentionItems,
  type AttentionItem,
} from "@/lib/cockpit/attention";
import { lastKickoffByWeek } from "@/lib/league-season/trade-deadline";
import { loadSeasonScheduleCached } from "@/lib/season-schedule";
import { liveWeekFromKickoffs } from "@/lib/nfl-week";

/**
 * The league area of the cockpit home (CK-T132), for a member with a saved
 * Sleeper username. Async: it waits on the one shared loader promise, so it is
 * mounted inside Suspense and the page shell never waits on Sleeper.
 *
 * What it shows, by memberHomeState:
 * - list: the same league table My Beacon uses (LeagueResults, dashboard
 *   variant, with Sync all). There is no second league list.
 * - leagues-failed: Sleeper did not answer. A retry, never an empty list. A
 *   load that threw gets the same block.
 * - handle-failed: Sleeper could not confirm the saved username. The lookup
 *   may only have timed out, so the message never says the account is gone:
 *   the Free Agent Finder's words, with the form to save a new one.
 * - unread: the saved username could not be read. It says so, with no form.
 * - empty: Sleeper answered with no leagues for the season.
 * - unsaved: the one-step form (the page normally catches this before the
 *   loader starts; this is the same block if the handle went away in between).
 *
 * CLEAN LINKS
 *   sleeperUsername is null on purpose. A saved member's league links carry no
 *   ?username=, because every league page resolves the saved handle itself.
 *
 * LeagueResults owns an sr-only h2 with the id "leagues-heading". Nothing here
 * reuses that id.
 *
 * THE WEEK on each row is the kickoff calendar's, not each league's own
 *   Sleeper week, which moves late. One cached schedule read serves the rows and
 *   the attention list.
 *
 * NEEDS YOUR ATTENTION (CK-T431)
 *   With cockpit.attentionList on, AttentionList sits above the league table.
 *   With the switch off, or with no item, the area is the table alone.
 */
/**
 * How many changes the reader has, for the words around the save form. Read only
 * in the two states that show that form. The client and the id are this render's
 * own memoized ones. A failed read is null: the form gives the rules alone.
 */
async function saveLimit(): Promise<SleeperSaveLimit | null> {
  try {
    const userId = await signedInUserId(await createClient());
    return userId ? await loadSleeperSaveLimit(userId) : null;
  } catch {
    return null;
  }
}

async function leagueJobsOn(): Promise<boolean> {
  try {
    return (await loadSiteLayout()).cockpit.leagueJobs === true;
  } catch {
    return false;
  }
}

async function attentionListOn(): Promise<boolean> {
  try {
    return (await loadSiteLayout()).cockpit.attentionList === true;
  } catch {
    return false;
  }
}

/**
 * The season's last kickoff of each week, and the week that is live now. A
 * failed schedule read comes back from the loader as an empty schedule, which
 * gives no live week (so each row falls back to its league's own week) and no
 * deadline items. Both are null only if this itself throws. No Sleeper request.
 */
async function seasonWeeks(season: string): Promise<{
  kickoffs: Map<number, string> | null;
  liveWeek: number | null;
}> {
  try {
    const schedule = await loadSeasonScheduleCached(Number(season));
    const kickoffs = lastKickoffByWeek(schedule.kickoffs);
    return { kickoffs, liveWeek: liveWeekFromKickoffs(kickoffs, Date.now()) };
  } catch {
    return { kickoffs: null, liveWeek: null };
  }
}

/**
 * The "Needs your attention" items (CK-T431), from what the loader already has
 * and the season's kickoffs. No Sleeper request and no sync. A failure is no
 * list, never a broken home.
 */
function attentionItems(
  result: MemberLeagues,
  draftJobLeagueIds: string[],
  phaseLinks: boolean,
  kickoffs: Map<number, string> | null,
): AttentionItem[] {
  if (!kickoffs) return [];
  try {
    return buildAttentionItems({
      leagues: result.leagues,
      teamStatuses: result.teamStatuses,
      teamStatusesFailed: result.teamStatusesFailed,
      draftJobLeagueIds,
      kickoffs,
      phaseLinks,
      nowMs: Date.now(),
    });
  } catch {
    return [];
  }
}

/** The leagues whose Open link goes to Draft. A failed layout read is none. */
async function draftJobIds(leagues: MemberLeagues["leagues"]): Promise<string[]> {
  try {
    return await readDraftJobLeagueIds((await loadSiteLayout()).cockpit, leagues);
  } catch {
    return [];
  }
}

/**
 * The list, no leagues and Sleeper not answering share this one shape, so the
 * refresh button is the same element in all three. A refresh that moves between
 * them then keeps its focus and its status line.
 */
function leagueArea(
  outcome: LeagueListOutcome,
  body: ReactNode,
  attention: ReactNode = null,
) {
  return (
    <>
      {attention}
      <LeagueListRefresh outcome={outcome} />
      {body}
    </>
  );
}

const unavailable = () =>
  leagueArea(
    "failed",
    <SleeperUnavailable href="/" headingId="cockpit-unavailable-heading" />,
  );

export async function CockpitLeagues({
  data,
}: {
  data: Promise<MemberLeagues | null>;
}) {
  let result: MemberLeagues | null;
  try {
    result = await data;
  } catch {
    // The load threw. That says nothing about the reader's leagues, so it is
    // the same retry block a failed Sleeper request gets. Letting it through
    // would replace the whole home page with the error page.
    return unavailable();
  }
  // The session went away between the page's check and this read. There is
  // nothing of the reader's to show and nothing is guessed, but the area is
  // not left blank: one line says what happened and where to sign in.
  if (!result) {
    return (
      <p className="border-y border-line py-5 text-base leading-relaxed text-ink">
        Your session has ended.{" "}
        <a
          href={COCKPIT_SIGN_IN_HREF}
          className="ss-link inline-flex min-h-11 min-w-11 items-center font-semibold"
        >
          Sign in again
        </a>{" "}
        to see your leagues.
      </p>
    );
  }

  const state = memberHomeState(result);

  if (state === "unread") {
    return <AccountUnreadNote className="border-y border-line py-5" />;
  }

  if (state === "unsaved" || !result.handle) {
    return <CockpitSaveHandle limit={await saveLimit()} />;
  }

  if (state === "handle-failed") {
    return (
      <SleeperIdentityCard
        toolName="FF Beacon"
        handle={result.handle}
        headingLevel={2}
        compact
        status="failed"
        changeLabel="Change my Sleeper account"
        // The lookup may only have timed out, so this never says the account
        // is gone. The same words the Free Agent Finder uses for this state.
        statusMessage={handleUnconfirmedMessage(result.handle.username, result.handleTaken)}
      >
        {result.handleTaken && (
          <p className="mb-4">
            <a href="/contact" className="ss-link inline-flex min-h-11 items-center">
              Contact us
            </a>
          </p>
        )}
        <SaveHandleForm
          defaultUsername={result.handle.username}
          currentUsername={result.handle.username}
          limit={await saveLimit()}
        />
      </SleeperIdentityCard>
    );
  }

  if (state === "leagues-failed") return unavailable();

  if (state === "empty") {
    return leagueArea(
      "empty",
      <div className="flex items-start gap-4 border-y border-line py-5">
        <Trophy aria-hidden="true" className="h-5 w-5 shrink-0 text-accent" />
        <div>
          <p className="text-base font-bold text-ink">
            No active leagues found for {result.season}.
          </p>
          <p className="mt-1 text-base leading-relaxed text-ink-muted">
            If you joined a league after this page loaded, refresh to pick it
            up.
          </p>
        </div>
      </div>,
    );
  }

  // Open goes to the section for the time of year (CK-T207), with the league
  // jobs switch on. A failed layout read keeps the overview link.
  const phaseLinks = await leagueJobsOn();
  // A league waiting to draft or drafting opens on its Draft page.
  const draftLeagueIds = await draftJobIds(result.leagues);
  const { kickoffs, liveWeek } = await seasonWeeks(result.season);
  const attention = (await attentionListOn())
    ? attentionItems(result, draftLeagueIds, phaseLinks, kickoffs)
    : null;

  return leagueArea(
    "listed",
    <LeagueResults
      variant="dashboard"
      leagues={result.leagues}
      season={result.season}
      sleeperUsername={null}
      teamStatuses={result.teamStatuses}
      teamStatusesFailed={result.teamStatusesFailed}
      sourceSlug={result.sourceSlug}
      bulkSync={result.bulkSync}
      // The phase tag (CK-T133): "Week 7", "Drafting now". Only this page
      // passes it. The status is the league's own; the week is the calendar's.
      phaseLabels={leaguePhaseLabels(result.leagues, liveWeek)}
      playoffFlags={leaguePlayoffFlags(result.leagues, liveWeek)}
      // The same cached read as above. lib/league-links-phase.test.ts pins
      // this exact expression, so the switch is read here by name.
      phaseLinks={await leagueJobsOn()}
      draftJobLeagueIds={draftLeagueIds}
    />,
    // Renders nothing with no item, so the home is then as it was.
    attention && (
      <AttentionList
        items={attention}
        jobStatuses={result.bulkSync?.jobStatuses}
      />
    ),
  );
}
