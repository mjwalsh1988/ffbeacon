/**
 * Assets already placed in a draft-room trade, kept true while the draft moves.
 *
 * A placed asset is a REFERENCE (which pick, which player) plus the last thing it
 * resolved to. Every time the room refreshes, each reference is resolved again,
 * so a pick that has since been made shows the player actually taken. One that
 * can no longer be resolved stays in the trade, unpriced, with the reason.
 *
 * Pure and browser-safe.
 */

import {
  resolveDraftAsset,
  type DraftAssetRef,
  type ResolveContext,
  type ResolvedAsset,
} from "./trade-assets";

export interface PlacedItem {
  instanceId: string;
  asset: ResolvedAsset;
}

export const LOST_ASSET_DETAIL = "No longer priced on this board";

/**
 * Identity of a reference. A current pick is its overall number, made or not,
 * so the same pick cannot be added twice once it has been made.
 */
export function refKey(ref: DraftAssetRef): string {
  if (ref.kind === "player") return `player-${ref.playerId}`;
  if (ref.kind === "current-pick") return `pick-${ref.overall}`;
  return `future-${ref.season}-${ref.round}-${ref.originalRosterId ?? ref.bucket}`;
}

function playerIdOf(asset: ResolvedAsset): string | null {
  return asset.signalCheck?.kind === "player" ? asset.signalCheck.playerId : null;
}

/** The placed item that already stands for this asset's player, if any. */
export function samePlayer(items: PlacedItem[], asset: ResolvedAsset): PlacedItem | null {
  const id = playerIdOf(asset);
  return id === null ? null : (items.find((i) => playerIdOf(i.asset) === id) ?? null);
}

/**
 * Rows that name a player another row already stands for, keyed by instance id,
 * with that other row's label. A player can be placed as himself and as the pick
 * that takes him. The pick is the one that counts.
 */
export function duplicatePlayers(items: PlacedItem[]): Map<string, string> {
  const picksFirst = [...items].sort(
    (x, y) => Number(x.asset.ref.kind === "player") - Number(y.asset.ref.kind === "player"),
  );
  const keeper = new Map<string, string>();
  const out = new Map<string, string>();
  for (const item of picksFirst) {
    const id = playerIdOf(item.asset);
    if (id === null) continue;
    const kept = keeper.get(id);
    if (kept === undefined) keeper.set(id, item.asset.label);
    else out.set(item.instanceId, kept);
  }
  return out;
}

/** What Signal Check would be asked about. A change here outdates a grade. */
function gradedAs(asset: ResolvedAsset): string {
  return JSON.stringify([asset.signalCheck, asset.value]);
}

/** A sentence about what a reader can see change, or null when nothing did. */
function describeChange(before: ResolvedAsset, after: ResolvedAsset): string | null {
  if (before.signalCheck && !after.signalCheck) {
    // A new name too: the reader placed the old one and has not heard of the new.
    if (before.label !== after.label) {
      return `${before.label} is now ${after.label}, which has no market value and is not counted.`;
    }
    return `${after.label} can no longer be priced, so it is not counted.`;
  }
  if (before.label !== after.label) return `${before.label} is now ${after.label}.`;
  if (gradedAs(before) === gradedAs(after)) return null;
  return after.signalCheck
    ? `${after.label} is now valued at ${after.value.toLocaleString()}.`
    : `${after.label} has no market value.`;
}

/**
 * Resolve every placed asset again. `items` is the same array when nothing
 * moved, so a caller can set it straight back into state.
 */
export function refreshPlaced(
  items: PlacedItem[],
  ctx: ResolveContext,
): { items: PlacedItem[]; regrade: boolean; changes: string[] } {
  let dirty = false;
  let regrade = false;
  const changes: string[] = [];
  const next = items.map((item) => {
    const before = item.asset;
    const after: ResolvedAsset = resolveDraftAsset(before.ref, ctx) ?? {
      ...before,
      signalCheck: null,
      value: 0,
      simulated: false,
      detail: LOST_ASSET_DETAIL,
    };
    if (JSON.stringify(before) === JSON.stringify(after)) return item;
    dirty = true;
    if (gradedAs(before) !== gradedAs(after)) regrade = true;
    const change = describeChange(before, after);
    if (change) changes.push(change);
    return { ...item, asset: after };
  });
  return { items: dirty ? next : items, regrade, changes };
}
