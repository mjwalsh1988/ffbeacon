"use client";

/**
 * The Schedule page's control bar: which mode, and which week or team.
 *
 * CLIENT, because every control here changes the URL. The page itself stays a
 * server component; a change loads it again with the new search params
 * (components/league-shell/load-league-view.ts).
 *
 * WHY THE STATE IS IN THE OPTION TEXT
 *   A week can be final, live, or a playoff week, and the obvious build tints
 *   the option or the stepper to say so. A tinted <option> is not a thing a
 *   browser reliably renders and it is not a thing a screen reader says at all,
 *   so the state lives in the words: "Week 3 (final)", "Week 8 (this week)",
 *   "Week 15 (playoffs)". Everyone gets the same information from the same
 *   place, which is also why the previous and next buttons carry a full
 *   sentence in their label when they sit at an end of the season.
 *
 * WHY A FILTER NARROWING A REAL SELECT, NOT A COMBOBOX
 *   Same reasoning as components/player-picker.tsx, which this mirrors: a
 *   native select already has typeahead, a platform picker on touch, and
 *   correct announcements in every screen reader, and a custom listbox has to
 *   reimplement all of it. So the select stays a select and a search box sits
 *   above it, and the currently selected team is never filtered out, because a
 *   control that can hide its own value will eventually change it silently.
 *
 * The masthead scrolls away and is no longer sticky, so the bar sits in the
 * page flow and carries no sticky offset (a sticky bar would use top-4). Below
 * sm it wraps to two rows and both halves go full width; nothing is dropped at
 * any breakpoint.
 */

import { useMemo, useState, type ReactNode } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Search, Trophy, Users } from "lucide-react";
import { FILTER_THRESHOLD, PanelFilterField } from "@/components/panel-filter-field";
import { LeagueViewStatus } from "@/components/league-shell/league-view-status";
import { LeagueViewSubmit } from "@/components/league-shell/league-view-submit";
import {
  leagueViewHref,
  useLeagueViewChoice,
  useLeagueViewLoad,
} from "@/components/league-shell/load-league-view";
import type { ScheduleTeam } from "@/lib/league-schedule/types";
import { recordLabel } from "./format";

export type ScheduleWeekOption = {
  week: number;
  isFinal: boolean;
  awaitingFinal?: boolean;
  isCurrent: boolean;
  isPlayoffWeek: boolean;
};

const CONTROL =
  "ss-field";

// Fixed ids, matching the hardcoded select ids below. Only one control bar is
// ever on the page.
const FIRST_NOTE_ID = "schedule-week-first-note";
const LAST_NOTE_ID = "schedule-week-last-note";
const FILTER_PANEL_ID = "schedule-team-filter";

/** Where focus may land after a load, and what stands in for a stepper. */
const FOCUS_TARGETS = {
  "schedule-view-week": null,
  "schedule-view-team": null,
  "schedule-view-bracket": null,
  "schedule-week-prev": "schedule-week-select",
  "schedule-week-next": "schedule-week-select",
  "schedule-week-select": null,
  "schedule-week-show": null,
  "schedule-team-select": null,
  "schedule-team-show": null,
};

const STEPPER =
  "ss-seg h-11 w-11 shrink-0 disabled:cursor-not-allowed disabled:border-dashed disabled:text-ink-subtle";

/** Lowercase, unaccented, punctuation free, so a filter matches what was meant. */
function normalize(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize("NFD")
      // The combining marks NFD just split off, escaped rather than written out
      // so this file stays plain ASCII. Stripped before the general cleanup,
      // which would otherwise turn each mark into a space and cut a name in half.
      .replace(/\p{M}/gu, "")
      .replace(/[^a-z0-9 ]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
}

/** "Week 8 (this week)". Every piece of state that matters, in the text. */
function weekOptionLabel(option: ScheduleWeekOption): string {
  const notes: string[] = [];
  if (option.isPlayoffWeek) notes.push("playoffs");
  if (option.isCurrent) notes.push("this week");
  else if (option.isFinal) notes.push("final");
  else if (option.awaitingFinal) notes.push("final pending");
  return notes.length > 0
    ? `Week ${option.week} (${notes.join(", ")})`
    : `Week ${option.week}`;
}

export function ScheduleControls({
  sleeperLeagueId,
  linkUsername,
  view,
  week,
  rosterId,
  weeks,
  teams,
  showBracket = false,
}: {
  sleeperLeagueId: string;
  linkUsername: string | null;
  view: "week" | "team" | "bracket";
  /** False for a league with no playoff bracket. */
  showBracket?: boolean;
  week: number;
  /** Null in week mode, and in team mode before a team has been chosen. */
  rosterId: number | null;
  weeks: ScheduleWeekOption[];
  teams: ScheduleTeam[];
}) {
  const [query, setQuery] = useState("");
  const { working, pending, load } = useLeagueViewLoad<{
    week?: number;
    roster?: number;
  }>(FOCUS_TARGETS);
  const [chosenWeek, setChosenWeek] = useLeagueViewChoice(week, "schedule-week-select");
  const [chosenRoster, setChosenRoster] = useLeagueViewChoice(rosterId, "schedule-team-select");
  /** The filter starts closed so the pinned bar is one row tall. */
  const [filterOpen, setFilterOpen] = useState(false);

  const weekIndex = weeks.findIndex((w) => w.week === week);
  const atFirst = weekIndex <= 0;
  const atLast = weekIndex === -1 || weekIndex >= weeks.length - 1;

  const go = (
    next: { view: "week" | "team" | "bracket"; week?: number; roster?: number },
    focusId: string,
    sentence: string,
  ) => {
    // Each view removes the others' params, as a week has no team, a
    // team's season has no week and the bracket has neither.
    const changes: Record<string, string | null> =
      next.view === "week"
        ? { view: next.view, week: String(next.week ?? week), roster: null }
        : {
            view: next.view,
            week: null,
            roster: next.roster === undefined ? null : String(next.roster),
          };
    load(
      leagueViewHref(
        sleeperLeagueId,
        "/matchups",
        linkUsername,
        window.location.search,
        changes,
      ),
      focusId,
      { week: next.week, roster: next.roster },
      sentence,
    );
  };

  const goWeek = (nextWeek: number, focusId: string) => {
    go({ view: "week", week: nextWeek }, focusId, `Loading week ${nextWeek}.`);
  };

  const goTeam = (nextRoster: number, focusId: string) => {
    const team = teams.find((t) => t.sleeperRosterId === nextRoster);
    go(
      { view: "team", roster: nextRoster },
      focusId,
      `Loading ${team ? team.teamName : "the selected team"}.`,
    );
  };

  const selectedTeam = teams.find((t) => t.sleeperRosterId === rosterId) ?? null;
  const showFilter = teams.length > FILTER_THRESHOLD;

  const terms = useMemo(() => normalize(query).split(" ").filter(Boolean), [query]);
  const matches = useMemo(() => {
    if (terms.length === 0) return teams;
    return teams.filter((team) => {
      const hay = normalize(`${team.teamName} ${team.ownerHandle ?? ""}`);
      return terms.every((term) => hay.includes(term));
    });
  }, [teams, terms]);

  // The team on the page, and one picked but not yet shown, ride along whether
  // or not they match. Narrowing the list must never quietly discard either.
  const shownTeams = useMemo(() => {
    const kept = teams.filter(
      (t) =>
        (t.sleeperRosterId === rosterId || t.sleeperRosterId === chosenRoster) &&
        !matches.includes(t),
    );
    return kept.length === 0 ? matches : [...kept, ...matches];
  }, [matches, teams, rosterId, chosenRoster]);

  const keptTeams =
    chosenRoster === rosterId
      ? "the team you are viewing"
      : "the team you are viewing or have picked";

  const filterStatus = (() => {
    if (terms.length === 0) {
      return `${teams.length} ${teams.length === 1 ? "team" : "teams"} in the list.`;
    }
    if (matches.length === 0) {
      return selectedTeam
        ? `No teams match. Only ${keptTeams} is left in the list.`
        : "No teams match.";
    }
    const kept =
      shownTeams.length > matches.length ? `, plus ${keptTeams}` : "";
    return matches.length === 1
      ? `1 of ${teams.length} teams matches${kept}.`
      : `${matches.length} of ${teams.length} teams match${kept}.`;
  })();

  const prevWeek = atFirst ? null : weeks[weekIndex - 1].week;
  const nextWeek = atLast ? null : weeks[weekIndex + 1].week;

  const chosenTeam = teams.find((t) => t.sleeperRosterId === chosenRoster) ?? null;
  const weekReason = chosenWeek === week ? `Already showing week ${week}.` : null;
  const teamReason =
    chosenRoster === null
      ? "Choose a team first."
      : chosenRoster === rosterId
        ? `Already showing ${chosenTeam?.teamName ?? "this team"}.`
        : null;

  return (
    <div className="bg-ground">

      {/* ONE ROW ON DESKTOP, and that is the whole point of this layout.
          The first version stacked a label above every control and let the
          filter and the end-of-season notes push it to three or four lines. A
          bar that sticks to the top of the viewport spends that height on every
          screen of every scroll, and this page is a long scroll by design.
          Every label is now sr-only: the options already read "Week 8 (this
          week)" and "Team name (6-2)", so a visible "Week" above the control was
          repeating what the control says. Screen readers still get the label. */}
      <div className="flex flex-wrap items-center gap-2 py-3 sm:gap-3">
        <div
          role="group"
          aria-label="Matchups view"
          className="flex shrink-0"
        >
          <ViewButton
            active={view === "week"}
            id="schedule-view-week"
            busy={working}
            onClick={() => goWeek(chosenWeek, "schedule-view-week")}
            icon={<CalendarDays aria-hidden="true" className="h-4 w-4" />}
            label="By week"
          />
          <ViewButton
            active={view === "team"}
            id="schedule-view-team"
            busy={working}
            onClick={() => {
              const target = chosenRoster ?? teams[0]?.sleeperRosterId ?? null;
              if (target === null) return;
              goTeam(target, "schedule-view-team");
            }}
            icon={<Users aria-hidden="true" className="h-4 w-4" />}
            label="By team"
          />
          {showBracket && (
            <ViewButton
              active={view === "bracket"}
              id="schedule-view-bracket"
              busy={working}
              onClick={() =>
                go({ view: "bracket" }, "schedule-view-bracket", "Loading the playoff bracket.")
              }
              icon={<Trophy aria-hidden="true" className="h-4 w-4" />}
              label="Bracket"
            />
          )}
        </div>

        {view === "bracket" ? null : view === "week" ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (chosenWeek === week) return;
              goWeek(chosenWeek, "schedule-week-show");
            }}
            autoComplete="off"
            className="flex min-w-0 flex-1 basis-full flex-wrap items-center justify-end gap-1.5 lg:basis-0"
          >
            <button
              id="schedule-week-prev"
              type="button"
              className={STEPPER}
              disabled={atFirst}
              aria-disabled={working || undefined}
              aria-describedby={prevWeek === null ? FIRST_NOTE_ID : undefined}
              onClick={() => {
                if (prevWeek === null) return;
                // The first week disables this button on the new page.
                goWeek(prevWeek, weekIndex === 1 ? "schedule-week-select" : "schedule-week-prev");
              }}
              aria-label={
                prevWeek === null
                  ? `Previous week, unavailable. Week ${week} is the first week of this season.`
                  : `Previous week, week ${prevWeek}.`
              }
            >
              <ChevronLeft aria-hidden="true" className="h-4 w-4" />
            </button>

            <label htmlFor="schedule-week-select" className="sr-only">
              Week
            </label>
            <select
              id="schedule-week-select"
              autoComplete="off"
              value={pending?.value.week ?? chosenWeek}
              aria-disabled={working || undefined}
              onChange={(event) => {
                if (!working) setChosenWeek(Number(event.target.value));
              }}
              className={`${CONTROL} min-w-0 flex-1 basis-40 sm:w-64 sm:flex-none sm:basis-auto`}
            >
              {weeks.map((option) => (
                <option key={option.week} value={option.week}>
                  {weekOptionLabel(option)}
                </option>
              ))}
            </select>

            <button
              id="schedule-week-next"
              type="button"
              className={STEPPER}
              disabled={atLast}
              aria-disabled={working || undefined}
              aria-describedby={nextWeek === null ? LAST_NOTE_ID : undefined}
              onClick={() => {
                if (nextWeek === null) return;
                goWeek(
                  nextWeek,
                  weekIndex === weeks.length - 2 ? "schedule-week-select" : "schedule-week-next",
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
              id="schedule-week-show"
              label="Show week"
              busy={working}
              reason={working ? null : weekReason}
            />
          </form>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (chosenRoster === null || chosenRoster === rosterId) return;
              goTeam(chosenRoster, "schedule-team-show");
            }}
            autoComplete="off"
            className="flex min-w-0 flex-1 basis-full flex-wrap items-center justify-end gap-1.5 lg:basis-0"
          >
            {showFilter && (
              <button
                type="button"
                onClick={() => setFilterOpen((open) => !open)}
                aria-expanded={filterOpen}
                aria-controls={FILTER_PANEL_ID}
                className={STEPPER}
                data-active={filterOpen || query ? "true" : undefined}
                aria-label={
                  filterOpen ? "Hide the team filter" : "Filter the team list by name"
                }
              >
                <Search aria-hidden="true" className="h-4 w-4" />
              </button>
            )}
            <label htmlFor="schedule-team-select" className="sr-only">
              Team
            </label>
            <select
              id="schedule-team-select"
              autoComplete="off"
              value={pending?.value.roster ?? chosenRoster ?? ""}
              aria-disabled={working || undefined}
              onChange={(event) => {
                if (working) return;
                const value = event.target.value;
                setChosenRoster(value === "" ? null : Number(value));
              }}
              className={`${CONTROL} min-w-0 flex-1 basis-40 sm:w-80 sm:flex-none sm:basis-auto`}
            >
              {rosterId === null && <option value="">Choose a team</option>}
              {shownTeams.map((team) => (
                <option key={team.sleeperRosterId} value={team.sleeperRosterId}>
                  {`${team.teamName} (${recordLabel(team.record)})`}
                </option>
              ))}
            </select>
            <LeagueViewSubmit
              id="schedule-team-show"
              label="Show team"
              busy={working}
              reason={working ? null : teamReason}
            />
          </form>
        )}

        {/* Why a stepper is grayed out. The sentence is in the button's
            aria-label too, but a disabled button is out of the tab order, so
            nobody tabbing the controls lands on it to hear it, and sighted
            readers get nothing but a faded chevron. Inline in the same wrapping
            row, so it costs no height on a screen wide enough to hold it. */}
        {view === "week" && prevWeek === null && (
          <p id={FIRST_NOTE_ID} className="text-xs text-ink-muted">
            Week {week} is the first week of this season.
          </p>
        )}
        {view === "week" && nextWeek === null && (
          <p id={LAST_NOTE_ID} className="text-xs text-ink-muted">
            Week {week} is the last week of this season.
          </p>
        )}
      </div>

      {/* The filter is behind a toggle rather than always open, because it is
          three elements tall (label, input, status) and this bar sits above the board. The native select already has typeahead, so the filter is
          the second way in rather than the only one. */}
      {view === "team" && showFilter && filterOpen && (
        <div id={FILTER_PANEL_ID} className="border-t border-line-soft py-2">
          <PanelFilterField
            label="Filter teams"
            placeholder="Filter by team or manager"
            value={query}
            onChange={setQuery}
            status={filterStatus}
            hint="Narrows the list above. The team you are viewing always stays in it."
          />
        </div>
      )}

      {/* What is loading, said once. The new page's title and heading say
          what arrived. */}
      <LeagueViewStatus sentence={pending?.sentence ?? null} />
    </div>
  );
}

function ViewButton({
  id,
  active,
  busy,
  onClick,
  icon,
  label,
}: {
  id: string;
  active: boolean;
  busy: boolean;
  onClick: () => void;
  icon: ReactNode;
  label: string;
}) {
  return (
    <button
      id={id}
      type="button"
      onClick={onClick}
      aria-disabled={busy || undefined}
      aria-pressed={active}
      className="ss-seg gap-1.5 !px-3 first:ml-0 sm:!px-4 [&:not(:first-child)]:-ml-0.5"
    >
      {icon}
      {label}
    </button>
  );
}
