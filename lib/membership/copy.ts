/**
 * Beacon Plus copy shared by more than one page. Plain data with no imports, so
 * the locked Game Plan page and the sales page can both use it.
 */

/** What the Game Plan costs a reader today, for pages that explain what the site charges for. */
export function gamePlanCostSentence(state: "free" | "before" | "on", startDate: string): string {
  if (state === "free") return "The Game Plan is free with an account.";
  if (state === "before") {
    return `The Game Plan is free until ${startDate}. From that date it is part of Beacon Plus, a paid membership.`;
  }
  return "The Game Plan is part of Beacon Plus, a paid membership.";
}

export interface BoardLimits {
  freeLimit: number;
  memberLimit: number;
}

/** Equal limits sell nothing, so no page says there is a difference. */
export const boardLimitsDiffer = (limits: BoardLimits): boolean => limits.freeLimit < limits.memberLimit;

const boards = (n: number) => `${n} ranking ${n === 1 ? "board" : "boards"}`;

/** How many ranking boards an account can have, or null while the limit is not sold. */
export function boardCostSentence(
  state: "free" | "before" | "on",
  startDate: string,
  limits: BoardLimits,
): string | null {
  if (state === "free" || !boardLimitsDiffer(limits)) return null;
  if (state === "before") {
    return `An account can have up to ${boards(limits.memberLimit)} until ${startDate}. From that date a free account can have ${limits.freeLimit}, and Beacon Plus has up to ${limits.memberLimit}.`;
  }
  return `A free account can have ${boards(limits.freeLimit)}. Beacon Plus has up to ${limits.memberLimit}.`;
}

/** Added wherever a page says what Beacon Plus does. */
export const boardBenefitSentence = (memberLimit: number): string =>
  `Beacon Plus also gives you up to ${boards(memberLimit)}.`;

/**
 * Ranking boards in mock drafts. Shared by /plus, the home offer, the cockpit
 * line, My Beacon membership and the locked Game Plan. `from` is the paywall
 * date while it is ahead.
 */
export const mockBoardsSentence = (from: string | null): string =>
  from
    ? `From ${from}, using your own rankings or a staff member's in a mock draft is part of Beacon Plus too.`
    : "With Beacon Plus you can also use your own rankings, or a staff member's, in a mock draft.";

/**
 * What happens to boards over the limit when a membership ends. `from` is the
 * date the limit starts, set only while it is still ahead.
 */
export const boardsKeptSentence = (freeLimit: number, from: string | null = null): string =>
  `If a membership ends, no board is deleted. ${from ? `From ${from}, a` : "A"} free account with more than ${freeLimit} can read and delete them, and can edit them again once it is down to ${freeLimit}.`;

export const GAME_PLAN_INCLUDES: readonly { title: string; text: string }[] = [
  {
    title: "Three things to do first",
    text: "Your priorities in order, each tied to a figure from your roster. You read the most pressing problem before anything else.",
  },
  {
    title: "Who to sell, keep and cut",
    text: "A call on every player with a market value on your roster, with a note when his price is near a recent high or low.",
  },
  {
    title: "Who to buy",
    text: "Players on other rosters who fill your weakest spots, with the manager who has each one.",
  },
  {
    title: "Trades you can send",
    text: "Up to three offers shaped for your team. Each shows both sides, the value change and how likely the other manager is to accept.",
  },
  {
    title: "Who to call",
    text: "The two managers whose rosters fit yours best, and the reason for each.",
  },
  {
    title: "Where you stand",
    text: "Grades from 1 to 10 for each position, your bench and your draft picks, ranked against the teams in your league.",
  },
];
