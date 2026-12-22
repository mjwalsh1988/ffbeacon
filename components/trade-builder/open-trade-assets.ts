import type { SearchResult } from "@/app/tools/trade-calculator/asset-autocomplete";
import type { ResultAssetMetaBySide } from "@/app/tools/trade-calculator/trade-result";
import type { AnalysisInput, SideKey } from "@/lib/signal-check/types";

/**
 * The open builder's asset shape and its conversions. The same private helpers
 * live in app/tools/trade-calculator/signal-check-builder.tsx, which does not
 * export them; keep the two in step while both builders exist.
 */
export interface SelectedAsset {
  // Stable per-instance id, used for the React list key and removal. Picks may
  // appear multiple times in one trade, so the asset identity (`key`) is not
  // unique across instances; `id` always is.
  id: string;
  // Asset identity (player id, or pick descriptor). Used to dedup players.
  key: string;
  kind: "player" | "pick";
  name: string;
  detail: string | null;
  playerId?: string;
  sleeperId?: string | null;
  position?: string | null;
  team?: string | null;
  season?: number;
  round?: number;
  pickPosition?: "early" | "mid" | "late";
}

export function fromResult(r: SearchResult): Omit<SelectedAsset, "id"> {
  if (r.kind === "player") {
    return {
      key: `player:${r.playerId}`,
      kind: "player",
      name: r.name,
      detail: [r.position, r.team].filter(Boolean).join(", ") || null,
      playerId: r.playerId,
      sleeperId: r.sleeperId,
      position: r.position,
      team: r.team,
    };
  }
  return {
    key: `pick:${r.season}:${r.round}:${r.pickPosition ?? "unknown"}`,
    kind: "pick",
    name: r.label,
    detail: "Draft pick",
    season: r.season,
    round: r.round,
    pickPosition: r.pickPosition ?? undefined,
  };
}

export function toInput(a: SelectedAsset): AnalysisInput["sides"]["a"][number] {
  if (a.kind === "player") return { kind: "player", playerId: a.playerId! };
  return a.pickPosition
    ? { kind: "pick", season: a.season!, round: a.round!, pickPosition: a.pickPosition }
    : { kind: "pick", season: a.season!, round: a.round! };
}

/** Build the per-side headshot metadata for the result, aligned to submit order. */
export function toAssetMeta(sides: Record<SideKey, SelectedAsset[]>): ResultAssetMetaBySide {
  const mapSide = (list: SelectedAsset[]) =>
    list.map((a) => ({
      kind: a.kind,
      sleeperId: a.sleeperId ?? null,
      round: a.round ?? null,
    }));
  return { a: mapSide(sides.a), b: mapSide(sides.b) };
}
