/**
 * The frame a published guide renders inside.
 *
 * Under the title block, a 3 px rule opens a two column layout: the numbered
 * contents list at the left, the article in a single reading column at most
 * 780 px wide. A line of body copy across a dashboard is unreadable, so the
 * article keeps that measure and the space beside it is space.
 *
 * Below lg the contents list leads the article instead, which is where a
 * contents list belongs on a phone. There is one copy of it either way: the same
 * node moves, so no anchor id is ever in the document twice. DOM order puts it
 * first at both sizes, so a keyboard reaches it before the prose, the way a
 * contents page comes before a chapter.
 *
 * From lg the list follows you down the page, capped at the viewport and
 * scrolling inside itself. The masthead is not sticky, so it sticks to the top.
 *
 * Presentational server component.
 */

import type { ReactNode } from "react";
import { PageBody } from "@/components/app-shell/page-body";

export function GuideShell({
  toc,
  children,
}: {
  /** The contents list, plus whatever else the guide steers with. */
  toc: ReactNode;
  children: ReactNode;
}) {
  return (
    <PageBody>
      <div className="grid gap-8 border-t-[3px] border-line pt-5 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)] lg:gap-16">
        <aside
          aria-label="Guide contents"
          // Focusable so the scroll inside it is reachable from the keyboard.
          tabIndex={0}
          className="ss-scroll min-w-0 space-y-6 lg:sticky lg:top-0 lg:max-h-[100dvh] lg:self-start lg:overflow-y-auto lg:pb-4 lg:pr-1"
        >
          {toc}
        </aside>

        <div className="min-w-0 max-w-[780px]">{children}</div>
      </div>
    </PageBody>
  );
}
