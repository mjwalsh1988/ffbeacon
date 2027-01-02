"use client";

import { useEffect, useRef } from "react";
import { mockLeagueHref, type LeagueProblem } from "@/lib/mock-draft/league-setup";
import { useRoomAnnouncer } from "../room-announcer";

/** Why a league was not used, above the normal setup form (design spec 5, 2.7). Said once. */

export function leagueProblemText(problem: LeagueProblem): string {
  if (problem.code === "failed") {
    return "We could not load that league just now, so nothing was filled in. Try again, or set up the room yourself.";
  }
  if (problem.code === "not_found") {
    return "We could not find that league, so nothing was filled in. You can still set up a room here.";
  }
  return `Mock drafts are for dynasty leagues for now, so nothing was filled in from ${problem.leagueName}. You can still set up a dynasty startup here.`;
}

export function LeagueProblemNotice({ problem }: { problem: LeagueProblem }) {
  const announcer = useRoomAnnouncer();
  const said = useRef(false);
  const words = leagueProblemText(problem);
  useEffect(() => {
    if (said.current) return;
    said.current = true;
    announcer.polite(words);
  }, [announcer, words]);
  return (
    <div className="mb-6 border-l-4 border-flare-ink pl-4">
      <p className="font-bold text-ink">{words}</p>
      {problem.code === "failed" && (
        // A plain link on purpose: trying again has to be a real request.
        <a
          href={mockLeagueHref(problem.leagueId)}
          className="inline-flex min-h-11 items-center font-bold text-ink underline underline-offset-4"
        >
          Try again
        </a>
      )}
    </div>
  );
}
