"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LeagueOpenLink } from "@/components/league-open-link";
import {
  CURRENT_LEAGUE_EVENT,
  readCurrentLeagueDetail,
  type CurrentLeagueDetail,
} from "@/lib/cockpit/current-league-event";
import { leagueHref } from "@/lib/league-links";
import { TRADE_LINE_LINK_TEXT, type LeagueBarView } from "@/lib/cockpit/league-bar";

/**
 * The league bar's markup (CK-T140): "Working in", the league as a link, an
 * optional extra link, and "Switch league".
 *
 * Ordinary text and links. It is not a live region and has no role: changing
 * league is a navigation, and the page load announces it. It adds no heading.
 * Each link is at least 44 px tall and 44 px wide (a league can be named with
 * one letter), and a long league name wraps so the strip
 * never scrolls sideways on a phone.
 *
 * A client component for one reason: when the member picks another league
 * inside a tool, the tool sends CURRENT_LEAGUE_EVENT and the strip names that
 * league at once (owner rule 2026-12-21). The extra link and the trade line
 * were built for the league the page loaded with, so they are dropped then.
 * The tool that made the pick announces it; the strip stays ordinary text.
 */
const LINK = "ss-link inline-flex min-h-11 min-w-11 items-center [overflow-wrap:anywhere]";

export function LeagueBarStrip({ view: loaded }: { view: LeagueBarView }) {
  const [picked, setPicked] = useState<CurrentLeagueDetail | null>(null);
  useEffect(() => {
    const onPick = (event: Event) => {
      const detail = readCurrentLeagueDetail(event);
      if (detail) setPicked(detail);
    };
    window.addEventListener(CURRENT_LEAGUE_EVENT, onPick);
    return () => window.removeEventListener(CURRENT_LEAGUE_EVENT, onPick);
  }, []);
  const view: LeagueBarView = picked
    ? {
        ...loaded,
        leagueName: picked.leagueName,
        leagueHref: leagueHref(picked.sleeperLeagueId, "", null),
        action: null,
        tradeLine: undefined,
      }
    : loaded;
  return (
    <div className="ss-rule-row flex flex-wrap items-center gap-x-6 gap-y-1 py-2">
      <p className="min-w-0 max-w-full text-base text-ink">
        <span className="ss-kicker block">Working in</span>{" "}
        <LeagueOpenLink href={view.leagueHref} className={LINK}>
          {view.leagueName}
        </LeagueOpenLink>
      </p>
      {view.action &&
        (view.action.fullNavigation ? (
          // A plain anchor on purpose: the page asked for a full load, so the
          // browser fetches the address and focuses the fragment itself.
          <a href={view.action.href} className={`${LINK} min-w-0 max-w-full text-base text-ink`}>
            {view.action.label}
          </a>
        ) : (
          <Link href={view.action.href} className={`${LINK} min-w-0 max-w-full text-base text-ink`}>
            {view.action.label}
          </Link>
        ))}
      <Link href={view.switchHref} className={`${LINK} text-base text-ink`}>
        Switch league
      </Link>
      {view.tradeLine && (
        // Ordinary text with one link. Not a live region.
        <p className="basis-full text-base text-ink">
          In {view.tradeLine.leagueName}?{" "}
          <LeagueOpenLink href={view.tradeLine.href} className={LINK}>
            {TRADE_LINE_LINK_TEXT}
          </LeagueOpenLink>
          .
        </p>
      )}
    </div>
  );
}
