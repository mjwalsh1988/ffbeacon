/**
 * The frame a published guide renders inside.
 *
 * The page column is the reading tier (780 px, set by lib/page-width.ts) and
 * sits beside the site's own section sub menu, which lists the guides. Inside
 * it the numbered contents list leads the article in one column, so a
 * keyboard reaches it before the prose, the way a contents page comes before a
 * chapter. It is not sticky: the sticky guide list is the section sub menu.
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
      <div className="min-w-0">
        <aside
          aria-label="Guide contents"
          // Focusable so the scroll inside it is reachable from the keyboard.
          tabIndex={0}
          className="ss-scroll min-w-0 space-y-6"
        >
          {toc}
        </aside>

        <div className="mt-12 min-w-0 md:mt-16">{children}</div>
      </div>
    </PageBody>
  );
}
