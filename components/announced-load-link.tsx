"use client";

/**
 * A plain anchor for a link that changes only the query of the page it is on,
 * which a client navigation fetched and did not show. The load is said aloud,
 * and the fragment names the control to focus on the new page
 * (components/fragment-focus.tsx).
 */

import type { ComponentPropsWithoutRef, MouseEvent } from "react";
import { useFullPageLoad } from "@/components/use-full-page-load";

export function AnnouncedLoadLink({
  href,
  focusId,
  message,
  children,
  ...anchor
}: Omit<ComponentPropsWithoutRef<"a">, "href" | "onClick"> & {
  href: string;
  focusId: string;
  message: string;
}) {
  const [working, setWorking] = useFullPageLoad();

  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    // A new tab or window leaves this page where it is.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    // The page already shown loads nothing: the browser only moves to the target.
    const target = new URL(href, window.location.href);
    if (
      target.pathname === window.location.pathname &&
      target.search === window.location.search
    ) {
      return;
    }
    setWorking(true);
  };

  return (
    <>
      <a {...anchor} href={`${href}#${focusId}`} onClick={onClick}>
        {children}
      </a>
      <span aria-live="polite" className="sr-only">
        {working ? message : ""}
      </span>
    </>
  );
}
