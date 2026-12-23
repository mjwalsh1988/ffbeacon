"use client";

import type { MouseEvent, ReactNode } from "react";
import { loadLeagueView } from "@/components/league-shell/load-league-view";
import { LeagueViewStatus } from "@/components/league-shell/league-view-status";
import { useFullPageLoad } from "@/components/use-full-page-load";

/**
 * The run action as a plain anchor: the address is usually this same page with
 * another query, and a client navigation there was fetched and not shown.
 *
 * After a failed or rate limited run it can be the address already open, where
 * following the link only moves to the fragment. That press loads the page
 * again.
 */
export function RunBarLink({
  href,
  hintId,
  icon,
  label,
}: {
  href: string;
  hintId: string;
  icon?: ReactNode;
  label: string;
}) {
  const [working, setWorking] = useFullPageLoad();

  const onClick = (event: MouseEvent) => {
    // A new tab or window loads the address by itself.
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const [address, focusId] = href.split("#");
    const target = new URL(address, window.location.href);
    if (
      !focusId ||
      target.pathname !== window.location.pathname ||
      target.search !== window.location.search
    ) {
      return;
    }
    event.preventDefault();
    if (working) return;
    setWorking(true);
    loadLeagueView(address, focusId);
  };

  return (
    <>
      <a
        href={href}
        onClick={onClick}
        aria-disabled={working || undefined}
        aria-describedby={hintId}
        className="ss-btn w-full sm:w-auto"
      >
        {icon}
        {label}
      </a>
      <LeagueViewStatus sentence={working ? "Loading the evaluation again" : null} />
    </>
  );
}
