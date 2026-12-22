"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { LeagueViewStatus } from "@/components/league-shell/league-view-status";
import { useLeagueViewLoad } from "@/components/league-shell/load-league-view";

/**
 * "Include draft picks in power rankings" switch, rendered on dynasty league
 * views (overview + teams). Default ON: team totals and the league ranking
 * count draft pick values. Turning it OFF ranks teams by their players only
 * and hides the picks column / tile.
 *
 * State lives in the URL (`?picks=off`; absent means on) so it's shareable and
 * survives a reload, matching how the league view already carries `?source=`.
 * The server reads the param, recomputes totals players-only, and re-renders.
 * A change loads the page again (components/league-shell/load-league-view.ts).
 *
 * No page renders it twice (the Overview, its Teams tab and a team page each
 * hold one), so its id is fixed.
 *
 * Not shown for redraft leagues: those have no draft pick values, so picks
 * never appear and there is nothing to toggle.
 */
export function PicksToggle({ includePicks }: { includePicks: boolean }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { working, pending, load } = useLeagueViewLoad<boolean>({ "picks-toggle": null });
  const shown = pending?.value ?? includePicks;

  const toggle = () => {
    // A repeat press while loading is ignored rather than disabling the
    // button, which would drop keyboard focus to the page body.
    if (working) return;
    const params = new URLSearchParams(searchParams.toString());
    if (includePicks) params.set("picks", "off");
    else params.delete("picks");
    const qs = params.toString();
    load(
      qs ? `${pathname}?${qs}` : pathname,
      "picks-toggle",
      !includePicks,
      includePicks
        ? "Loading values without draft picks."
        : "Loading values with draft picks.",
    );
  };

  return (
    // Fills its half of the row on a phone, where it sits beside the rank
    // toggle. Back to its own width from sm up.
    <div className="w-full sm:w-auto">
      <button
        id="picks-toggle"
        type="button"
        role="switch"
        aria-checked={shown}
        onClick={toggle}
        aria-busy={working || undefined}
        aria-disabled={working || undefined}
        aria-label={
          shown
            ? "Include draft picks in power rankings is on. Team totals and rankings count draft pick values. Activate to rank by players only, excluding draft picks."
            : "Include draft picks in power rankings is off. Team totals and rankings count players only. Activate to include draft pick values."
        }
        className="ss-seg w-full gap-2 px-2 text-[13px] aria-disabled:opacity-70 sm:inline-flex sm:w-auto sm:justify-start sm:gap-2.5 sm:px-3 sm:text-[15px]"
      >
        <span
          aria-hidden="true"
          className={`relative inline-flex h-5 w-9 shrink-0 items-center border border-current ${
            shown ? "bg-lamp" : "bg-transparent"
          }`}
        >
          <span
            className={`inline-block h-3 w-3 transform transition-transform ${
              shown ? "translate-x-4 bg-on-lamp" : "translate-x-0.5 bg-ink"
            }`}
          />
        </span>
        {/* Short on a phone, where this shares the row with the rank toggle and
            the full sentence would not fit in half of it. The button's aria-label
            carries the whole meaning either way, so nothing is lost by the
            shorter visible label. */}
        <span className="truncate sm:hidden">Draft picks</span>
        <span className="hidden sm:inline">Include draft picks</span>
      </button>
      <LeagueViewStatus sentence={pending?.sentence ?? null} />
    </div>
  );
}
