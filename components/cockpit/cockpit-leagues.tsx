import { Trophy } from "lucide-react";
import type { MemberLeagues } from "@/lib/cockpit/member-leagues";
import { memberHomeState } from "@/lib/cockpit/member-home";
import { leaguePhaseLabels } from "@/lib/cockpit/league-phase";
import { LeagueResults } from "@/app/tools/league-pulse/league-results";
import { SleeperIdentityCard } from "@/components/sleeper-handle/identity-card";
import { SaveHandleForm } from "@/components/sleeper-handle/save-handle-form";
import { SleeperUnavailable } from "@/components/sleeper-unavailable";
import { CockpitSaveHandle } from "@/components/cockpit/cockpit-save-handle";

/**
 * The league area of the cockpit home (CK-T132), for a member with a saved
 * Sleeper username. Async: it waits on the one shared loader promise, so it is
 * mounted inside Suspense and the page shell never waits on Sleeper.
 *
 * What it shows, by memberHomeState:
 * - list: the same league table My Beacon uses (LeagueResults, dashboard
 *   variant, with Sync all). There is no second league list.
 * - leagues-failed: Sleeper did not answer. A retry, never an empty list.
 * - handle-failed: the saved username no longer resolves. The same message My
 *   Beacon shows, with the form to save the right one.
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
export async function CockpitLeagues({
  data,
}: {
  data: Promise<MemberLeagues | null>;
}) {
  const result = await data;
  // The session went away between the page's check and this read. There is
  // nothing of the reader's to show, and nothing is guessed.
  if (!result) return null;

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
        statusMessage={`Sleeper no longer has an account called "${result.handle.username}", so we could not load your leagues. Save the handle you use now and they will come back.`}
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
    />
  );
}
