"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ListRestart } from "lucide-react";
import {
  refreshMyLeagueList,
  type RefreshLeagueListResult,
} from "@/app/actions/league-list";

/**
 * "Refresh my leagues", above the member's own league list on the home page and
 * My Sleeper Leagues.
 *
 * The list is kept for 15 minutes (lib/sleeper-leagues/cached-league-list.ts),
 * so someone who has just joined or left a league needs a way to see it now.
 *
 * The status line speaks twice: when the refresh starts and when it ends.
 * The end waits for the new render to be on the page: router.refresh runs inside
 * the transition, so `pending` stays true until it has arrived, and `outcome`
 * then says what that render shows. It gives no count, because the filter bar
 * announces one.
 *
 * Each page mounts this outside its "has leagues" branch, in the same place for
 * every outcome. A refresh that ends with no list then leaves the button
 * focused and this line on the page to say so.
 *
 * aria-disabled, not disabled, so the button keeps focus while it works.
 */
export type LeagueListOutcome = "listed" | "empty" | "failed";

const END_MESSAGE: Record<LeagueListOutcome, string> = {
  listed: "Your league list is up to date.",
  empty: "Sleeper shows no leagues for this season.",
  failed: "Sleeper did not answer. Your list was not refreshed.",
};

export function LeagueListRefresh({ outcome }: { outcome: LeagueListOutcome }) {
  const router = useRouter();
  const helpId = useId();
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState("");
  const result = useRef<RefreshLeagueListResult | null>(null);

  useEffect(() => {
    const ended = result.current;
    if (pending || !ended) return;
    result.current = null;
    setStatus(ended.ok ? END_MESSAGE[outcome] : ended.error);
  }, [pending, outcome]);

  const refresh = () => {
    if (pending) return;
    setStatus("Refreshing your league list.");
    startTransition(async () => {
      let answer: RefreshLeagueListResult;
      try {
        answer = await refreshMyLeagueList();
      } catch {
        answer = {
          ok: false,
          error: "The refresh did not go through. Check your connection and try again.",
        };
      }
      result.current = answer;
      // React drops the transition after an await, so it is started again.
      if (answer.ok) startTransition(() => router.refresh());
    });
  };

  return (
    <div className="ss-rule-section mb-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p id={helpId} className="min-w-0 max-w-[65ch] text-xs leading-relaxed text-ink-muted">
          Joined or left a league? This updates the list.
          {outcome === "listed" && " Sync all updates the standings."}
        </p>
        <button
          type="button"
          aria-disabled={pending}
          aria-describedby={helpId}
          onClick={refresh}
          className="ss-btn ss-btn-outline ss-btn-sm shrink-0"
        >
          <ListRestart aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          Refresh my leagues
        </button>
      </div>
      <p role="status" className="text-sm text-ink">
        {status}
      </p>
    </div>
  );
}
