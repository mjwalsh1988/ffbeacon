import { SignalCheckWorkspace } from "@/app/tools/trade-calculator/signal-check-workspace";
import { OpenTradeWorkspace } from "./open-trade-workspace";

/**
 * Which builder the trade calculator renders, decided by cockpit.oneBuilder.
 * Only an explicit on picks the shared one: a missing switch keeps what the page
 * rendered before.
 */
export function openWorkspaceFor(oneBuilder: boolean | undefined) {
  return oneBuilder === true ? OpenTradeWorkspace : SignalCheckWorkspace;
}
