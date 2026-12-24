"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { TradeFinder } from "@/components/trade-finder";

type FinderProps = ComponentProps<typeof TradeFinder>;

/**
 * The suggestion browser, kept on screen when a refresh cannot rebuild it.
 *
 * Saving a choice refreshes the page, and that refresh can be refused by the
 * rate limit or fail to read the league. The page then has no props to send, so
 * this holds the last good ones: the browser stays mounted with the reader's
 * filters, open tab and focus. A first load that is refused has nothing to keep
 * and shows `refused` in its place.
 *
 * The note is not a live region. The choices panel speaks the result of the
 * refresh, and a second region would say it twice.
 */
export function KeptTradeFinder({
  finder,
  refused,
  standardPlan,
}: {
  /** What the browser needs, or null when this load could not produce it. */
  finder: FinderProps | null;
  /** Shown when there is no earlier list to keep. */
  refused?: ReactNode;
  /** The view this load asked for, so a Search answers the address on screen. */
  standardPlan: boolean;
}) {
  const [last, setLast] = useState(finder);
  if (finder && finder !== last) setLast(finder);

  const shown = finder ?? last;
  if (!shown) return <>{refused}</>;
  return (
    <>
      {finder ? null : (
        <p className="mb-4 border-y border-line-soft py-3 text-sm leading-relaxed text-ink">
          The list could not be refreshed. These are the trades you had before, so a choice you just
          saved is not in them. Your filters are still set. Wait a minute, then press Search.
        </p>
      )}
      <TradeFinder
        {...shown}
        standardPlan={standardPlan}
        // The saved choices it speaks of may have changed since.
        choicesNote={finder ? shown.choicesNote : null}
      />
    </>
  );
}
