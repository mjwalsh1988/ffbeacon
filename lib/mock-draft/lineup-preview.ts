/**
 * The reader's starting lineup with a player added, before he is drafted (design spec 3,
 * part 3 item 6).
 *
 * Owns which spot he would take, who he would send to the bench and which spots stay open.
 * Who sits where comes from buildTeamRoster, so this is the lineup the room shows once the
 * pick is made. Pure and safe in the browser.
 */

import type { SlotLabel } from "@/lib/on-the-clock/recommend";
import { buildTeamRoster, type RosterSpot } from "./roster";
import { savedPickFields, type LineupSlots, type PlayerEntry, type RoomPick, type SavedPlayer } from "./types";

export interface PreviewSpot extends RosterSpot {
  /** "WR2", "flex 1", "superflex". */
  label: string;
  /** True in the one spot he would take. */
  isNew: boolean;
}

export interface LineupPreview {
  starters: PreviewSpot[];
  /** Where he is in `starters`. Null when he would be on the bench. */
  index: number | null;
  /** "He would start at WR2." */
  words: string;
  /** "Still open: RB2 and TE." */
  openWords: string;
}

const WORDS: Partial<Record<SlotLabel, string>> = { FLEX: "flex", SUPER_FLEX: "superflex", DEF: "defense" };

const listed = (words: readonly string[]) =>
  words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;

export function previewLineup(
  lineup: LineupSlots,
  mine: readonly RoomPick[],
  entry: PlayerEntry,
): LineupPreview {
  const others = mine.filter((pick) => pick.entryId !== entry.entryId);
  const him: RoomPick = {
    ...(savedPickFields(entry) as SavedPlayer),
    pickNo: Number.MAX_SAFE_INTEGER,
    round: 0,
    seat: 0,
    seq: 0,
    pickedAt: "",
    madeBy: "member",
    changed: false,
  };
  const before = buildTeamRoster(lineup, others);
  const after = buildTeamRoster(lineup, [...others, him]);

  const seen = new Map<SlotLabel, number>();
  const starters = after.starters.map((spot): PreviewSpot => {
    const number = (seen.get(spot.slot) ?? 0) + 1;
    seen.set(spot.slot, number);
    const word = WORDS[spot.slot];
    const label = lineup[spot.slot] > 1 ? (word ? `${word} ${number}` : `${spot.slot}${number}`) : (word ?? spot.slot);
    return { ...spot, label, isNew: spot.player?.entryId === entry.entryId };
  });

  const at = starters.findIndex((spot) => spot.isNew);
  const index = at < 0 ? null : at;
  const started = new Set(before.starters.flatMap((spot) => (spot.player ? [spot.player.entryId] : [])));
  const benched = after.bench.filter((pick) => started.has(pick.entryId)).map((pick) => pick.name);
  const open = starters.filter((spot) => spot.player === null).map((spot) => spot.label);
  const words =
    index === null
      ? "He would go to your bench."
      : `He would start at ${starters[index].label}.${benched.length > 0 ? ` ${listed(benched)} would go to your bench.` : ""}`;
  return {
    starters,
    index,
    words,
    openWords: open.length > 0 ? `Still open: ${listed(open)}.` : "No starting spots left open.",
  };
}
