"use client";

/**
 * For a league control that changes only the query of the page it is on: the
 * week, the view, the team, the chart axis.
 *
 * A client navigation to the same path fetched the new page and did not show
 * it, so these controls load the page instead (see use-full-page-load.ts). The
 * fragment names the control that was used, and the new page focuses it, so a
 * keyboard or screen reader user stays where they were.
 */

import { createElement, useEffect, useState, type ComponentPropsWithoutRef } from "react";
import { useSearchParams } from "next/navigation";
import { useFullPageLoad } from "@/components/use-full-page-load";
import { leagueHrefWithParams } from "@/lib/league-links";

export function loadLeagueView(href: string, focusId: string): void {
  const withFocus = `${href}#${focusId}`;
  const target = new URL(withFocus, window.location.href);
  if (
    target.pathname === window.location.pathname &&
    target.search === window.location.search
  ) {
    // assign() would only scroll to the fragment here and load nothing.
    window.history.replaceState(window.history.state, "", withFocus);
    window.location.reload();
    return;
  }
  window.location.assign(withFocus);
}

/**
 * The address of this league page with only the control's own params changed
 * (null removes one). Everything else in `search`, ?source= above all, is kept:
 * dropping it would move the reader to their saved source without saying so.
 */
export function leagueViewHref(
  sleeperLeagueId: string,
  rest: string,
  linkUsername: string | null,
  search: string,
  changes: Record<string, string | null>,
): string {
  const params = new URLSearchParams(search);
  for (const [name, value] of Object.entries(changes)) {
    if (value === null) params.delete(name);
    else params.set(name, value);
  }
  if (linkUsername) params.set("username", linkUsername);
  return leagueHrefWithParams(sleeperLeagueId, rest, params);
}

/**
 * The same as a plain anchor, for a server component's links: only the browser
 * side knows the address it is on.
 */
export function LeagueViewLink({
  sleeperLeagueId,
  rest,
  linkUsername,
  changes,
  focusId,
  ...anchor
}: ComponentPropsWithoutRef<"a"> & {
  sleeperLeagueId: string;
  rest: string;
  linkUsername: string | null;
  changes: Record<string, string | null>;
  focusId: string;
}) {
  const search = useSearchParams()?.toString() ?? "";
  const href = leagueViewHref(sleeperLeagueId, rest, linkUsername, search, changes);
  return createElement("a", { ...anchor, href: `${href}#${focusId}` });
}

/** A control's id, and the one to focus when it is missing or disabled. */
export type FocusTargets = Record<string, string | null>;

/**
 * Focuses the control the address's fragment names, once, then drops the
 * fragment so a reload, a copied link or Back does not move focus by surprise.
 * The browser's own fragment handling is not enough: content that streams in
 * behind a Suspense boundary is not there to focus when it runs.
 */
export function useLeagueViewFocus(targets: FocusTargets): void {
  useEffect(() => {
    const id = window.location.hash?.slice(1) ?? "";
    if (!Object.prototype.hasOwnProperty.call(targets, id)) return;
    // These controls can stream in late. A reader who has already tabbed
    // somewhere keeps their place.
    const idle = !document.activeElement || document.activeElement === document.body;
    for (const candidate of idle ? [id, targets[id]] : []) {
      const element = candidate ? document.getElementById(candidate) : null;
      if (!element || (element as HTMLButtonElement).disabled) continue;
      element.focus();
      break;
    }
    window.history.replaceState(
      window.history.state,
      "",
      `${window.location.pathname}${window.location.search}`,
    );
    // Once, on mount: the fragment describes how this page was opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

/** The same for a server component whose links name one target. */
export function LeagueViewFocus({ id }: { id: string }) {
  useLeagueViewFocus({ [id]: null });
  return null;
}

/**
 * What a select is set to before its button is pressed. It follows `shown`, the
 * value on the page, until the reader picks something else, and goes back to it
 * on a page restored by Back.
 *
 * A browser can also restore the select itself on a reload or Back, and React
 * does not correct a select on hydration, so what `selectId` really reads is
 * taken as the pick once, on mount.
 */
export function useLeagueViewChoice<T extends number | null>(
  shown: T,
  selectId: string,
): [T, (value: T) => void] {
  const [picked, setPicked] = useState<{ from: T; value: T } | null>(null);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const read = (document.getElementById(selectId) as HTMLSelectElement | null)?.value;
    if (typeof read !== "string") return;
    const value = (read === "" ? null : Number(read)) as T;
    if (value !== shown) setPicked({ from: shown, value });
    // Once, on mount: only a restored value can differ from what was rendered.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) setPicked(null);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  return [
    picked && picked.from === shown ? picked.value : shown,
    (value: T) => setPicked({ from: shown, value }),
  ];
}

/**
 * `pending` is what was asked for, held while the load runs so a control shows
 * the choice and does not snap back to the old one. It is null when idle,
 * which includes a page restored by Back and a load that never arrived. `targets` are the caller's own
 * controls, for focus on the new page.
 */
export function useLeagueViewLoad<T>(targets: FocusTargets) {
  const [working, setWorking] = useFullPageLoad();
  const [asked, setAsked] = useState<{ value: T; sentence: string } | null>(null);
  useLeagueViewFocus(targets);

  const load = (href: string, focusId: string, value: T, sentence: string) => {
    if (working) return;
    setAsked({ value, sentence });
    setWorking(true);
    loadLeagueView(href, focusId);
  };

  return { working, pending: working ? asked : null, load };
}
