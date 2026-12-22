"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { LeagueViewStatus } from "@/components/league-shell/league-view-status";
import { useLeagueViewLoad } from "@/components/league-shell/load-league-view";
import { useRadioGroup } from "@/lib/use-radio-group";
import type { WarAxisMode } from "@/lib/positional-war/chart-geometry";

/**
 * Switches the Positional WAR chart's x-axis between raw position rank (the
 * default: "the twelfth best running back" is a thing a reader already knows
 * how to think about, and a position's line simply ends where its data ends)
 * and relative depth (where every position's replacement boundary lands at the
 * same point, so positions with different starting counts compare directly).
 *
 * Modeled on components/power-pulse/rank-mode-toggle.tsx: real radio
 * semantics, 44px minimum targets, and an aria-label on each option carrying
 * the hint rather than a tooltip. A change loads the page again
 * (components/league-shell/load-league-view.ts).
 *
 * The 44px minimum holds at EVERY width, not only below sm. Both this control
 * and the rank-mode toggle it copies used to drop it from sm up, and sm starts
 * at 640px: a tablet, and a large phone turned sideways, are both touch
 * devices well past that line. Changed in both files together, so the two
 * still match.
 *
 * State lives in the URL (`?war=depth`; absent means rank), matching
 * `?rank=`, `?picks=`, and `?source=` on the same pages. This is a rendering
 * choice only: it never invalidates the cached curve and never changes the
 * fingerprint (E2-3).
 */
export function WarAxisToggle({ mode }: { mode: WarAxisMode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { working, pending, load } = useLeagueViewLoad<WarAxisMode>({
    "war-axis-rank": null,
    "war-axis-depth": null,
  });
  const shown = pending?.value ?? mode;

  const select = (next: WarAxisMode) => {
    // A repeat activation while loading is ignored rather than disabling
    // the buttons, which would drop keyboard focus to the page body.
    if (next === mode || working) return;
    const params = new URLSearchParams(searchParams.toString());
    // The default axis carries no parameter, so a link to the page a reader is
    // looking at is the shortest one. `?war=rank` still resolves to rank for
    // anyone holding an older link (see parseAxisMode).
    if (next === "depth") params.set("war", "depth");
    else params.delete("war");
    const qs = params.toString();
    load(
      qs ? `${pathname}?${qs}` : pathname,
      `war-axis-${next}`,
      next,
      next === "depth" ? "Loading the relative depth axis." : "Loading the position rank axis.",
    );
  };

  const options: Array<{ id: WarAxisMode; label: string; hint: string }> = [
    // Short hints. These are read aloud every time the control is hovered or
    // focused, and a paragraph is a lot to hear before you can press a button.
    {
      id: "rank",
      label: "Position rank",
      hint: "Plots the best, second best, and so on at each position.",
    },
    {
      id: "depth",
      label: "Relative depth",
      hint: "Lines every position up at its replacement point so they compare directly.",
    },
  ];

  const radios = useRadioGroup({
    count: options.length,
    checkedIndex: options.findIndex((o) => o.id === shown),
    onSelect: (i) => select(options[i].id),
  });

  return (
    <div className="w-full sm:w-auto">
      <div
        role="radiogroup"
        aria-label="Chart axis"
        aria-busy={working || undefined}
        className="flex w-full items-center sm:inline-flex sm:w-auto"
      >
        {options.map((option, index) => {
          const active = option.id === shown;
          return (
            <button
              key={option.id}
              id={`war-axis-${option.id}`}
              ref={radios.refFor(index)}
              type="button"
              role="radio"
              aria-checked={active}
              aria-disabled={working || undefined}
              aria-label={`Chart axis, ${option.label}. ${option.hint}`}
              tabIndex={radios.tabIndexFor(index)}
              onKeyDown={(event) => radios.onKeyDown(event, index)}
              onClick={() => select(option.id)}
              data-active={active ? "true" : undefined}
              className={`ss-seg flex-1 truncate sm:flex-none ${index > 0 ? "-ml-0.5" : ""}`}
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
