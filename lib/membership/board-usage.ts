/**
 * How many ranking boards an account has against how many it can have, and the
 * sentences about it. Pure, so the pages, the server actions and the tests
 * share one rule. The reads are in board-limit.ts.
 */

import type { BoardLimits } from "./copy";

export interface BoardLimit extends BoardLimits {
  /** "everyone": the limit is not sold, and every account has the member limit. */
  plan: "everyone" | "free" | "member";
  /** What this account can have. */
  limit: number;
}

export interface BoardUsage extends BoardLimit {
  count: number;
}

const WHO: Record<BoardLimit["plan"], string> = {
  everyone: "an account",
  free: "a free account",
  member: "a Beacon Plus member",
};

const boards = (n: number) => `${n} ${n === 1 ? "board" : "boards"}`;

export const canAddBoard = (u: BoardUsage): boolean => u.count < u.limit;

/**
 * How many boards must go before the rest can be edited. Zero while the limit is
 * not sold, so switching the feature off never locks anyone.
 */
export const boardsToDelete = (u: BoardUsage): number =>
  u.plan === "everyone" ? 0 : Math.max(0, u.count - u.limit);

export const usageText = (u: BoardUsage): string => `${u.count} of ${boards(u.limit)} used`;

/** "You have 3 boards, and a free account can have 2." */
export const limitFact = (u: BoardUsage): string =>
  `You have ${boards(u.count)}, and ${WHO[u.plan]} can have ${u.limit}.`;

/** How many to delete before one more fits. */
export const roomNeeded = (u: BoardUsage): string => boards(Math.max(1, u.count - u.limit + 1));

export const createRefusal = (u: BoardUsage): string =>
  `${limitFact(u)} Delete ${roomNeeded(u)} on My Rankings to make room for another.`;

export const lockedSentence = (u: BoardUsage): string =>
  `${limitFact(u)} Your boards are locked until you delete ${boards(boardsToDelete(u))} on My Rankings. You can still open and read every board.`;

/** createRefusal for someone whose guest board is waiting. */
export const claimRefusal = (u: BoardUsage, retentionHours: number): string =>
  `${limitFact(u)} Delete ${roomNeeded(u)} on My Rankings, then come back here to keep your guest board. It is still deleted ${retentionHours} hours after your last change.`;

/** For a page, where nothing was being changed. */
export const LIMIT_UNREAD_PAGE = "We could not check your board limit right now. Reload this page to try again.";

export const LIMIT_UNREAD =
  "We could not check your board limit right now, so nothing was changed. Try again in a moment.";
