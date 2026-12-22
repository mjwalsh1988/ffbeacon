/**
 * Where the On The Clock client starts, decided once from its entry props.
 *
 * Two ways in. The tool page starts on the connect or league step. A league page
 * hands the client one league (`initialLeague`) and it starts in that league's
 * room, with no handle lookup and no league list behind it.
 */

import { noticeNextPath } from "@/components/sleeper-handle/notice-next-path";
import { isValidLeagueId } from "@/lib/on-the-clock/validation";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { normalizeSleeperHandle } from "@/lib/sleeper-handle/validate";
import { parseRoomView, type ViewId } from "./room-views";

const TOOL_PATH = "/tools/on-the-clock";

export type Step = "connect" | "pick-league" | "room";

export type RoomEntry = {
  /** The step the first render shows. */
  step: Step;
  /**
   * Whether the first render counts as loading. The room has no draft yet, so
   * without this its first paint, server HTML included, would be the error card.
   */
  draftLoading: boolean;
  /** Whether the saved-handle league lookup may run on arrival. */
  autoLookup: boolean;
};

export function resolveRoomEntry({
  hasInitialLeague,
  savedIdentity,
}: {
  hasInitialLeague: boolean;
  savedIdentity: boolean;
}): RoomEntry {
  if (hasInitialLeague) {
    return { step: "room", draftLoading: true, autoLookup: false };
  }
  return {
    step: savedIdentity ? "pick-league" : "connect",
    draftLoading: false,
    autoLookup: savedIdentity,
  };
}

/** One league's room and one of its views, either of which may be unnamed. */
export type RoomTarget = { leagueId: string | null; view: ViewId | null };

type RawParam = string | string[] | null | undefined;

/** `?league=` and `?view=` from an address. Anything invalid is null. */
export function parseRoomTarget(league: RawParam, view: RawParam): RoomTarget {
  const named = typeof view === "string" ? parseRoomView(view) : null;
  return {
    leagueId: isValidLeagueId(league) ? league : null,
    // parseRoomView answers with the default for an unknown value.
    view: named === view ? named : null,
  };
}

/**
 * The tool page address that signing in comes back to. The username is dropped
 * unless it is one valid Sleeper handle, because this ends up inside a link.
 */
export function toolReturnPath(username: RawParam, target: RoomTarget): string {
  return safeRedirectPath(
    noticeNextPath(TOOL_PATH, {
      username: normalizeSleeperHandle(username),
      league: target.leagueId,
      view: target.view,
    }),
    TOOL_PATH,
  );
}

/** Whether nothing on the page holds focus: the body has it, or a removed node. */
export function focusIsLost(focused: Element | null): boolean {
  return (
    focused === null ||
    focused === document.body ||
    !document.body.contains(focused)
  );
}

export type RoomExit = "link" | "button" | "none";

/**
 * How the reader leaves the room. A page that gives a way back gets a link to
 * it. The button returns to the league list, which only the tool page has.
 */
export function resolveRoomExit({
  hasInitialLeague,
  backHref,
}: {
  hasInitialLeague: boolean;
  backHref: string | undefined;
}): RoomExit {
  if (backHref) return "link";
  return hasInitialLeague ? "none" : "button";
}
