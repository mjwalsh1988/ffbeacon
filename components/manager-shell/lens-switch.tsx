"use client";

/**
 * The All / Dynasty / Redraft filter that sits at the top of a Manager Pulse
 * report (docs/manager-pulse/manager-pulse-plan.md section 6.0).
 *
 * Dynasty and redraft are different games with different value scales, so the
 * whole report reads through this one lens. It lives in `?lens=` so a filtered
 * view is shareable, and it is a real filter, never a page: every section below
 * it reads the same lens back out through `underLens` / `perTypeUnderLens`
 * rather than each section carrying its own toggle.
 *
 * MUST BE WRAPPED IN <Suspense> BY ITS PARENT. This reads `useSearchParams`,
 * which opts a static route out of prerendering unless the reader is inside a
 * Suspense boundary (project convention, see the Next.js static +
 * useSearchParams rule). `app/tools/manager-pulse/[handle]/page.tsx` is the one
 * caller and wraps this accordingly.
 *
 * The pure lens helpers (`underLens`, `perTypeUnderLens`, `perTypeSlice`,
 * `defaultLens`, `lensLabel`) are NOT here. They live in `./lens`, which has no
 * "use client" directive, because the report sections that call them are server
 * components. See that file for what went wrong when they lived here.
 *
 * ACCESSIBILITY: a `role="group"` of real buttons, never `aria-current` (this
 * filters content in place, it does not navigate), `aria-pressed` on every
 * option, and a polite live region that announces the new lens and the count it
 * now covers on every change. Every button holds a 44x44 CSS px minimum target.
 */

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { loadLeagueView } from "@/components/league-shell/load-league-view";
import { useFullPageLoad } from "@/components/use-full-page-load";
import type { LeagueLens } from "@/lib/manager-pulse/types";
// The pure helpers live in a module with no "use client" directive, because six
// server components call them and every export of a client module becomes a
// throwing client reference across that boundary. See lens.ts.
import { countFor, lensLabel, type LensCounts } from "./lens";
import { pressedRecently } from "./lens-pressed";

// ---------------------------------------------------------------------------
// The control
// ---------------------------------------------------------------------------

const LENS_OPTIONS: LeagueLens[] = ["all", "dynasty", "redraft"];

const PRESSED_KEY = "ffb:lens-pressed";

export function LensSwitch({ lens, counts }: { lens: LeagueLens; counts: LensCounts }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, setPending] = useFullPageLoad();
  const [announcement, setAnnouncement] = useState("");

  // The fragment focus can give up, or land on a button that React then
  // replaces. An effect only runs on the buttons that stay, so the switch
  // that caused the load takes focus back itself.
  useEffect(() => {
    const stored = window.sessionStorage.getItem(PRESSED_KEY);
    window.sessionStorage.removeItem(PRESSED_KEY);
    if (!pressedRecently(stored, Date.now())) return;
    // A reader who has already moved on keeps their place.
    const active = document.activeElement;
    if (active && active !== document.body) return;
    document.getElementById(`lens-option-${lens}`)?.focus();
  }, [lens]);

  const select = (next: LeagueLens) => {
    if (next === lens || pending) return;
    window.sessionStorage.setItem(PRESSED_KEY, String(Date.now()));

    const params = new URLSearchParams(searchParams.toString());
    // "all" is written out too: with no ?lens= the page applies the report's
    // own default, which can be Dynasty or Redraft.
    params.set("lens", next);

    setPending(true);
    setAnnouncement(`Loading ${lensLabel(next)}`);
    // A full load: a client navigation to the same path was fetched and not shown.
    loadLeagueView(`${pathname}?${params.toString()}`, `lens-option-${next}`);
  };

  return (
    <div>
      <div
        role="group"
        aria-label="Filter this report by league type"
        aria-busy={pending}
        className="inline-flex w-full items-stretch sm:w-auto"
      >
        {LENS_OPTIONS.map((option) => {
          const active = option === lens;
          const count = countFor(option, counts);
          return (
            <button
              key={option}
              id={`lens-option-${option}`}
              type="button"
              aria-pressed={active}
              aria-disabled={pending || undefined}
              onClick={() => select(option)}
              aria-label={`${lensLabel(option)}, ${count} of ${counts.leagueSeasons} league-seasons`}
              className={`ss-seg flex-1 flex-col gap-0.5 aria-disabled:cursor-wait sm:flex-none sm:flex-row sm:gap-1.5 ${
                option === LENS_OPTIONS[0] ? "" : "-ml-0.5"
              }`}
            >
              <span>{lensLabel(option)}</span>
              <span
                className={`ss-fig text-xs ${active ? "text-ground" : "text-ink-subtle"}`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>
      <p role="status" aria-live="polite" className="sr-only">
        {pending ? announcement : ""}
      </p>
    </div>
  );
}
