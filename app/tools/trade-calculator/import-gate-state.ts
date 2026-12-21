import type {
  HandleGateState,
  SavedSleeperHandle,
} from "@/lib/sleeper-handle/types";

/**
 * The Sleeper import panel's identity, as the shared gate reads it.
 *
 * The panel holds its handle in client state (it changes when the reader saves
 * a new one, with no server render in between), so the gate state is built
 * from that state on every render. Three states only: this panel never acts
 * for a handle typed into a link, so "member-overridden" cannot happen here.
 */
export function importGateState(
  signedIn: boolean,
  handle: SavedSleeperHandle | null,
): HandleGateState {
  if (!signedIn) return { kind: "guest" };
  if (!handle) return { kind: "member-unsaved" };
  return { kind: "member-saved", handle };
}
