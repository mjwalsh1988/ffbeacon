"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";

/**
 * "Include draft picks in power rankings" switch, rendered on dynasty league
 * views (overview + teams). Default ON: team totals and the league ranking
 * count draft pick values. Turning it OFF ranks teams by their players only
 * and hides the picks column / tile.
 *
 * State lives in the URL (`?picks=off`; absent means on) so it's shareable and
 * survives a reload, matching how the league view already carries `?source=`.
 * The server reads the param, recomputes totals players-only, and re-renders.
 *
 * Not shown for redraft leagues: those have no draft pick values, so picks
 * never appear and there is nothing to toggle.
 */
export function PicksToggle({ includePicks }: { includePicks: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  const toggle = () => {
    const params = new URLSearchParams(searchParams.toString());
    if (includePicks) params.set("picks", "off");
    else params.delete("picks");
    const qs = params.toString();
    startTransition(() => {
      router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    });
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={includePicks}
      onClick={toggle}
      disabled={pending}
      aria-label={
        includePicks
          ? "Include draft picks in power rankings is on. Team totals and rankings count draft pick values. Activate to rank by players only, excluding draft picks."
          : "Include draft picks in power rankings is off. Team totals and rankings count players only. Activate to include draft pick values."
      }
      // Fills its half of the row on a phone, where it sits beside the rank
      // toggle. Back to its own width from sm up.
      className="ss-seg w-full gap-2 px-2 text-[13px] disabled:opacity-70 sm:inline-flex sm:w-auto sm:justify-start sm:gap-2.5 sm:px-3 sm:text-[15px]"
    >
      <span
        aria-hidden="true"
        className={`relative inline-flex h-5 w-9 shrink-0 items-center border-2 border-current ${
          includePicks ? "bg-lamp" : "bg-transparent"
        }`}
      >
        <span
          className={`inline-block h-3 w-3 transform transition-transform ${
            includePicks ? "translate-x-4 bg-on-lamp" : "translate-x-0.5 bg-ink"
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
  );
}
