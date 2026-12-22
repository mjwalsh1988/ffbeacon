"use client";

/**
 * Which team, and which week.
 *
 * CLIENT, because both controls change the URL. The page stays a server
 * component; a change loads it again with the new search params
 * (components/league-shell/load-league-view.ts).
 *
 * DELIBERATELY SIMPLER THAN components/league-schedule/schedule-controls.tsx,
 * which also has a mode switch and a team search box. This page has two
 * dimensions rather than three, and a twelve-team select does not need a filter
 * above it. The pieces that ARE the same are the same: native selects rather
 * than a custom listbox (a select already has typeahead, a platform picker on
 * touch and correct announcements in every screen reader), state carried in the
 * option TEXT rather than in a tint, and a sticky one-row bar at the deep
 * view's own top offset.
 */

import { ChevronLeft, ChevronRight } from "lucide-react";
import { LeagueViewStatus } from "@/components/league-shell/league-view-status";
import { LeagueViewSubmit } from "@/components/league-shell/league-view-submit";
import {
  leagueViewHref,
  useLeagueViewChoice,
  useLeagueViewLoad,
} from "@/components/league-shell/load-league-view";
import { CONTROL, RosterSelect } from "@/components/league-lineups/roster-select";
import type { LineupTeamOption } from "@/lib/league-lineups/types";
import type { LineupWeekOption } from "@/lib/league-lineups/weeks";

const STEPPER =
  "ss-seg !min-w-0 h-11 w-11 shrink-0 !p-0 disabled:cursor-not-allowed disabled:border-dashed disabled:text-ink-subtle";

const FIRST_NOTE_ID = "lineup-week-first-note";
const LAST_NOTE_ID = "lineup-week-last-note";

/** Where focus may land after a load, and what stands in for a stepper. */
const FOCUS_TARGETS = {
  "lineup-team-select": null,
  "lineup-team-show": null,
  "lineup-week-prev": "lineup-week-select",
  "lineup-week-next": "lineup-week-select",
  "lineup-week-select": null,
  "lineup-week-show": null,
};

/** "Week 8 (this week)". Every piece of state that matters lives in the text. */
function weekOptionLabel(option: LineupWeekOption): string {
  if (option.isCurrent) return `Week ${option.week} (this week)`;
  if (option.isFinal) return `Week ${option.week} (final)`;
  return `Week ${option.week}`;
}

export function LineupControls({
  sleeperLeagueId,
  linkUsername,
  week,
  weeks,
  rosterId,
  teams,
}: {
  sleeperLeagueId: string;
  linkUsername: string | null;
  week: number;
  weeks: LineupWeekOption[];
  rosterId: number;
  teams: LineupTeamOption[];
}) {
  const { working, pending, load } = useLeagueViewLoad<{
    week?: number;
    roster?: number;
  }>(FOCUS_TARGETS);
  const [chosenWeek, setChosenWeek] = useLeagueViewChoice(week, "lineup-week-select");
  const [chosenRoster, setChosenRoster] = useLeagueViewChoice(rosterId, "lineup-team-select");
  const shownTeamName = teams.find((t) => t.sleeperRosterId === rosterId)?.teamName ?? "this team";
  const unchanged = chosenWeek === week && chosenRoster === rosterId;

  // Every control loads both choices: whatever it does not set itself comes
  // from the other select, so a pick waiting there is not silently dropped.
  const go = (next: { week?: number; roster?: number }, focusId: string) => {
    const target = { week: next.week ?? chosenWeek, roster: next.roster ?? chosenRoster };
    const teamName =
      teams.find((t) => t.sleeperRosterId === target.roster)?.teamName ?? "the selected team";
    let sentence = `Loading week ${target.week}.`;
    if (target.roster !== rosterId) {
      sentence =
        target.week !== week
          ? `Loading week ${target.week} for ${teamName}.`
          : `Loading ${teamName}, week ${week}.`;
    }
    load(
      leagueViewHref(sleeperLeagueId, "/lineups", linkUsername, window.location.search, {
        roster: String(target.roster),
        week: String(target.week),
      }),
      focusId,
      target,
      sentence,
    );
  };

  const weekIndex = weeks.findIndex((w) => w.week === week);
  const atFirst = weekIndex <= 0;
  const atLast = weekIndex === -1 || weekIndex >= weeks.length - 1;
  const prevWeek = atFirst ? null : weeks[weekIndex - 1].week;
  const nextWeek = atLast ? null : weeks[weekIndex + 1].week;

  const goWeek = (target: number, focusId: string) => go({ week: target }, focusId);

  return (
    <div className="ss-rule-section sticky top-[calc(var(--subnav-h,0px)+0.5rem)] z-20 bg-ground">
      {/* One row from sm up, two on a phone, and nothing is dropped at either
          width. The labels are sr-only because each option already reads
          "Week 8 (this week)" and "Team name (6-2)", so a visible label above
          the control would repeat what the control says. */}
      <div className="flex flex-wrap items-center gap-3 py-3">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!unchanged) go({}, "lineup-team-show");
          }}
          autoComplete="off"
          className="flex min-w-0 flex-1 basis-full flex-wrap items-center gap-1.5 lg:basis-0"
        >
          <div className="min-w-0 flex-1 basis-40">
            <RosterSelect
              id="lineup-team-select"
              rosterId={pending?.value.roster ?? chosenRoster}
              teams={teams}
              onChange={(value) => {
                if (!working) setChosenRoster(value);
              }}
              busy={working}
            />
          </div>
          <LeagueViewSubmit
            id="lineup-team-show"
            label="Show team"
            busy={working}
            reason={
              !working && unchanged ? `Already showing ${shownTeamName}.` : null
            }
          />
        </form>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!unchanged) go({}, "lineup-week-show");
          }}
          autoComplete="off"
          className="flex min-w-0 flex-1 basis-full flex-wrap items-center justify-end gap-1.5 lg:flex-none lg:basis-auto"
        >
          <button
            id="lineup-week-prev"
            type="button"
            className={STEPPER}
            disabled={atFirst}
            aria-disabled={working || undefined}
            aria-describedby={prevWeek === null ? FIRST_NOTE_ID : undefined}
            onClick={() => {
              if (prevWeek === null) return;
              // The first week disables this button on the new page.
              goWeek(prevWeek, weekIndex === 1 ? "lineup-week-select" : "lineup-week-prev");
            }}
            aria-label={
              prevWeek === null
                ? `Previous week, unavailable. Week ${week} is the first week of this season.`
                : `Previous week, week ${prevWeek}.`
            }
          >
            <ChevronLeft aria-hidden="true" className="h-4 w-4" />
          </button>

          <label htmlFor="lineup-week-select" className="sr-only">
            Week
          </label>
          <select
            id="lineup-week-select"
            autoComplete="off"
            value={pending?.value.week ?? chosenWeek}
            aria-disabled={working || undefined}
            onChange={(event) => {
              if (!working) setChosenWeek(Number(event.target.value));
            }}
            className={`${CONTROL} min-w-0 flex-1 basis-40 sm:w-56 sm:flex-none sm:basis-auto`}
          >
            {weeks.map((option) => (
              <option key={option.week} value={option.week}>
                {weekOptionLabel(option)}
              </option>
            ))}
          </select>

          <button
            id="lineup-week-next"
            type="button"
            className={STEPPER}
            disabled={atLast}
            aria-disabled={working || undefined}
            aria-describedby={nextWeek === null ? LAST_NOTE_ID : undefined}
            onClick={() => {
              if (nextWeek === null) return;
              goWeek(
                nextWeek,
                weekIndex === weeks.length - 2 ? "lineup-week-select" : "lineup-week-next",
              );
            }}
            aria-label={
              nextWeek === null
                ? `Next week, unavailable. Week ${week} is the last week of this season.`
                : `Next week, week ${nextWeek}.`
            }
          >
            <ChevronRight aria-hidden="true" className="h-4 w-4" />
          </button>

          <LeagueViewSubmit
            id="lineup-week-show"
            label="Show week"
            busy={working}
            reason={!working && unchanged ? `Already showing week ${week}.` : null}
          />
        </form>

        {/* WHY A STEPPER IS GRAYED OUT, and why this is VISIBLE and CONDITIONAL.
            Both properties are load bearing and the first version of this file
            got both wrong.

            Visible, because `disabled` takes a button out of the tab order, so
            the `aria-describedby` on it can never be reached by anyone tabbing
            the bar; a sighted reader was left with nothing but a faded chevron.
            Conditional, because rendering both notes unconditionally meant a
            screen reader read straight through the control bar and heard "Week
            8 is the first week of this season. Week 8 is the last week of this
            season", which is two false and mutually contradictory sentences on
            every ordinary week.

            Same shape and same reasoning as
            components/league-schedule/schedule-controls.tsx. */}
        {prevWeek === null && (
          <p id={FIRST_NOTE_ID} className="text-sm leading-relaxed text-ink-muted">
            Week {week} is the first week of this season.
          </p>
        )}
        {nextWeek === null && (
          <p id={LAST_NOTE_ID} className="text-sm leading-relaxed text-ink-muted">
            Week {week} is the last week of this season.
          </p>
        )}
      </div>

      {/* What is loading, said once. The new page's title and heading say
          what arrived. */}
      <LeagueViewStatus sentence={pending?.sentence ?? null} />
    </div>
  );
}
