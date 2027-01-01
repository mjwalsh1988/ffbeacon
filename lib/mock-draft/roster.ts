/**
 * A mock draft team's roster.
 *
 * Owns placing a team's picks into starting spots, flex, superflex, bench and
 * the rookie picks group. Open spot counts come from assignToSlots in the On
 * The Clock engine; this adapter only decides which player sits in which spot,
 * filling in the same order with the best FF Beacon rank first. Superflex takes
 * a quarterback before anyone else, as assignToSlots does. It reads only what a
 * pick row keeps, so it still works after the pool snapshot is deleted.
 */

import type { DraftPosition } from "@/lib/on-the-clock/board-types";
import {
  assignToSlots,
  tallyPositions,
  type OpenSlots,
  type SlotLabel,
} from "@/lib/on-the-clock/recommend";
import { LINEUP_SLOT_KEYS, type LineupSlots, type PlayerRoomPick, type RookieRoomPick, type RoomPick } from "./types";

export interface RosterSpot {
  slot: SlotLabel;
  player: PlayerRoomPick | null;
}

export interface TeamRoster {
  /** Every starting spot in lineup order, filled or open. */
  starters: RosterSpot[];
  /** Players with no starting spot, best rank first. */
  bench: PlayerRoomPick[];
  /**
   * Rookie picks in the order taken. They fill no starting spot. Their numbers
   * depend on the whole room: look them up in numberRookiePicks by pickNo.
   */
  rookiePicks: RookieRoomPick[];
  open: OpenSlots;
  openStarterCount: number;
  /**
   * Without K and DEF, which wait for the last rounds. The computer drafter uses
   * this for "every starting spot is filled" and for the rookie pick limit.
   */
  openStarterCountBeforeKickers: number;
}

const FLEX_POSITIONS: Partial<Record<SlotLabel, readonly DraftPosition[]>> = {
  FLEX: ["RB", "WR", "TE"],
  SUPER_FLEX: ["QB", "RB", "WR", "TE"],
};

export function buildTeamRoster(lineup: LineupSlots, picks: readonly RoomPick[]): TeamRoster {
  const players: PlayerRoomPick[] = [];
  const rookiePicks: RookieRoomPick[] = [];
  for (const pick of picks) {
    if (pick.kind === "player") players.push(pick);
    else rookiePicks.push(pick);
  }
  players.sort((a, b) => a.overallRank - b.overallRank || a.pickNo - b.pickNo);
  rookiePicks.sort((a, b) => a.seq - b.seq);

  const starters: RosterSpot[] = LINEUP_SLOT_KEYS.flatMap((slot) =>
    Array.from({ length: lineup[slot] }, (): RosterSpot => ({ slot, player: null })),
  );

  // LINEUP_SLOT_KEYS puts K and DEF after the flexes, which is harmless: no
  // flex takes them. Own-position spots fill first, then FLEX, then SUPER_FLEX.
  const passes = [
    starters.filter((s) => !FLEX_POSITIONS[s.slot]),
    starters.filter((s) => s.slot === "FLEX"),
    starters.filter((s) => s.slot === "SUPER_FLEX"),
  ];
  let left = players;
  for (const spots of passes) {
    for (const spot of spots) {
      const allowed = FLEX_POSITIONS[spot.slot] ?? [spot.slot as DraftPosition];
      const found =
        (spot.slot === "SUPER_FLEX" ? left.find((p) => p.position === "QB") : undefined) ??
        left.find((p) => allowed.includes(p.position));
      if (!found) continue;
      spot.player = found;
      left = left.filter((p) => p !== found);
    }
  }

  const open = assignToSlots(tallyPositions(players.map((p) => p.position)), lineup);
  const openStarterCount = LINEUP_SLOT_KEYS.reduce((sum, key) => sum + open[key], 0);
  return {
    starters,
    bench: left,
    rookiePicks,
    open,
    openStarterCount,
    openStarterCountBeforeKickers: openStarterCount - open.K - open.DEF,
  };
}
