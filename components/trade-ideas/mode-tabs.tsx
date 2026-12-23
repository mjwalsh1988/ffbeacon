import { Lightbulb, Wrench } from "lucide-react";
import { AnnouncedLoadLink } from "@/components/announced-load-link";
import { leagueHrefWithParams } from "@/lib/league-links";

/**
 * The two ways into Trade Ideas: a deal we found, or a deal you typed in.
 *
 * WHY THESE ARE LINKS AND NOT A CLIENT TOGGLE
 *   A tab component holding its own state would make "build a trade" a place you
 *   can only reach by clicking, which means it cannot be bookmarked, cannot be
 *   sent to a leaguemate, and cannot be server rendered. Both modes are real
 *   URLs (`?mode=suggested` and `?mode=build`), so the server picks the surface
 *   before a single byte of JavaScript runs and the back button does what a
 *   reader expects. `aria-current="page"` marks the active one, which is the
 *   correct value here because the two tabs really are two pages.
 *
 * Every identity param the page depends on rides along. Dropping `username`,
 * `source`, or `roster` on a tab press would silently re-ask "which team is
 * yours?" or quietly change the value source underneath the reader, and a
 * navigation that resets your context is worse than no navigation.
 *
 * Server component. Each tab changes only the query of this page, so it is a
 * full page load through AnnouncedLoadLink rather than a client navigation.
 */

export type TradeIdeasMode = "suggested" | "build";

const TABS: {
  mode: TradeIdeasMode;
  label: string;
  sub: string;
  Icon: typeof Lightbulb;
}[] = [
  { mode: "suggested", label: "Suggested", sub: "Deals we found", Icon: Lightbulb },
  { mode: "build", label: "Build a trade", sub: "Check any deal", Icon: Wrench },
];

export function ModeTabs({
  active,
  sleeperLeagueId,
  linkUsername,
  source,
  rosterId,
}: {
  active: TradeIdeasMode;
  sleeperLeagueId: string;
  linkUsername: string | null;
  source: string | null;
  rosterId: number | null;
}) {
  function href(mode: TradeIdeasMode): string {
    const qs = new URLSearchParams();
    qs.set("mode", mode);
    if (linkUsername) qs.set("username", linkUsername);
    if (source) qs.set("source", source);
    if (rosterId !== null) qs.set("roster", String(rosterId));
    return leagueHrefWithParams(sleeperLeagueId, "/trade-ideas", qs);
  }

  return (
    <nav aria-label="Trade Ideas modes">
      {/* Below sm the two split the row evenly so neither reads as the minor
          one; from sm up they shrink to their content and sit left. */}
      <ul className="grid grid-cols-2 sm:flex sm:flex-wrap">
        {TABS.map(({ mode, label, sub, Icon }, index) => {
          const isActive = mode === active;
          return (
            <li key={mode}>
              <AnnouncedLoadLink
                id={`trade-mode-${mode}`}
                focusId={`trade-mode-${mode}`}
                message={`Loading ${label}`}
                href={href(mode)}
                aria-current={isActive ? "page" : undefined}
                className={`ss-seg h-auto flex-col items-start justify-center py-2 text-left ${
                  index > 0 ? "-ml-0.5" : ""
                }`}
              >
                <span className="flex items-center gap-1.5 text-sm font-bold">
                  <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
                  {label}
                </span>
                <span className="ss-label mt-0.5 font-normal normal-case">
                  {sub}
                </span>
              </AnnouncedLoadLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
