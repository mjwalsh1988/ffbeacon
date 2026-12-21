"use client";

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
}: {
  sleeperLeagueId: string;
  /** The league already stored for this member, or null. */
  currentLeagueId: string | null;
}) {
  const sentFor = useRef<string | null>(null);

  useEffect(() => {
    if (sleeperLeagueId === currentLeagueId) return;
    if (sentFor.current === sleeperLeagueId) return;
    sentFor.current = sleeperLeagueId;
    void rememberCurrentLeague(sleeperLeagueId);
  }, [sleeperLeagueId, currentLeagueId]);

  return null;
}
