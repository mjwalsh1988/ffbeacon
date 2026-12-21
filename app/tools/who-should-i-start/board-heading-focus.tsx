"use client";

import { useEffect } from "react";
import { focusBoardHeadingOnLoad } from "./league-bar-action";
import { START_SIT_BOARD_HEADING_ID } from "./page-helpers";

/**
 * Moves focus to the board heading once, on load, when the league bar's "Use
 * {league name}" link was followed (the address has a league and ends in the
 * heading's fragment). Browsers differ on whether a fragment moves real focus.
 * Renders nothing.
 */
export function BoardHeadingFocus({ league }: { league: string | null }) {
  useEffect(() => {
    if (!focusBoardHeadingOnLoad(league, window.location.hash)) return;
    document.getElementById(START_SIT_BOARD_HEADING_ID)?.focus();
    // Once, on mount, like the FAAB panel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
