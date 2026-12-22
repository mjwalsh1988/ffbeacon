"use client";

import { useEffect } from "react";
import { focusBoardHeadingOnLoad } from "./league-bar-action";
import { START_SIT_BOARD_HEADING_ID } from "./page-helpers";

/**
 * Moves focus to the board heading once, on load, when the address ends in the
 * heading's fragment (the league bar's "Use {league name}" link and the
 * picker's run button). Browsers differ on whether a fragment moves real focus.
 * Renders nothing.
 */
export function BoardHeadingFocus() {
  useEffect(() => {
    if (!focusBoardHeadingOnLoad(window.location.hash)) return;
    document.getElementById(START_SIT_BOARD_HEADING_ID)?.focus();
    // Once, on mount, like the FAAB panel.
  }, []);
  return null;
}
