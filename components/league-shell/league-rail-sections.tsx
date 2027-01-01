"use client";

/**
 * Puts a league's five sections into the site navigation rail, plus the one
 * action that belongs beside them.
 *
 * Once you are inside a league, those five sections are the navigation you
 * actually want, so they go to the top of the rail as a "This league" entry
 * that is already opened to its second level. Every site section is still one
 * Back press away, which is what a second, league-only rail could never offer.
 *
 * REFRESH IS A ROW HERE, not a button in the header. It is an occasional
 * maintenance action rather than something you reach for while reading a
 * league, and in the header it was the control that pushed the action row onto
 * a second line on a phone. It switches something in place rather than
 * navigating, which is what `onSelect` is for; see lib/nav-types.ts.
 *
 * Refresh is deliberately open to everyone, guests included, and the server
 * protects it with a shared per-league cooldown rather than an auth check (see
 * lib/use-league-refresh.ts and the CI guard in
 * lib/security/league-refresh-public.test.ts). Nothing here gates it.
 *
 * Renders a live region and nothing else. The rail reads the registration from
 * context; see components/app-shell/rail-sections.tsx.
 */

import { useMemo } from "react";
import type { Route } from "next";
import type { NavNode, NavPlusMark } from "@/lib/nav-types";
import type { NavIconName } from "@/components/app-shell/nav-icons";
import { RegisterRailSections } from "@/components/app-shell/rail-sections";
import { useLeagueRefresh } from "@/lib/use-league-refresh";
import type { SleeperViewer } from "@/lib/sleeper-handle/types";
import { LEAGUE_NAV_ITEMS, leagueNavItem, leagueTabHref, type LeagueTabId } from "./nav-items";
import type { DraftJobState } from "./draft-job";
import {
  LEAGUE_RAIL_SECTION_ID,
  jobForTab,
  jobLinkLabel,
  jobSections,
  leagueJobRowId,
  leagueJobsFor,
} from "./jobs";

/** One row of the league menu. A job with more than one section carries its
 *  sections as `children`: the pop-out beside the row on a wide screen and the
 *  third level of the phone menu. */
export type LeagueRailRow = {
  id: string;
  label: string;
  href: Route;
  hint: string;
  icon: NavIconName;
  children?: { id: string; label: string; href: Route; hint: string; icon: NavIconName }[];
  mark?: NavPlusMark;
};

/** The menu row id of a section inside its job. */
export function leagueSectionRowId(tabId: LeagueTabId): string {
  return `league-section-${tabId}`;
}

/** The league's rows in the rail, before the Refresh row. With the league jobs
 *  switch off this is the flat list of sections the menu has always had. With
 *  it on, it is the five jobs (CK-T203), plus Draft when `draft` is "job"
 *  (CK-T306), and a guest sees "free account" in the label of a job that opens
 *  on a page needing one. Pure, so a node test can call it. */
export function leagueRailRows({
  sleeperLeagueId,
  viewer,
  jobs,
  guest,
  draft = "none",
  plusMark,
  paywallOn = false,
  playoffBracket = false,
}: {
  sleeperLeagueId: string;
  viewer: SleeperViewer | null;
  jobs: boolean;
  guest: boolean;
  draft?: DraftJobState;
  plusMark?: NavPlusMark;
  paywallOn?: boolean;
  playoffBracket?: boolean;
}): LeagueRailRow[] {
  if (!jobs) {
    return LEAGUE_NAV_ITEMS.map((item) => ({
      id: `league-${item.id}`,
      label: item.label,
      href: leagueTabHref(sleeperLeagueId, item.id, viewer) as Route,
      hint: item.hint,
      icon: item.icon,
      ...(item.id === "blueprint" && plusMark ? { mark: plusMark } : {}),
    }));
  }
  return leagueJobsFor(draft).map((job) => ({
    id: leagueJobRowId(job.id),
    label: jobLinkLabel(job, guest, paywallOn),
    ...(job.id === "team" && plusMark ? { mark: plusMark } : {}),
    href: leagueTabHref(sleeperLeagueId, job.defaultSection, viewer) as Route,
    hint: job.hint,
    icon: job.icon,
    ...(job.sections.length > 1
      ? {
          children: jobSections(job, playoffBracket).map((id) => {
            const item = leagueNavItem(id);
            return {
              id: leagueSectionRowId(id),
              label: item.label,
              href: leagueTabHref(sleeperLeagueId, id, viewer) as Route,
              hint: item.hint,
              icon: item.icon,
            };
          }),
        }
      : {}),
  }));
}

/** The id of the active row for the page's section. The flat list has no Draft
 *  row, so there the Draft page marks Overview. */
export function leagueRailActiveChildId(
  activeTab: LeagueTabId,
  jobs: boolean,
  draft: DraftJobState = "none",
): string {
  if (jobs) return leagueJobRowId(jobForTab(activeTab, draft));
  return `league-${activeTab === "draft" ? "overview" : activeTab}`;
}

export function LeagueRailSections({
  sleeperLeagueId,
  leagueName,
  activeTab,
  viewer,
  jobs = false,
  guest = false,
  draft = "none",
  plusMark,
  paywallOn = false,
  playoffBracket = false,
  currentSection,
}: {
  sleeperLeagueId: string;
  leagueName: string;
  activeTab: LeagueTabId;
  /** Who this page is acting for. leagueTabHref carries the handle into the
   *  row hrefs only when the reader arrived on a ?username= link. */
  viewer: SleeperViewer | null;
  /** The league jobs switch (layout.cockpit.leagueJobs). Off: the flat list of
   *  sections. On: the five jobs. */
  jobs?: boolean;
  /** The reader is signed out. Only changes the job labels. */
  guest?: boolean;
  /** Where this league's Draft page is linked from. Read only with `jobs` on. */
  draft?: DraftJobState;
  /** Game Plan's Beacon Plus mark, when it carries one. */
  plusMark?: NavPlusMark;
  /** The Game Plan paywall date has arrived. */
  paywallOn?: boolean;
  /** Whether this league has a playoff bracket to show. */
  playoffBracket?: boolean;
  /** The section marked inside the job, when it is not `activeTab`. */
  currentSection?: LeagueTabId;
}) {
  const { refresh, pending, status, announcement } = useLeagueRefresh(sleeperLeagueId);

  // The row says what happened to the last attempt, because a rail row has
  // nowhere to put an error message of its own. The live region below carries
  // the same thing for a screen reader.
  const refreshHint = pending
    ? "Pulling the latest from Sleeper"
    : status.kind === "error"
      ? status.message
      : status.kind === "success"
        ? "Up to date"
        : "Get the latest rosters and moves";

  const sections = useMemo<NavNode[]>(
    () => [
      {
        id: LEAGUE_RAIL_SECTION_ID,
        label: leagueName,
        // No href, and so no index row above the children. Overview is already
        // the first child; carrying an href here rendered a "League overview"
        // row directly above an "Overview" row, both pointing at the same page.
        hint: "Everything about this league",
        icon: "radio",
        children: [
          ...leagueRailRows({
            sleeperLeagueId,
            viewer,
            jobs,
            guest,
            draft,
            plusMark,
            paywallOn,
            playoffBracket,
          }),
          {
            id: "league-refresh",
            label: pending ? "Refreshing" : "Refresh from Sleeper",
            hint: refreshHint,
            icon: "refresh" as const,
            onSelect: refresh,
          },
        ],
      },
    ],
    [sleeperLeagueId, leagueName, viewer, jobs, guest, draft, plusMark, paywallOn, playoffBracket, pending, refreshHint, refresh],
  );

  return (
    <>
      <RegisterRailSections
        sections={sections}
        openId={LEAGUE_RAIL_SECTION_ID}
        active={{
          sectionId: LEAGUE_RAIL_SECTION_ID,
          childId: leagueRailActiveChildId(activeTab, jobs, draft),
          grandchildId: jobs ? leagueSectionRowId(currentSection ?? activeTab) : null,
        }}
      />
      <p className="sr-only" aria-live="polite" role="status">
        {announcement}
      </p>
    </>
  );
}
