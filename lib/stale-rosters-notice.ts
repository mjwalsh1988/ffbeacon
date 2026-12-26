/**
 * The sentence a many-league tool shows when some stored rosters it read could
 * not be brought up to date first (refreshStaleLeagues in
 * lib/league-on-demand-sync.ts).
 */
import { formatEastern } from "@/lib/datetime";

/** A league we hold whose rosters were not refreshed, and when they last were. */
export type OutdatedLeague = { name: string | null; lastSyncedAt: string | null };

/** Named in full up to this many; the rest are counted. */
const NAMED_LEAGUES = 5;

export function staleRostersNotice(
  result: { outdated?: OutdatedLeague[]; checkFailed?: boolean } | undefined,
): string | null {
  if (result?.checkFailed) {
    return "We could not check how old the stored rosters are, so some may be out of date.";
  }
  const outdated = result?.outdated ?? [];
  if (outdated.length === 0) return null;
  const named = outdated
    .slice(0, NAMED_LEAGUES)
    .map(
      (l) =>
        `${l.name ?? "Unnamed league"} (${
          l.lastSyncedAt ? `last synced ${formatEastern(l.lastSyncedAt)}` : "last sync time unknown"
        })`,
    )
    .join("; ");
  const more = outdated.length - NAMED_LEAGUES;
  const rest = more > 0 ? `; and ${more} more ${more === 1 ? "league" : "leagues"}` : "";
  const lead =
    outdated.length === 1
      ? "This league was not refreshed just now, so its older stored rosters were used"
      : "These leagues were not refreshed just now, so their older stored rosters were used";
  return `${lead}: ${named}${rest}.`;
}
