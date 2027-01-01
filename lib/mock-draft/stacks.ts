/**
 * Stacks: a quarterback and a receiver or tight end on the same NFL team (design spec 3,
 * part 3 item 8).
 *
 * Owns who a player pairs with on the reader's team, and the words for it. A free agent or
 * a team code we do not know never matches. Pure and safe in the browser.
 */

import { nflTeamName } from "@/lib/nfl-teams";
import { positionNoun } from "@/lib/site";
import type { PlayerEntry, PlayerRoomPick, RoomPick } from "./types";

export interface Stack {
  /** "Pairs with your quarterback" */
  tag: string;
  /** "Josh Allen is on your team, and both play for the Buffalo Bills." */
  words: string;
}

const CATCHERS = new Set<string>(["WR", "TE"]);

const listed = (names: readonly string[]) =>
  names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

/** Null when nobody on the team pairs with him. `mine` is the reader's own picks. */
export function stackFor(entry: PlayerEntry, mine: readonly RoomPick[]): Stack | null {
  const team = nflTeamName(entry.nflTeam);
  if (team === null) return null;
  const wanted = (position: string) =>
    entry.position === "QB" ? CATCHERS.has(position) : CATCHERS.has(entry.position) && position === "QB";
  const pairs = mine.filter(
    (pick): pick is PlayerRoomPick =>
      pick.kind === "player" &&
      pick.entryId !== entry.entryId &&
      wanted(pick.position) &&
      nflTeamName(pick.nflTeam) === team,
  );
  if (pairs.length === 0) return null;
  const positions = new Set(pairs.map((pick) => pick.position));
  const who =
    positions.size > 1 ? "pass catchers" : positionNoun(pairs[0].position, pairs.length > 1 ? "plural" : "singular");
  const names = listed(pairs.map((pick) => pick.name));
  return {
    tag: `Pairs with your ${who}`,
    words:
      pairs.length === 1
        ? `${names} is on your team, and both play for the ${team}.`
        : `${names} are on your team, and all play for the ${team}.`,
  };
}
