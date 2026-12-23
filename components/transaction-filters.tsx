"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { LeagueViewStatus } from "@/components/league-shell/league-view-status";
import { LeagueViewSubmit } from "@/components/league-shell/league-view-submit";
import { useLeagueViewLoad } from "@/components/league-shell/load-league-view";
import { leagueHrefWithParams } from "@/lib/league-links";

const SHOW_ID = "transaction-filters-show";
const RESET_ID = "transaction-filters-reset";
// Reset is gone once there is nothing to clear, so focus falls to Show.
const FOCUS_TARGETS = { [SHOW_ID]: null, [RESET_ID]: SHOW_ID };

type Draft = { from: string; types: string[]; teams: number[]; week: string | null };

type TeamOption = { rosterId: number; label: string };

type TransactionFiltersProps = {
  /** Sleeper league id for URL building. */
  sleeperLeagueId: string;
  /** Available type filter options. */
  types: Array<{ value: string; label: string; count: number }>;
  /** Available teams for the multi-select. */
  teams: TeamOption[];
  /** Available weeks (descending). */
  weeks: number[];
  /** Type the feed shows when the URL carries no type. */
  defaultType: string;
  /** Sentinel written to ?type= to mean "every type". */
  allTypesValue: string;
  /** What the feed now shows, for example "12 trades". Announced after a filter change. */
  resultLabel?: string;
};

/**
 * Client-side filter bar for the transactions feed. Choices are held here and
 * loaded together by the "Show" button, as a full page load: a client
 * navigation to the same path fetched the new feed and did not show it.
 *
 * Layout: compact, single-panel bar. Type and Week sit inline on one row with
 * their labels; Team wraps to a full-width scroll strip below. The whole body
 * collapses behind a Hide/Show toggle so long feeds can be scrolled without the
 * filters taking up the viewport.
 *
 * Accessibility:
 * - Each filter group is a role="group" labeled by an inline heading span
 * - The collapse toggle carries aria-expanded + aria-controls to the body
 * - The team multi-select uses checkboxes (multi-select needs a multi-select
 *   primitive; native <select multiple> has terrible mobile UX)
 * - No control loads on change (WCAG 3.2.2); "Loading transactions" is
 *   announced when the button is pressed
 */
export function TransactionFilters({
  sleeperLeagueId,
  types,
  teams,
  weeks,
  defaultType,
  allTypesValue,
  resultLabel,
}: TransactionFiltersProps) {
  const searchParams = useSearchParams();
  const { working, load } = useLeagueViewLoad<null>(FOCUS_TARGETS);
  const [draft, setDraft] = useState<Draft | null>(null);

  // A page restored by Back shows its own filters, not an abandoned draft.
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) setDraft(null);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);
  const [collapsed, setCollapsed] = useState(false);
  const bodyId = useId();

  // Mirrors parseFiltersFromSearchParams on the server: no type means the
  // default, the sentinel means none. If the two ever disagree the chips stop
  // describing the feed underneath them.
  const rawType = searchParams.get("type");
  const showingAllTypes = rawType === allTypesValue;
  const shownTypes = showingAllTypes
    ? []
    : rawType
      ? parseMulti(rawType)
      : [defaultType];
  const usingDefaultType = !rawType;
  const shownTeams = parseMulti(searchParams.get("team"))
    .map((v) => Number.parseInt(v, 10))
    .filter((n) => Number.isFinite(n));
  const shownWeek = searchParams.get("week");

  const from = searchParams.toString();
  const current: Draft =
    draft && draft.from === from
      ? draft
      : { from, types: shownTypes, teams: shownTeams, week: shownWeek };
  const selectedTypes = current.types;
  const selectedTeams = current.teams;
  const selectedWeek = current.week;

  const sameSet = <T,>(a: T[], b: T[]) => a.length === b.length && a.every((v) => b.includes(v));
  const typesChanged = !sameSet(selectedTypes, shownTypes);
  const changed =
    typesChanged || !sameSet(selectedTeams, shownTeams) || selectedWeek !== shownWeek;

  const buildHref = (next: URLSearchParams): string =>
    leagueHrefWithParams(sleeperLeagueId, "/transactions", next);

  const toggle = <T,>(list: T[], value: T): T[] =>
    list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

  /**
   * Type toggles start from the EFFECTIVE selection, not from the raw param,
   * so unchecking the default-checked Trade chip clears it instead of adding a
   * second one. Emptying the set writes the all-types sentinel: deleting the
   * param would just re-apply the default and the chip would spring back.
   */
  const show = (event: React.FormEvent) => {
    event.preventDefault();
    if (!changed) return;
    const next = new URLSearchParams(from);
    if (typesChanged) {
      next.set("type", selectedTypes.length === 0 ? allTypesValue : selectedTypes.join(","));
    }
    if (selectedTeams.length === 0) next.delete("team");
    else next.set("team", selectedTeams.join(","));
    if (selectedWeek) next.set("week", selectedWeek);
    else next.delete("week");
    next.delete("offset");
    load(buildHref(next), SHOW_ID, null, "Loading transactions");
  };

  const clearAll = () => {
    // Preserve the searched username so clearing filters doesn't drop the
    // in-view league switcher context.
    const next = new URLSearchParams();
    const username = searchParams.get("username");
    if (username) next.set("username", username);
    load(buildHref(next), RESET_ID, null, "Loading transactions");
  };

  // Counts what the feed shows, not what is ticked and not yet loaded.
  const activeCount =
    shownTypes.length + shownTeams.length + (shownWeek !== null ? 1 : 0);
  // The badge counts the default, because the feed really is filtered by it.
  // "Clear all" appears only when the URL holds something to clear, so it is
  // never a control that does nothing.
  const hasAnyFilter = activeCount > 0;
  const canClear = Boolean(rawType || searchParams.get("team") || shownWeek);

  return (
    <div
      className="border-t border-line-soft py-3"
      aria-busy={working}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex min-w-0 items-center gap-3">
          <div className="min-w-0">
            <p className="ss-kicker">
              Refine
            </p>
            <h2 className="ss-display mt-0.5 text-[28px] text-ink">Filters</h2>
          </div>
          {hasAnyFilter && (
            <span className="ss-tag">
              {activeCount} active {activeCount === 1 ? "filter" : "filters"}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {canClear && (
            <button
              id={RESET_ID}
              type="button"
              aria-disabled={working || undefined}
              onClick={clearAll}
              className="ss-btn ss-btn-outline ss-btn-sm"
            >
              Reset filters
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-expanded={!collapsed}
            aria-controls={bodyId}
            className="ss-btn ss-btn-outline ss-btn-sm gap-1"
          >
            {collapsed ? (
              <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" />
            ) : (
              <ChevronUp aria-hidden="true" className="h-3.5 w-3.5" />
            )}
            {collapsed ? "Show filters" : "Hide filters"}
          </button>
        </div>
      </div>

      <form id={bodyId} onSubmit={show} className={collapsed ? "hidden" : "mt-3"}>
        <div className="flex flex-wrap items-start gap-x-5 gap-y-3">
          {/* Type + Week share one inline row; each label sits beside its
              controls to keep the bar short. */}
          <div
            role="group"
            aria-labelledby={`${bodyId}-type`}
            className="flex flex-wrap items-center gap-x-3 gap-y-1.5"
          >
            <span
              id={`${bodyId}-type`}
              className="ss-label font-semibold text-ink-muted"
            >
              Type
            </span>
            <div className="flex flex-wrap pl-0.5">
            {types.map((t) => {
              const checked = selectedTypes.includes(t.value);
              const isDefault = t.value === defaultType;
              return (
                <label
                  key={t.value}
                  data-active={checked ? "true" : "false"}
                  className="ss-seg -ml-0.5 -mt-0.5 has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    autoComplete="off"
                    onChange={() =>
                      setDraft({ ...current, types: toggle(selectedTypes, t.value) })
                    }
                    className="sr-only"
                    aria-label={`${t.label}, ${t.count} ${t.count === 1 ? "transaction" : "transactions"}${
                      checked && isDefault && usingDefaultType ? ", shown by default" : ""
                    }`}
                  />
                  <span aria-hidden="true">
                    {t.label} <span className="opacity-80">({t.count})</span>
                  </span>
                </label>
              );
            })}
            </div>
            <p className="w-full text-sm leading-relaxed text-ink-muted">
              {showingAllTypes
                ? "Showing every transaction type. Pick a type to narrow the feed."
                : "The feed opens on trades. Uncheck every type to see waivers and free agent moves too."}
            </p>
          </div>

          <div
            role="group"
            aria-labelledby={`${bodyId}-week`}
            className="flex items-center gap-2"
          >
            <span
              id={`${bodyId}-week`}
              className="ss-label font-semibold text-ink-muted"
            >
              Week
            </span>
            <select
              value={selectedWeek ?? ""}
              autoComplete="off"
              onChange={(e) => setDraft({ ...current, week: e.target.value || null })}
              aria-label="Filter by week"
              className="ss-field w-auto"
            >
              <option value="">All weeks</option>
              {weeks.map((w) => (
                <option key={w} value={String(w)}>
                  {w === 0 ? "Preseason" : `Week ${w}`}
                </option>
              ))}
            </select>
          </div>

          {/* Team wraps to its own full-width strip; the pill list scrolls if it
              overflows so many-team leagues don't blow up the bar height. */}
          <div
            role="group"
            aria-labelledby={`${bodyId}-team`}
            className="flex w-full flex-wrap items-start gap-x-2 gap-y-1.5"
          >
            <span
              id={`${bodyId}-team`}
              className="ss-label mt-3 font-semibold text-ink-muted"
            >
              Team
            </span>
            <ul
              className="ss-scroll flex max-h-32 min-w-0 flex-1 flex-wrap overflow-y-auto pl-0.5 pt-0.5"
              aria-label="Team filter options, scrollable list"
              // Focusable because it scrolls on its own (max-h-24): a keyboard
              // reader must be able to reach the teams below the fold.
              // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
              tabIndex={0}
            >
              {teams.map((team) => {
                const checked = selectedTeams.includes(team.rosterId);
                return (
                  <li key={team.rosterId}>
                    <label
                      data-active={checked ? "true" : "false"}
                      className="ss-seg -ml-0.5 -mt-0.5 has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        autoComplete="off"
                        onChange={() =>
                          setDraft({ ...current, teams: toggle(selectedTeams, team.rosterId) })
                        }
                        className="sr-only"
                        aria-label={team.label}
                      />
                      <span aria-hidden="true">{team.label}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
        <div className="mt-3">
          <LeagueViewSubmit
            id={SHOW_ID}
            label="Show transactions"
            busy={working}
            reason={changed ? null : "Change a filter first"}
          />
        </div>
      </form>

      <LeagueViewStatus sentence={working ? "Loading transactions" : null} />

      <p className="sr-only" aria-live="polite">
        {resultLabel ?? ""}
      </p>
    </div>
  );
}

function parseMulti(input: string | null): string[] {
  if (!input) return [];
  return input
    .split(",")
    .map((v) => v.trim())
    .filter((v) => v.length > 0);
}
