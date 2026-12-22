import { Trophy } from "lucide-react";
import type { MemberLeagues } from "@/lib/cockpit/member-leagues";
import {
  COCKPIT_SIGN_IN_HREF,
  memberHomeState,
} from "@/lib/cockpit/member-home";
import { leaguePhaseLabels, leaguePlayoffFlags } from "@/lib/cockpit/league-phase";
import { LeagueResults } from "@/app/tools/league-pulse/league-results";
import { SleeperIdentityCard } from "@/components/sleeper-handle/identity-card";
import { SaveHandleForm } from "@/components/sleeper-handle/save-handle-form";
import { SleeperUnavailable } from "@/components/sleeper-unavailable";
import { CockpitSaveHandle } from "@/components/cockpit/cockpit-save-handle";
import { loadSiteLayout } from "@/lib/site-layout/settings";
import { readDraftJobLeagueIds } from "@/components/league-shell/read-draft-job";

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
 */
async function leagueJobsOn(): Promise<boolean> {
  try {
    return (await loadSiteLayout()).cockpit.leagueJobs === true;
  } catch {
    return false;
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
    return <SleeperUnavailable href="/" headingId="cockpit-unavailable-heading" />;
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

  if (state === "unsaved" || !result.handle) return <CockpitSaveHandle />;

  if (state === "handle-failed") {
    return (
      <SleeperIdentityCard
        toolName="FF Beacon"
        handle={result.handle}
        headingLevel={2}
        compact
        status="failed"
        // The lookup may only have timed out, so this never says the account
        // is gone. The same words the Free Agent Finder uses for this state.
        statusMessage={`We could not confirm "${result.handle.username}" with Sleeper just now. If you have changed your Sleeper username, save the new one here. If not, Sleeper may be slow, so reload the page in a minute.`}
      >
        <SaveHandleForm
          defaultUsername={result.handle.username}
          submitLabel="Save username"
        />
      </SleeperIdentityCard>
    );
  }

  if (state === "leagues-failed") {
    return <SleeperUnavailable href="/" headingId="cockpit-unavailable-heading" />;
  }

  if (state === "empty") {
    return (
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
      </div>
    );
  }

  return (
    <LeagueResults
      variant="dashboard"
      leagues={result.leagues}
      season={result.season}
      sleeperUsername={null}
      featuredLeagueId={result.featuredLeagueId}
      shownLeagueIds={result.shownLeagueIds}
      teamStatuses={result.teamStatuses}
      sourceSlug={result.sourceSlug}
      bulkSync={result.bulkSync}
      // The phase tag (CK-T133): "Week 7", "Drafting now". Only this page
      // passes it, read off the league objects the loader already has.
      phaseLabels={leaguePhaseLabels(result.leagues)}
      playoffFlags={leaguePlayoffFlags(result.leagues)}
      // Open goes to the section for the time of year (CK-T207), with the
      // league jobs switch on. A failed layout read keeps the overview link.
      phaseLinks={await leagueJobsOn()}
      // A league waiting to draft or drafting opens on its Draft page.
      draftJobLeagueIds={await draftJobIds(result.leagues)}
    />
  );
}
