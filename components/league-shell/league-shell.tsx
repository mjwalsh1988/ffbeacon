/**
 * LeagueShell: the frame every League Pulse deep-view surface renders inside,
 * once a league has been picked.
 *
 * The navigation is not here. The league's five sections go into the site rail
 * through LeagueRailSections, opened to their own level, so a league gets a
 * sidebar without the site growing a second one and every site section stays
 * one Back press away.
 *
 * Composition, top to bottom:
 *   1. Top bar: breadcrumb on the left, the shared action cluster on the right.
 *      League Pulse draws its own trail rather than taking the site-wide bar,
 *      because it needs the league's real name where the URL only has a Sleeper
 *      id, and because the action cluster belongs beside it.
 *   2. Masthead: the league name and its context, identical on every section.
 *   3. `children`: whatever that section renders.
 *
 * Server component. LeagueRailSections is the only client code it renders, and
 * it paints nothing.
 */

import { Suspense, type ReactNode } from "react";
import { LeagueBreadcrumb, type LeagueCrumb } from "@/components/league-breadcrumb";
import { LeagueHeaderActions } from "@/components/league-header-actions";
import { BookmarkToggleSlot } from "@/components/bookmarks/bookmark-slots";
import { RememberLeagueSlot } from "@/components/cockpit/remember-league-slot";
import type { SwitcherLeague } from "@/components/league-switcher";
import type { SleeperViewer } from "@/lib/sleeper-handle/types";
import { LeaguePlusSlot } from "@/components/membership/league-plus-slot";
import { MastheadTeamSlot } from "./masthead-team-slot";
import { LeagueRailSections } from "./league-rail-sections";
import { LeagueMasthead, type LeagueMastheadProps } from "./league-masthead";
import { LeagueSectionNav } from "./league-section-nav";
import type { DraftJobLeague, DraftJobState } from "./draft-job";
import { leagueNavItem, type LeagueTabId } from "./nav-items";
import { readDraftJobState } from "./read-draft-job";
import { readPlusMark } from "./read-plus-mark";
import { MockLeagueEntry } from "./mock-league-entry";
import { readMockLeague } from "./read-mock-league";
import { readPlayoffBracket } from "./read-playoff-bracket";
import { loadSiteLayout } from "@/lib/site-layout/settings";
import { leagueReaderSignedIn } from "@/lib/league-reader";

/** The league jobs switch, whether the reader is signed out, and where the
 *  league's Draft page is linked from. A failed read means the flat menu, never
 *  a thrown page. */
async function readJobsState(
  draftLeague: DraftJobLeague | undefined,
): Promise<{ jobs: boolean; guest: boolean; draft: DraftJobState }> {
  try {
    const [layout, signedIn] = await Promise.all([loadSiteLayout(), leagueReaderSignedIn()]);
    return {
      jobs: layout.cockpit.leagueJobs === true,
      guest: !signedIn,
      draft: await readDraftJobState(layout.cockpit, draftLeague),
    };
  } catch {
    return { jobs: false, guest: false, draft: "none" };
  }
}

export async function LeagueShell({
  sleeperLeagueId,
  activeTab,
  activeSection,
  viewer,
  homeHref,
  crumbs,
  copyHref,
  copyAriaLabel,
  otherLeagues,
  masthead,
  alert,
  offerRosterId = null,
  noOffer = false,
  children,
}: {
  sleeperLeagueId: string;
  activeTab: LeagueTabId;
  /** The section the page shows when it is not the one the flat menu
   *  highlights (Build a trade is a mode of the Trade Ideas page). Read only
   *  by the section row, which is painted only with the league jobs switch on. */
  activeSection?: LeagueTabId;
  /** Who this page is acting for: the ?username= handle when there is one,
   *  otherwise the reader's saved handle. Every link built below carries the
   *  handle only when the reader arrived on one. */
  viewer: SleeperViewer | null;
  /** Back-link for the League Pulse crumb. Carries the handle only for a
   *  ?username= reader; /tools/league-pulse resolves a saved one itself. */
  homeHref: string;
  crumbs: LeagueCrumb[];
  /** Null on a page only its reader can open: no Copy link button is drawn. */
  copyHref: string | null;
  copyAriaLabel: string;
  otherLeagues: SwitcherLeague[];
  masthead: LeagueMastheadProps;
  /** A page-level alert rendered above the masthead (a failed refresh, say). */
  alert?: ReactNode;
  /** The one team the page is about, for the team review note. */
  offerRosterId?: number | null;
  /** A page that sells nothing although its tab does (one matchup). */
  noOffer?: boolean;
  children: ReactNode;
}) {
  const [{ jobs, guest, draft }, plus, mockLeague] = await Promise.all([
    readJobsState(masthead.draftLeague),
    readPlusMark(),
    readMockLeague(masthead.teamSlotLeague?.leagueType),
  ]);
  // Only the job navigation carries the bracket entry.
  const playoffBracket = jobs && (await readPlayoffBracket(masthead.bracketLeague)) === true;
  // A ?view=bracket address with no entry to mark stays under Matchups.
  const section =
    activeSection === "bracket" && !playoffBracket ? activeTab : (activeSection ?? activeTab);
  return (
    <main id="main" className="w-full">
      {/* The league's five sections go into the site rail, opened, rather than
          into a second rail of their own. */}
      <LeagueRailSections
        plusMark={plus.mark}
        paywallOn={plus.paywallOn}
        sleeperLeagueId={sleeperLeagueId}
        leagueName={masthead.leagueName}
        activeTab={activeTab}
        viewer={viewer}
        jobs={jobs}
        guest={guest}
        draft={draft}
        playoffBracket={playoffBracket}
        currentSection={section === "bracket" ? section : undefined}
      />
      {/* Remembers this league as the member's current one (cockpit spec,
          CK-T104). Only for a reader on their own saved handle; the slot checks
          the switch and the stored rosters, paints nothing and holds nothing. */}
      {viewer?.source === "saved" && (
        <Suspense fallback={null}>
          <RememberLeagueSlot sleeperLeagueId={sleeperLeagueId} viewer={viewer} />
        </Suspense>
      )}
      <div className="w-full">
        <div className="min-w-0 flex-1">
          <div className="ss-page pt-2">
            <LeagueBreadcrumb homeHref={homeHref} crumbs={crumbs} />
          </div>

          <div className="ss-page pb-24 pt-6 lg:pt-8">
            {alert}
            <LeagueMasthead
              {...masthead}
              mockEntry={mockLeague ? <MockLeagueEntry sleeperLeagueId={sleeperLeagueId} /> : undefined}
              team={
                jobs ? (
                  <Suspense fallback={null}>
                    <MastheadTeamSlot
                      sleeperLeagueId={sleeperLeagueId}
                      viewer={viewer}
                      league={masthead.teamSlotLeague}
                    />
                  </Suspense>
                ) : undefined
              }
              actions={
                <>
                  <LeagueHeaderActions
                    copyHref={copyHref}
                    copyAriaLabel={copyAriaLabel}
                    otherLeagues={otherLeagues}
                    viewer={viewer}
                    phaseLinks={jobs}
                    draft={draft}
                  />
                  {/* The save button: League Pulse draws its own breadcrumb, so
                      the shared bar that carries it is not painted here. The
                      label is written out because the URL holds a Sleeper id. */}
                  {/* On a phone it is a square the height of the row it ends;
                      `contents` adds no box when the slot draws nothing. */}
                  <div className="contents max-sm:[&_button]:my-0 max-sm:[&_button]:h-12 max-sm:[&_button]:w-12">
                    <Suspense fallback={null}>
                      <BookmarkToggleSlot
                        pageLabel={`${masthead.leagueName}: ${sectionLabel(activeTab)}`}
                      />
                    </Suspense>
                  </div>
                </>
              }
            />
            {/* The sections of the current job. The jobs themselves are in the
                sidebar from lg and in the phone's bottom bar below it; this row
                is where a phone links a job's sections outside the menu. */}
            {jobs && (
              <LeagueSectionNav
                sleeperLeagueId={sleeperLeagueId}
                currentSection={section}
                playoffBracket={playoffBracket}
                viewer={viewer}
                draft={draft}
              />
            )}
            <div className="mt-8">{children}</div>
            {/* The one membership or review ad, after the page's content. */}
            {!noOffer && (
              <Suspense fallback={null}>
                <LeaguePlusSlot
                  tab={activeTab}
                  sleeperLeagueId={sleeperLeagueId}
                  viewer={viewer}
                  rosterId={offerRosterId}
                />
              </Suspense>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

/** The written name of a league section, for a bookmark's default label. */
function sectionLabel(tabId: LeagueTabId): string {
  return leagueNavItem(tabId)?.label ?? "League";
}
