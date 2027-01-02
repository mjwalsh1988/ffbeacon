import { isMockDraftListed } from "@/lib/mock-draft/listed";
import { deriveKeeperStyle } from "@/lib/sleeper-to-format";

/**
 * Whether the masthead offers "Mock This League": a dynasty league, with mock
 * drafts switched on. The switch is the cached answer the site header already
 * asked for, so a league page makes no read of its own, and a failed one is no
 * button. The setup page decides access itself.
 */
export async function readMockLeague(leagueType: number | undefined): Promise<boolean> {
  if (leagueType === undefined) return false;
  if (deriveKeeperStyle({ settings: { type: leagueType } }) !== "dynasty") return false;
  return isMockDraftListed();
}
