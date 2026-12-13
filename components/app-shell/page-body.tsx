/**
 * PageBody: the column a page's content sits in. It is `.ss-page` with the
 * page's vertical room, so every page has the same side padding, the same left
 * edge as the masthead, breadcrumb and footer, and the same distance below the
 * breadcrumb.
 *
 * THE WIDTH IS NOT CHOSEN HERE. Every route belongs to one of three tiers
 * (reading 780 px, standard 1200 px, wide 1440 px), decided from the pathname
 * in lib/page-width.ts and applied by app/globals.css. A page that set its own
 * number is how the site came to have a different width on every page.
 *
 * The `width` prop is accepted so older callers keep compiling, and it does
 * nothing. Do not pass it in new code.
 *
 * `flush` drops the bottom padding, for the pages that close this column right
 * after the masthead and follow it with a block that brings its own top
 * padding. Without it the two stack and that page gets roughly double the gap
 * every other page has.
 */

import type { ReactNode } from "react";

export function PageBody({
  children,
  width: _width,
  flush = false,
  className = "",
}: {
  children: ReactNode;
  /** Ignored. The tier comes from the route; see lib/page-width.ts. */
  width?: "wide" | "reading" | "tool" | "board";
  flush?: boolean;
  className?: string;
}) {
  void _width;
  return (
    <div className={`ss-page pt-8 lg:pt-12 ${flush ? "" : "pb-24"} ${className}`}>
      {children}
    </div>
  );
}
