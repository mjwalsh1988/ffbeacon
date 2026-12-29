"use client";

/**
 * Mounted once, for every link and control that loads a page with a fragment
 * naming where focus belongs (see league-shell/load-league-view.ts). It moves
 * focus there and drops the fragment, so no page has to remember to.
 *
 * Only the ids below are acted on. Any other fragment is an ordinary in-page
 * link and is left alone.
 */

import { useEffect } from "react";

const PREFIXES = [
  "activity-filter-",
  "subnav-link-",
  "pos-filter-",
  "lens-option-",
  "trade-mode-",
];

const EXACT = [
  "value-settings",
  "value-settings-drawer",
  "league-section-nav",
  "league-activity-title",
  "final-standings-title",
  "leaderboard-range",
  "start-sit-league",
  "trade-evaluation",
];

/** How long to wait for a target that streams in behind a Suspense boundary. */
export const GIVE_UP_AFTER_MS = 5_000;

/**
 * And how many looks. The observer calls back as a microtask, so if it ever
 * fed itself the timer above would never get to run.
 */
export const MAX_ATTEMPTS = 200;

// What can reveal content. `open` is left out so that opening a disclosure here
// cannot call this back.
const WATCHED: MutationObserverInit = {
  childList: true,
  subtree: true,
  attributes: true,
  attributeFilter: ["hidden", "style", "class"],
};

export function isFocusFragment(id: string): boolean {
  return EXACT.includes(id) || PREFIXES.some((prefix) => id.startsWith(prefix));
}

function findTarget(id: string): HTMLElement | null {
  // The section row: the link that was pressed is the current one now.
  if (id === "league-section-nav") {
    return (
      document.querySelector<HTMLElement>('#league-section-nav [aria-current="page"]') ??
      document.querySelector<HTMLElement>("nav.ss-subnav [aria-current]")
    );
  }
  // The source and format menus live in a panel that is closed on a new page,
  // so focus goes to whatever opens it at this screen size.
  if (id === "value-settings" || id === "value-settings-drawer") {
    const openers = Array.from(
      document.querySelectorAll<HTMLElement>("[data-settings-opener]"),
    ).filter((element) => element.getClientRects().length > 0);
    const wanted = id === "value-settings-drawer" ? "drawer" : "panel";
    return (
      openers.find((element) => element.dataset.settingsOpener === wanted) ??
      openers[0] ??
      null
    );
  }
  return document.getElementById(id);
}

export function FragmentFocus() {
  useEffect(() => {
    let observer: MutationObserver | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const stop = () => {
      observer?.disconnect();
      observer = null;
      if (timer !== null) clearTimeout(timer);
      timer = null;
    };

    const run = () => {
      stop();
      const id = window.location.hash.slice(1);
      if (!isFocusFragment(id)) return;

      let dropped = false;
      let landed: HTMLElement | null = null;

      const drop = () => {
        if (dropped) return;
        dropped = true;
        window.history.replaceState(
          window.history.state,
          "",
          `${window.location.pathname}${window.location.search}`,
        );
      };

      // Streamed content sits in a hidden container before it is revealed, and
      // focus() does nothing there, without saying so.
      const shown = (element: HTMLElement) =>
        element.isConnected && element.getClientRects().length > 0;

      let attempts = 0;

      const attempt = () => {
        const active = document.activeElement;
        const idle = !active || active === document.body;
        if (landed) {
          // A reader who has moved on keeps their place.
          if (!idle && active !== landed) return stop();
          if (shown(landed)) return;
          // It was part of a loading fallback that has been replaced.
          landed = null;
        }
        const element = findTarget(id);
        if (!element) return;
        // Counted only with a target on the page: a streaming page can change
        // hundreds of times before it arrives, and the timer bounds that wait.
        if (++attempts > MAX_ATTEMPTS) {
          stop();
          return drop();
        }
        // The browser may already have focused the element the fragment names.
        // A reader who has tabbed anywhere else keeps their place.
        if (!idle && active.id !== id) {
          if (!shown(element)) return;
          drop();
          return stop();
        }
        // A link inside a closed disclosure cannot take focus.
        // Opened only once the disclosure itself is on the page: inside a hidden
        // container, opening it would reveal nothing.
        const details = element.closest("details");
        if (details && !details.hasAttribute("open") && shown(details)) {
          observer?.disconnect();
          details.setAttribute("open", "");
          observer?.observe(document.body, WATCHED);
        }
        if (!shown(element)) return;
        element.focus();
        if (document.activeElement !== element) return;
        landed = element;
        drop();
      };

      // Watched for the whole wait, even after focus lands: a fallback that was
      // focused can still be swapped for the real content.
      observer = new MutationObserver(attempt);
      observer.observe(document.body, WATCHED);
      timer = setTimeout(() => {
        stop();
        drop();
      }, GIVE_UP_AFTER_MS);
      attempt();
    };

    run();
    window.addEventListener("hashchange", run);
    window.addEventListener("pagehide", stop);
    return () => {
      window.removeEventListener("hashchange", run);
      window.removeEventListener("pagehide", stop);
      stop();
    };
  }, []);

  return null;
}
