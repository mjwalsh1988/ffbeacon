"use client";

import { IdpLeagueTag } from "@/components/idp-league-tag";
import { leagueHasIdp } from "@/lib/league-format-tags";
import { X, Users, CalendarDays, Trophy, ArrowRight } from "lucide-react";
import { LeagueOpenLink } from "@/components/league-open-link";
import { leagueOpenHref } from "@/lib/league-links";
import { draftRowHref } from "./draft-row-href";
import { LeagueLogo } from "@/components/league-logo";
import type { SleeperLeague } from "@/lib/sleeper";
import type { LeagueTeamStatusSummary } from "@/lib/league-team-status-data";
import { SlideUpDialog } from "@/components/slide-up-dialog";
import {
  TeamStatusBadge,
  TeamStatusPending,
} from "@/components/team-status-badge";
import { TeamStandingFigure } from "@/components/team-standing-figure";
import { TeamStandingState } from "@/components/team-standing-state";
import {
  shownStandingState,
  standingStateLabel,
  standingStateOffersSync,
  standingStateReason,
} from "@/lib/league-standing-state";
import { LeagueSyncButton } from "@/components/league-sync-button";
import { LeagueProfileToggles } from "@/components/league-profile-toggles";
import { BookmarkLeagueButton } from "@/components/bookmarks/bookmark-league-button";

/**
 * The Featured / Shown pair, when the surface that opened this sheet has them.
 *
 * Dashboard only. The public tool has no profile to put a league on, so it
 * passes nothing and the section does not render.
 */
export type LeagueProfileControls = {
  isFeatured: boolean;
  isShown: boolean;
  onSetFeatured: (next: boolean) => void;
  onToggleShown: (next: boolean) => void;
};

/**
 * Slide-up modal showing the deep details for a single Sleeper league,
 * teams, season, status, where this user's own team stands, and the action
 * button that syncs the league into our DB and opens its deep view.
 */
export function LeagueDetailSheet({
  league,
  open,
  onClose,
  sleeperUsername,
  phaseLinks = false,
  draftJob = false,
  statusDisplay,
  statusTone,
  summary,
  standingsFailed = false,
  sourceSlug,
  profile,
}: {
  league: SleeperLeague;
  open: boolean;
  onClose: () => void;
  /** Forwarded to the Open League server action so the deep view can
   * default its team-filter chip bar to the user's roster. */
  sleeperUsername: string | null;
  /** Cockpit home with the league jobs switch on: Open goes to the section
   * for the time of year. Absent or false leaves the link unchanged. */
  phaseLinks?: boolean;
  /** This league's Open link goes to Draft (cockpit home only). */
  draftJob?: boolean;
  /** Human-readable status string (e.g. "In season"). */
  statusDisplay: string;
  /** Tailwind classes for the status badge background + text. */
  statusTone: string;
  /** This user's own standing in the league, tag plus the numbers behind it.
   * Null when the league has never been pulsed, or the read failed. */
  summary: LeagueTeamStatusSummary | null;
  /** The standings read failed, so a missing summary is not "never synced". */
  standingsFailed?: boolean;
  /** Active value source, so the FF Beacon mark only appears next to FF
   * Beacon's own values. */
  sourceSlug: string | null;
  /** Dashboard only. Omitted on the public tool, where there is no profile. */
  profile?: LeagueProfileControls;
}) {
  const teamStatus = summary?.status ?? null;
  // Set for a league with no tag that is not simply unsynced.
  const standingState = shownStandingState(summary, standingsFailed, league.status);
  // Whether the link below is a first calculation.
  const calculated =
    teamStatus !== null ||
    (standingState !== null && standingState.kind !== "not-calculated");
  // Plain link to the deep view so the branded loading boundary shows
  // instantly on click; the deep-view page runs the sync under the loader.
  // ?name= gives the deep view a correct <title> on first open, before the
  // league row is synced (the DB name takes precedence once it exists).
  // Always the Overview, whether or not the league has been pulsed before:
  // the front door, not a sub-page of a league nobody has opened yet.
  const href = phaseLinks
    ? draftRowHref(league, sleeperUsername, true, draftJob)
    : leagueOpenHref(league.league_id, league.name, sleeperUsername);
  // With both on, the link above goes to the league draft room, not the deep view.
  const draftRoom = phaseLinks && draftJob;

  return (
    <SlideUpDialog
      open={open}
      onClose={onClose}
      label={`${league.name} details`}
      showClose={false}
    >
      <div className="flex h-full flex-col">
        {/* Header, name + close. The close button is the first focusable
            element so screen reader users can dismiss without tab-trawling. */}
        <div className="flex items-start justify-between gap-3 border-b border-line-soft p-6">
          {/* The same logo the reader tapped on the list, so the sheet is
              visibly the thing they opened. Decorative: the name is right
              beside it as the heading. */}
          <span className="mt-1 shrink-0">
            <LeagueLogo avatarId={league.avatar} name={league.name} size={48} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">
              League details
            </p>
            <h2 className="mt-1 truncate text-lg font-semibold text-ink sm:text-xl">
              {league.name}
            </h2>
            <div className="mt-2 inline-flex items-center gap-2">
              <span
                className={`inline-flex items-center px-2.5 py-1 text-xs font-semibold ${statusTone}`}
              >
                {statusDisplay}
              </span>
              <span className="text-xs text-ink-subtle">
                {league.season}, {league.total_rosters} teams
              </span>
              {leagueHasIdp(league.roster_positions) && <IdpLeagueTag />}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close league details"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center border border-line text-ink hover:bg-wash"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable body, stays inside the sheet so the header and
            footer remain visible on small viewports. */}
        <div className="ss-scroll min-h-0 flex-1 overflow-y-auto p-6">
          {/* First in the body, above the facts, because it is the only thing
              here you can change. The facts below are read-only. This is also
              the ONLY place these two controls exist on a phone: the desktop
              table stacks them in the League cell, and a card small enough to
              scan one-handed has no room for them. */}
          {profile && (
            <section aria-labelledby="profile-heading" className="mb-6">
              <h3
                id="profile-heading"
                className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-subtle"
              >
                On your profile
              </h3>
              <div className="mt-3 border border-line bg-ground/60 p-3">
                <LeagueProfileToggles
                  variant="list"
                  leagueName={league.name}
                  isFeatured={profile.isFeatured}
                  isShown={profile.isShown}
                  onSetFeatured={profile.onSetFeatured}
                  onToggleShown={profile.onToggleShown}
                />
              </div>
            </section>
          )}

          <dl className="grid grid-cols-3 gap-3">
            <FactCard
              icon={Users}
              label="Teams"
              value={String(league.total_rosters)}
            />
            <FactCard
              icon={CalendarDays}
              label="Season"
              value={league.season}
            />
            <FactCard icon={Trophy} label="Status" value={statusDisplay} />
          </dl>

          <section aria-labelledby="standing-heading" className="mt-6">
            <h3
              id="standing-heading"
              className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-subtle"
            >
              Your team
            </h3>
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {standingState ? (
                // The sentence is printed under it, so the badge carries no reason.
                <>
                  <TeamStandingState label={standingStateLabel(standingState)} />
                  {standingStateOffersSync(standingState) && (
                    <LeagueSyncButton
                      sleeperLeagueId={league.league_id}
                      leagueName={league.name}
                    />
                  )}
                </>
              ) : teamStatus && summary ? (
                <>
                  <TeamStatusBadge status={teamStatus} />
                  <TeamStandingFigure
                    statusKey={teamStatus.key}
                    projectedSeed={summary.projectedSeed}
                    rankedTeamCount={summary.rankedTeamCount}
                    valueRank={summary.valueRank}
                    totalValue={summary.totalValue}
                    valueIsExact={summary.valueIsExact}
                    leagueTeamCount={league.total_rosters}
                    sourceSlug={sourceSlug}
                  />
                </>
              ) : (
                <>
                  <TeamStatusPending />
                  {/* Same button and same queue as the row behind this sheet:
                      syncing from here still holds the reader's one slot. */}
                  <LeagueSyncButton
                    sleeperLeagueId={league.league_id}
                    leagueName={league.name}
                  />
                </>
              )}
            </div>
            <p className="mt-3 text-sm leading-relaxed text-ink-muted">
              {standingState
                ? standingStateReason(standingState)
                : teamStatus
                ? teamStatus.reason
                : "We have never loaded this league, so there is nothing to compare your roster against yet. Sync it here, or open it, and Power Pulse calculates."}
            </p>
          </section>
        </div>

        {/* Footer action, primary CTA stays visible without scrolling.
            Full width and on its own line. This sheet only ever opens on a
            phone, where a button sharing a row with its own explanation ends up
            narrow, right-aligned, and awkward to hit one-handed. The helper text
            sits above it instead. */}
        <div className="border-t border-line-soft bg-ground p-6">
          <p className="text-xs text-ink-muted">
            {draftRoom
              ? "Opens this league's draft room."
              : calculated
              ? "Opens the deep view, including rosters, transactions, and power rankings."
              : "Opens the deep view and calculates this league for the first time."}
          </p>
          <LeagueOpenLink
            sleeperLeagueId={league.league_id}
            href={href}
            ariaLabel={
              draftRoom
                ? `Open ${league.name} draft room`
                : calculated
                ? `Open ${league.name} deep view`
                : `Open ${league.name} deep view, which calculates this league for the first time`
            }
            className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 bg-violet px-4 py-3 text-sm font-semibold text-on-violet transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            {draftRoom ? "Open draft room" : "Open league"}
            <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
          </LeagueOpenLink>
          {/* Under the primary action, and secondary to it, because opening the
              league is what this sheet is for. It is here at all because the
              sheet does not change the address: the save button in the
              breadcrumb bar behind it means the tool page, so without this
              there was no way to bookmark the league a reader was looking at.
              Renders nothing for a signed-out reader. */}
          <div className="mt-2">
            <BookmarkLeagueButton
              sleeperLeagueId={league.league_id}
              leagueName={league.name}
            />
          </div>
        </div>
      </div>
    </SlideUpDialog>
  );
}

function FactCard({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Users;
  label: string;
  value: string;
}) {
  return (
    <div className="border border-line bg-ground/60 p-3">
      <dt className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-subtle">
        <Icon aria-hidden="true" className="h-3.5 w-3.5 text-accent" />
        {label}
      </dt>
      <dd className="mt-1.5 truncate text-base font-semibold text-ink">
        {value}
      </dd>
    </div>
  );
}
