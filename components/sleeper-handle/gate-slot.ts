import type { HandleGateState } from "@/lib/sleeper-handle/types";

/**
 * Which of a page's three identity pieces the gate's form slot shows.
 *
 * For the pages whose guest state is a sign-in button with no username form
 * (the Free Agent Finder and the Sleeper trade import, where nothing works
 * without a session): the page hands over one piece per state and the gate's
 * `renderForm` returns the one this picks. A reader looking at somebody
 * else's handle still has their own saved, so "member-overridden" gets the
 * saved piece.
 *
 * Pure, so the choice is tested without a DOM.
 */
export function pickGateSlot<T>(
  state: HandleGateState,
  slots: { guest: T; unsaved: T; saved: T },
): T {
  switch (state.kind) {
    case "guest":
      return slots.guest;
    case "member-unsaved":
      return slots.unsaved;
    case "member-saved":
    case "member-overridden":
      return slots.saved;
  }
}
