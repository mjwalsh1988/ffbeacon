import Link from "next/link";
import type { LeagueBarView } from "@/lib/cockpit/league-bar";

/**
 * The league bar's markup (CK-T140): "Working in", the league as a link, an
 * optional extra link, and "Switch league".
 *
 * Ordinary text and links. It is not a live region and has no role: changing
 * league is a navigation, and the page load announces it. It adds no heading.
 * Each link is at least 44 px tall, and a long league name wraps so the strip
 * never scrolls sideways on a phone.
 */
const LINK = "ss-link inline-flex min-h-11 items-center [overflow-wrap:anywhere]";

export function LeagueBarStrip({ view }: { view: LeagueBarView }) {
  return (
    <div className="ss-rule-row flex flex-wrap items-center gap-x-6 gap-y-1 py-2">
      <p className="min-w-0 max-w-full text-base text-ink">
        <span className="ss-kicker block">Working in</span>{" "}
        <Link href={view.leagueHref} className={LINK}>
          {view.leagueName}
        </Link>
      </p>
      {view.action && (
        <Link href={view.action.href} className={`${LINK} min-w-0 max-w-full text-base text-ink`}>
          {view.action.label}
        </Link>
      )}
      <Link href={view.switchHref} className={`${LINK} text-base text-ink`}>
        Switch league
      </Link>
    </div>
  );
}
