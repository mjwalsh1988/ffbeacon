import { LeagueSwitcher, type SwitcherLeague } from "@/components/league-switcher";
import { CopyLinkButton } from "@/components/copy-link-button";
import type { DraftJobState } from "@/components/league-shell/draft-job";
import type { SleeperViewer } from "@/lib/sleeper-handle/types";

/**
 * Shared header action cluster for every League Pulse deep-view surface
 * (overview, teams, transactions feed, team detail): the in-view League
 * Switcher, shown only when the searched user has other leagues, and a Copy
 * link button.
 *
 * ON A PHONE the wrapper dissolves (`display:contents`) into the masthead's
 * wrapping action row: the league field on its own line, then Open league
 * taking the width with Copy link and the save button as squares beside it,
 * all one height. From sm up this is its own inline, right aligned row and the
 * copy button has its label back.
 *
 * Refresh used to live here and is now a row in the league's section of the
 * navigation rail (components/league-shell/league-rail-sections.tsx). It is an
 * occasional maintenance action rather than something you reach for while
 * reading a league, and it was the only control here that could push the row
 * onto a second line.
 *
 * COPY LINK IS ALWAYS THE CANONICAL URL, with no `?username=`, and that is
 * deliberate rather than an omission: `copyHref` is built clean by all ten
 * pages, including when the reader themselves arrived on a `?username=` link.
 *
 * The reason is what a copied link is FOR. A link that resolves to the
 * RECIPIENT's own saved handle shows them their own team, which is the correct
 * reading of "your team"; forwarding the sender's handle would highlight a
 * stranger's roster on the recipient's screen and give them no way to tell
 * why. In-view navigation is the opposite case and does forward the param when
 * the reader arrived on one (`viewerLinkUsername` in
 * components/league-shell/nav-items.ts), because there the reader is still
 * looking at the identity they asked for.
 */
export function LeagueHeaderActions({
  copyHref,
  copyAriaLabel,
  otherLeagues,
  viewer,
  phaseLinks = false,
  draft,
  className,
}: {
  /** The league jobs switch, passed to the switcher. Only LeagueShell sets it. */
  phaseLinks?: boolean;
  /** The Draft job state, passed to the switcher with phaseLinks. */
  draft?: DraftJobState;
  /** Null draws no Copy link button. */
  copyHref: string | null;
  copyAriaLabel: string;
  otherLeagues: SwitcherLeague[];
  /** Who this page is acting for. The switcher names them and decides, from
   *  `viewer.source`, whether its own links carry the handle. */
  viewer: SleeperViewer | null;
  className?: string;
}) {
  return (
    <div
      className={`contents sm:flex sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:gap-2 ${className ?? ""}`}
    >
      {otherLeagues.length > 0 && (
        <LeagueSwitcher
          leagues={otherLeagues}
          viewer={viewer}
          phaseLinks={phaseLinks}
          draft={draft}
        />
      )}
      {copyHref !== null && (
        <CopyLinkButton
          href={copyHref}
          ariaLabel={copyAriaLabel}
          compactBelowSm={otherLeagues.length > 0}
          className={
            otherLeagues.length > 0
              ? "max-sm:min-h-12 max-sm:min-w-12"
              : "max-sm:min-h-12 max-sm:flex-1"
          }
        />
      )}
    </div>
  );
}
