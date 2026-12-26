/**
 * How a board edited by hand differs from the list a Beacon Ranker run last
 * saved to it, and the words for the choice between the two. Pure and
 * client-safe.
 *
 * Only the player list is compared. A rename, a tier label, the community
 * switch or a tier line is not a change to the list and never raises the
 * question of which version to keep.
 */

export type BoardChangeCounts = {
  /** Players the reader put on the board. */
  added: number;
  /** Players the reader took off the board that the Ranker's list still has. */
  removed: number;
  /** True when players on both the last save and the board changed order. */
  reordered: boolean;
};

export type BoardChange = {
  /** Which version of the board the reader is being shown. */
  boardMark: string;
  /** Null when the list the run last saved cannot be established. */
  counts: BoardChangeCounts | null;
};

export function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

/** The reader's own edits: the last saved list against the board now. The
 * run's unsaved answers are its own work, never counted as theirs. */
export function describeBoardChange(
  savedList: readonly string[],
  rankerList: readonly string[],
  boardList: readonly string[],
): BoardChangeCounts {
  const saved = new Set(savedList);
  const ranker = new Set(rankerList);
  const onBoard = new Set(boardList);
  return {
    added: boardList.filter((id) => !saved.has(id) && !ranker.has(id)).length,
    removed: savedList.filter((id) => !onBoard.has(id) && ranker.has(id)).length,
    reordered: !sameList(
      savedList.filter((id) => onBoard.has(id)),
      boardList.filter((id) => saved.has(id)),
    ),
  };
}

const players = (n: number) => `${n} player${n === 1 ? "" : "s"}`;

/** What the reader changed, in one sentence, or null when it cannot be said. */
export function boardChangeSummary({ counts }: BoardChange): string | null {
  if (!counts) return null;
  const parts: string[] = [];
  if (counts.added > 0) parts.push(`added ${players(counts.added)}`);
  if (counts.removed > 0) parts.push(`removed ${players(counts.removed)}`);
  if (counts.reordered) parts.push("changed the order");
  if (parts.length === 0) return null;
  const list =
    parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0];
  return `Since then you ${list}.`;
}

/** What using the Ranker's list does. `finishing` is a run that ends by saving;
 * `drewTiers` one whose tier pass lines are written as it ends. */
export function rankerChoiceText(
  { counts }: BoardChange,
  { finishing, drewTiers }: { finishing: boolean; drewTiers: boolean },
): string {
  const lines = [
    `Beacon Ranker saves its list over your board and ${finishing ? "finishes the run" : "the run carries on"}.`,
  ];
  if (!counts) {
    lines.push("Your changes to the list will be replaced.");
  } else {
    if (counts.added > 0) {
      lines.push(`${players(counts.added)} you added will be removed from the board.`);
    }
    if (counts.removed > 0) {
      lines.push(`${players(counts.removed)} you removed will come back.`);
    }
    if (counts.reordered) lines.push("Your new order will be replaced.");
    // A player added by hand that the run also placed counts as none of these.
    if (counts.added === 0 && counts.removed === 0 && !counts.reordered) {
      lines.push("Your changes to the list will be replaced.");
    }
  }
  lines.push(
    finishing && drewTiers
      ? "The tier lines from this run replace the ones on the board."
      : "Tier lines stay at their ranks, except any past the end of the list.",
  );
  return lines.join(" ");
}

/** Why the question is about a run other than the one just asked for. */
export const BOARD_NOTICE_TEXT = {
  "new-run": "Your earlier run on this board has answers that are not saved yet.",
  restart: "If you keep Beacon Ranker's list, select Start a different run again.",
} as const;

export type BoardNotice = keyof typeof BOARD_NOTICE_TEXT;

export const BOARD_CHOICE_TEXT =
  "Your board stays as it is now. This run ends, along with any answers not yet saved to the board, and you can set up a new run from your edited board.";
