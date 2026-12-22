"use client";

/**
 * Which team's blueprint (plan 9.2). The roster select shared with the Lineups
 * bar (components/league-lineups/roster-select.tsx), in the same sticky bar
 * at the deep view's top offset. Its button loads ?roster=N, carrying the
 * reader's username the way every league link does. The source is the
 * header's existing toggle, and its ?source= is kept.
 */

import { RosterSelect } from "@/components/league-lineups/roster-select";
import { LeagueViewStatus } from "@/components/league-shell/league-view-status";
import { LeagueViewSubmit } from "@/components/league-shell/league-view-submit";
import {
  leagueViewHref,
  useLeagueViewChoice,
  useLeagueViewLoad,
} from "@/components/league-shell/load-league-view";
import type { LineupTeamOption } from "@/lib/league-lineups/types";

const FOCUS_TARGETS = {
  "blueprint-team-select": null,
  "blueprint-team-show": null,
};

export function BlueprintControls({
  sleeperLeagueId,
  linkUsername,
  rosterId,
  teams,
}: {
  sleeperLeagueId: string;
  linkUsername: string | null;
  rosterId: number;
  teams: LineupTeamOption[];
}) {
  const { working, pending, load } = useLeagueViewLoad<number>(FOCUS_TARGETS);
  const [chosen, setChosen] = useLeagueViewChoice(rosterId, "blueprint-team-select");

  const goTeam = (target: number) => {
    const team = teams.find((t) => t.sleeperRosterId === target);
    load(
      leagueViewHref(sleeperLeagueId, "/blueprint", linkUsername, window.location.search, {
        roster: String(target),
      }),
      "blueprint-team-show",
      target,
      `Loading the blueprint for ${team ? team.teamName : "the selected team"}.`,
    );
  };

  return (
    <div className="sticky top-[calc(var(--subnav-h,0px)+0.5rem)] z-20 border-b border-line-soft bg-ground lg:top-4">
      <div className="py-2">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (chosen !== rosterId) goTeam(chosen);
          }}
          autoComplete="off"
          className="flex flex-wrap items-center gap-1.5"
        >
          <div className="min-w-0 flex-1 basis-40 sm:max-w-md">
            <RosterSelect
              id="blueprint-team-select"
              rosterId={pending?.value ?? chosen}
              busy={working}
              teams={teams}
              onChange={(value) => {
                if (!working) setChosen(value);
              }}
              label="Team"
            />
          </div>
          <LeagueViewSubmit
            id="blueprint-team-show"
            label="Show team"
            busy={working}
            reason={
              !working && chosen === rosterId
                ? `Already showing ${teams.find((t) => t.sleeperRosterId === rosterId)?.teamName ?? "this team"}.`
                : null
            }
          />
        </form>
      </div>
      <LeagueViewStatus sentence={pending?.sentence ?? null} />
    </div>
  );
}
