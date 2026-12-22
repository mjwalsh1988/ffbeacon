"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { LeagueViewStatus } from "@/components/league-shell/league-view-status";
import { useLeagueViewLoad } from "@/components/league-shell/load-league-view";
import { useRadioGroup } from "@/lib/use-radio-group";

/**
 * Switches the Overview power rankings between the two things "power ranking"
 * can mean.
 *
 * Power Pulse is the default and answers "who wins games from here". Team value
 * answers "who owns the most", counting draft picks. Both are legitimate
 * questions, and a single table cannot order by both, so this picks which one
 * drives the row order. Whichever mode is active, the other number stays visible
 * in its own column, so nothing is hidden by the choice.
 *
 * State lives in the URL (`?rank=value`; absent means Power Pulse) so it is
 * shareable and survives a reload, matching how the league view already carries
 * `?source=` and `?picks=`. A change loads the page again
 * (components/league-shell/load-league-view.ts).
 *
 * Real radio semantics rather than two buttons, so a screen reader announces
 * "Rank by, Power Pulse, selected, 1 of 2".
 *
 * The 44px minimum target holds at EVERY width. It used to be dropped from sm
 * up, and sm starts at 640px: a tablet, and a large phone turned sideways, are
 * both touch devices well past that line. components/league-war/
 * war-axis-toggle.tsx copies this control and was changed with it.
 */
export type RankMode = "pulse" | "value";

export function RankModeToggle({
  mode,
  pulseAvailable,
}: {
  mode: RankMode;
  /** When Power Pulse has not been computed, the control explains why. */
  pulseAvailable: boolean;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { working, pending, load } = useLeagueViewLoad<RankMode>({
    "rank-mode-pulse": null,
    "rank-mode-value": null,
  });
  const shown = pending?.value ?? mode;

  const select = (next: RankMode) => {
    // A second activation while loading is ignored rather than disabling
    // the buttons, which would drop keyboard focus.
    if (next === mode || working) return;
    if (next === "pulse" && !pulseAvailable) return;
    const params = new URLSearchParams(searchParams.toString());
    if (next === "value") params.set("rank", "value");
    else params.delete("rank");
    const qs = params.toString();
    load(
      qs ? `${pathname}?${qs}` : pathname,
      `rank-mode-${next}`,
      next,
      next === "value" ? "Loading the team value rankings." : "Loading the Power Pulse rankings.",
    );
  };

  const options: Array<{ id: RankMode; label: string; hint: string }> = [
    {
      id: "pulse",
      label: "Power Pulse",
      hint: "Rank by expected performance from here. Draft picks are excluded.",
    },
    {
      id: "value",
      label: "Team value",
      hint: "Rank by total trade value of everything on the roster.",
    },
  ];

  const radios = useRadioGroup({
    count: options.length,
    checkedIndex: options.findIndex((o) => o.id === shown),
    onSelect: (i) => select(options[i].id),
    isUnavailable: (i) => options[i].id === "pulse" && !pulseAvailable,
  });

  return (
    // Fills its share of the row on a phone, where it sits beside the draft
    // picks switch (or alone, at full width, when Power Pulse is selected and
    // that switch is not on screen). Back to its own width from sm up.
    <div className="w-full sm:w-auto">
      <div
        role="radiogroup"
        aria-label="Rank teams by"
        aria-busy={working || undefined}
        className="flex w-full items-center sm:inline-flex sm:w-auto"
      >
        {options.map((option, index) => {
          const active = option.id === shown;
          const disabled = option.id === "pulse" && !pulseAvailable;
          return (
            <button
              key={option.id}
              id={`rank-mode-${option.id}`}
              ref={radios.refFor(index)}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={`Rank by ${option.label}. ${option.hint}${disabled ? " Not available yet for this league." : ""}`}
              // aria-disabled, never disabled: see lib/use-radio-group.ts.
              aria-disabled={disabled || working || undefined}
              tabIndex={radios.tabIndexFor(index)}
              onKeyDown={(event) => radios.onKeyDown(event, index)}
              onClick={() => select(option.id)}
              className={`ss-seg flex-1 truncate focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus aria-disabled:cursor-not-allowed aria-disabled:border-dashed aria-disabled:opacity-60 sm:flex-none ${
                index > 0 ? "-ml-0.5" : ""
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
      <LeagueViewStatus sentence={pending?.sentence ?? null} />
    </div>
  );
}
