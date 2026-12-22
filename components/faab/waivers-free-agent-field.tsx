"use client";

import { Loader2 } from "lucide-react";
import type { FreeAgentsValueBoard } from "@/app/tools/faab/actions";
import type { ReservedFreeAgent } from "@/lib/faab/free-agents";
import { ClosestMatchNote } from "./closest-match-note";
import { PlayerCombobox, type FaabPlayer } from "./player-combobox";

export type WaiversFreeAgentList = {
  players: FaabPlayer[];
  rostered: number;
  positions: string[];
  valueBoard: FreeAgentsValueBoard | null;
  onReserve?: ReservedFreeAgent[];
  week?: number | null;
};

/**
 * The player step of the Waivers panel: the loading line, the error, or the
 * free agent picker with the count line the calculator shows. The words are
 * the standalone league panel's (app/tools/faab/league-panel.tsx).
 */
export function WaiversFreeAgentField({
  loading,
  error,
  list,
  query,
  onQueryChange,
  selected,
  onSelect,
  formatName,
}: {
  loading: boolean;
  error: string | null;
  list: WaiversFreeAgentList | null;
  query: string;
  onQueryChange: (q: string) => void;
  selected: FaabPlayer | null;
  onSelect: (player: FaabPlayer | null) => void;
  formatName: string;
}) {
  if (loading) {
    return (
      <p className="flex items-center gap-2 text-base text-ink-muted">
        <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />
        Checking who is available.
      </p>
    );
  }
  if (error) {
    return (
      <p role="alert" className="text-sm text-signal-danger">
        {error}
      </p>
    );
  }
  if (!list) return null;
  return (
    <>
      <PlayerCombobox
        players={list.players}
        query={query}
        onQueryChange={onQueryChange}
        selected={selected}
        onSelect={onSelect}
        formatName={formatName}
        onReserve={list.onReserve}
        week={list.week}
        label="Free agent you are bidding on"
        helpText={`${list.players.length} free agents, in the positions this league starts (${list.positions.join(", ")}). ${list.rostered} ranked players are already owned.`}
      />
      <ClosestMatchNote board={list.valueBoard} />
    </>
  );
}
