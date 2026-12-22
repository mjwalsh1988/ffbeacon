/**
 * Where the On The Clock client starts, decided once from its entry props.
 *
 * Two ways in. The tool page starts on the connect or league step. A league page
 * hands the client one league (`initialLeague`) and it starts in that league's
 * room, with no handle lookup and no league list behind it.
 */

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
