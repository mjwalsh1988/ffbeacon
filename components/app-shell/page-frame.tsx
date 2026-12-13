"use client";

/**
 * The element around the masthead, the page and the footer. It does one thing:
 * it writes the width tier of the current route as `data-width`, which
 * app/globals.css turns into the width of every `.ss-page` and `.ss-chrome`
 * inside it. That is how the masthead, the breadcrumb and the footer come to
 * share the edges of the page between them without any of them knowing which
 * page it is.
 *
 * A client component only because the tier comes from the pathname (see
 * lib/page-width.ts) and the root layout must not read it on the server. Next
 * still renders it into the first HTML, so the right width is in the first
 * painted frame. Its children are server-rendered and pass straight through.
 */

import { usePathname } from "next/navigation";
import { pageWidthTier } from "@/lib/page-width";

export function PageFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "/";
  return (
    <div data-width={pageWidthTier(pathname)} className="flex min-h-screen flex-col">
      {children}
    </div>
  );
}
