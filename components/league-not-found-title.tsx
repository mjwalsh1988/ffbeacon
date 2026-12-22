"use client";

import { useLayoutEffect } from "react";

/**
 * Names the tab after the not-found body. A league section page titles itself
 * from the stored row ("Lineups" when we hold none), and when its sync then
 * fails the body is app/leagues/[league_id]/not-found.tsx while that title
 * stays. The metadata cannot know the outcome without syncing, so the not-found
 * body sets the title. The observer holds it if the page's own metadata streams
 * in afterwards.
 *
 * A title that already says what is missing ("Team not found", "Matchup not
 * found") is left alone. The observer is dropped in the layout phase, before the
 * next page can write its title.
 */
export function LeagueNotFoundTitle() {
  useLayoutEffect(() => {
    let live = true;
    const title = "League not found | FF Beacon";
    const apply = () => {
      if (!live || /^(Team|Matchup) not found/.test(document.title)) return;
      if (document.title !== title) document.title = title;
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => {
      live = false;
      observer.disconnect();
    };
  }, []);
  return null;
}
