/**
 * What to tell a player after a hint, guess or skip got no usable answer and
 * the round was read again. The request may have been saved, may have been
 * saved in part, or may still be on its way, so nothing here says more than
 * the two copies of the round show. Pure; the client does the fetching.
 */

import type { ApiErrorCode } from "./client";
import type { ActiveRoundDto } from "./round-engine";

export type RoundAction = "hint" | "guess" | "skip";

/** The request may have been saved although its reply never came. */
export function mayHaveBeenSaved(code: ApiErrorCode): boolean {
  return code === "network" || code === "server_error";
}

/** Failures after which the round on screen may be out of date. */
export function needsResync(code: ApiErrorCode): boolean {
  return (
    mayHaveBeenSaved(code) ||
    code === "round_not_active" ||
    code === "not_found" ||
    code === "guess_duplicate"
  );
}

export const RESYNC_FAILED: Record<RoundAction, string> = {
  hint: "We could not confirm that hint. It may have taken points. Refresh the round before you buy another.",
  guess: "We could not confirm that guess. It may have counted. Refresh the round before you guess again.",
  skip: "We could not confirm the skip. Refresh the round to see if it ended.",
};

const NOT_SAVED_YET: Record<RoundAction, string> = {
  hint: "We could not confirm that hint. No points have been taken so far. Refresh the round before you buy another.",
  guess: "We could not confirm that guess. It has not counted so far. Refresh the round before you guess again.",
  skip: "We could not confirm the skip. The round is still open. Refresh the round before you skip again.",
};

const HINT_WITHOUT_CLUE =
  "That hint took points, but its clue has not opened. Refresh the round to check for it.";
const ROUND_MOVED = "The round changed before that went through. It is up to date now.";

export interface ResyncReading {
  /** The key of a clue that opened since the last copy, or null. */
  newClueKey: string | null;
  /** The sentence to show, or null when the action turned out to be saved. */
  message: string | null;
  /** Offer to read the round again: a slow save may still land. */
  offerRefresh: boolean;
}

/** Read a round that is still active after a failed action. */
export function readActiveResync(params: {
  action: RoundAction;
  code: ApiErrorCode;
  /** The sentence the failure came with. */
  message: string;
  before: ActiveRoundDto;
  after: ActiveRoundDto;
  guessedPlayerId?: string;
}): ResyncReading {
  const { action, code, message, before, after, guessedPlayerId } = params;
  const known = new Set(before.revealedClues.map((clue) => clue.clueKey));
  const newClueKey = after.revealedClues.find((clue) => !known.has(clue.clueKey))?.clueKey ?? null;
  const settled = (text: string | null): ResyncReading => ({ newClueKey, message: text, offerRefresh: false });
  const open = (text: string): ResyncReading => ({ newClueKey, message: text, offerRefresh: true });

  if (code === "guess_duplicate") return settled(message);
  if (action === "hint") {
    if (newClueKey) return settled(null);
    if (after.score < before.score && after.wrongGuesses === before.wrongGuesses) return open(HINT_WITHOUT_CLUE);
  }
  if (action === "guess") {
    const counted =
      after.badReads.some((read) => read.playerId === guessedPlayerId) || after.wrongGuesses > before.wrongGuesses;
    if (counted) return settled(null);
  }
  return mayHaveBeenSaved(code) ? open(NOT_SAVED_YET[action]) : settled(ROUND_MOVED);
}
