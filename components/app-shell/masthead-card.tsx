/**
 * The block every page masthead sits in. It is not a card: no border, no wash,
 * no hairline. It opens a page, so it is plain ground with compact vertical
 * padding (about 28 px above, 22 px below) so a tool's control stays inside the
 * first phone screen. The page content under it starts with its own 3 px rule.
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
      className={`pb-[22px] pt-7 ${className}`}
    >
      {children}
    </section>
  );
}

/** The size every masthead title is set at, so the two agree. */
export const MASTHEAD_TITLE_SIZE = "text-[clamp(44px,6vw,84px)]";
