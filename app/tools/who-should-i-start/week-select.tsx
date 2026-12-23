"use client";

/**
 * The Who Should I Start week picker: a native select and a "Show week" button.
 *
 * The select alone loads nothing (WCAG 3.2.2): arrow keys change a closed
 * select on every press. The button loads the page again with ?week=N, a full
 * page load, because a client navigation to the same path fetched the new page
 * and did not show it. Focus returns to the button.
 *
 * WORKS WITHOUT JAVASCRIPT. The form is a plain GET form whose hidden inputs
 * carry every other current query parameter.
 *
 * Choosing the live week removes ?week, since the default is the absence of
 * the param.
 */

import { usePathname, useSearchParams } from "next/navigation";
import { LeagueViewStatus } from "@/components/league-shell/league-view-status";
import { LeagueViewSubmit } from "@/components/league-shell/league-view-submit";
import {
  useLeagueViewChoice,
  useLeagueViewLoad,
} from "@/components/league-shell/load-league-view";

const SELECT_ID = "start-sit-week-select";

const CONTROL = "ss-field min-w-[9.5rem]";

const BUTTON_ID = "start-sit-week-show";

const FOCUS_TARGETS = { [BUTTON_ID]: SELECT_ID };

/** "Week 3 (this week)" for the live week, "Week 4" for every other one. */
function weekOptionLabel(week: number, currentWeek: number): string {
  return week === currentWeek ? `Week ${week} (this week)` : `Week ${week}`;
}

export function WeekSelect({
  currentWeek,
  weeks,
}: {
  /** The live regular-season week. Its option carries "(this week)" and
   *  choosing it drops ?week from the URL. */
  currentWeek: number;
  /** The remaining regular-season weeks a reader may pick, ascending, and
   *  including currentWeek. */
  weeks: number[];
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const weekParam = searchParams.get("week");
  const parsedWeek = weekParam ? Number(weekParam) : NaN;
  const shownWeek = weeks.includes(parsedWeek) ? parsedWeek : currentWeek;
  const [choice, setChoice] = useLeagueViewChoice<number>(shownWeek, SELECT_ID);
  const { working, pending, load } = useLeagueViewLoad<number>(FOCUS_TARGETS);
  const selectedWeek = pending ? pending.value : choice;

  const showWeek = (event: React.FormEvent) => {
    event.preventDefault();
    if (selectedWeek === shownWeek) return;
    const params = new URLSearchParams(searchParams.toString());
    if (selectedWeek === currentWeek) params.delete("week");
    else params.set("week", String(selectedWeek));
    const qs = params.toString();
    load(
      qs ? `${pathname}?${qs}` : pathname,
      BUTTON_ID,
      selectedWeek,
      `Loading week ${selectedWeek}`,
    );
  };

  // Every current query parameter except week, carried as hidden inputs so
  // the no-JS GET submission preserves p, start, league, roster, and
  // anything else the page is holding.
  const hiddenParams = Array.from(searchParams.entries()).filter(
    ([key]) => key !== "week",
  );

  return (
    <form
      method="get"
      action={pathname}
      onSubmit={showWeek}
      className="flex flex-wrap items-end gap-2"
    >
      <div className="flex flex-col gap-1">
        <label htmlFor={SELECT_ID} className="ss-field-label mb-0">
          Week
        </label>
        <select
          id={SELECT_ID}
          name="week"
          value={selectedWeek}
          onChange={(event) => setChoice(Number(event.target.value))}
          className={CONTROL}
        >
          {weeks.map((week) => (
            <option key={week} value={week}>
              {weekOptionLabel(week, currentWeek)}
            </option>
          ))}
        </select>
      </div>
      {hiddenParams.map(([key, value]) => (
        <input key={`${key}:${value}`} type="hidden" name={key} value={value} />
      ))}
      <LeagueViewSubmit
        id={BUTTON_ID}
        label="Show week"
        busy={working}
        reason={selectedWeek === shownWeek ? "Choose a different week first" : null}
      />
      <LeagueViewStatus sentence={pending?.sentence ?? null} />
    </form>
  );
}
