"use client";

/**
 * "Try again" for an evaluation that did not arrive.
 *
 * Not a link: the address being retried is usually the one already open, and a
 * link to the identical address with a fragment only scrolls. This loads the
 * page again and names the evaluation as the place focus belongs on it.
 */

import { loadLeagueView } from "@/components/league-shell/load-league-view";
import { LeagueViewStatus } from "@/components/league-shell/league-view-status";
import { useFullPageLoad } from "@/components/use-full-page-load";

export function RetryEvaluation({ href, label }: { href: string; label: string }) {
  const [working, setWorking] = useFullPageLoad();

  return (
    <div className="mt-3">
      <LeagueViewStatus sentence={working ? "Loading the evaluation again" : null} />
      <button
        type="button"
        aria-disabled={working || undefined}
        onClick={() => {
          if (working) return;
          setWorking(true);
          loadLeagueView(href.split("#")[0], "trade-evaluation");
        }}
        className="ss-btn ss-btn-outline ss-btn-sm"
      >
        {label}
      </button>
    </div>
  );
}
