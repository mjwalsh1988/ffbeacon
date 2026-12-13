/**
 * The block every page masthead sits in. It is not a card: no border, no wash,
 * no hairline and no rule. It opens a page, so it is plain ground: the page
 * column above it already gives the room on top (32 px, 48 from lg), and it
 * leaves 32 px before the page content. What follows it starts without a rule
 * of its own, because the space is the separation.
 *
 * PageMasthead is the usual way in, and most pages should use that. This exists
 * for the one masthead that cannot: the player profile puts a headshot beside
 * the identity, which is enough bespoke structure that bending PageMasthead
 * around it would cost more than it saves.
 *
 * Presentational server component.
 */

import type { ReactNode } from "react";

export function MastheadCard({
  labelledBy,
  children,
  className = "",
}: {
  /** Id of the heading inside that names this section. */
  labelledBy: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-labelledby={labelledBy}
      className={`pb-8 ${className}`}
    >
      {children}
    </section>
  );
}

/**
 * The size every masthead title is set at, so the two agree. A short title
 * and one line under it: big enough to announce the page, small enough that a
 * tool's control is still in the first phone screen.
 */
export const MASTHEAD_TITLE_SIZE = "text-[clamp(36px,5vw,60px)]";
