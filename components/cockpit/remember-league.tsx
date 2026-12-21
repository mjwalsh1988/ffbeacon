"use client";

import { announceCurrentLeague } from "@/lib/cockpit/current-league-event";
import { useEffect, useRef } from "react";
import { rememberCurrentLeague } from "@/app/actions/current-league";

/**
 * Tells the server which league a member just opened. Renders nothing.
 *
 * Mounted only by RememberLeagueSlot, which has already decided on the server
 * that the reader is on their own saved handle and holds a roster here. The
 * action checks all of that again, so mounting this is never what grants the
 * write.
 *
 * The ref keeps it to one call per league id for the life of the component,
 * which also covers React running an effect twice in development.
 */
export function RememberLeague({
  sleeperLeagueId,
  currentLeagueId,
  announceName = null,
}: {
  sleeperLeagueId: string;
  /** The league already stored for this member, or null. */
  currentLeagueId: string | null;
  /**
   * The league's name. When given, the "Working in" bar on the page is told
   * the new league once the action settles (lib/cockpit/current-league-event.ts).
   * Only used on pages that are not league pages. Defaults to null.
   */
  announceName?: string | null;
}) {
  const sentFor = useRef<string | null>(null);

  useEffect(() => {
    if (sleeperLeagueId === currentLeagueId) return;
    if (sentFor.current === sleeperLeagueId) return;
    sentFor.current = sleeperLeagueId;
    const pending = rememberCurrentLeague(sleeperLeagueId);
    if (announceName) {
      void pending
        .then(() => announceCurrentLeague({ sleeperLeagueId, leagueName: announceName }))
        .catch(() => {});
    } else {
      void pending;
    }
  }, [sleeperLeagueId, currentLeagueId, announceName]);

  return null;
}
