import { formatEastern } from "@/lib/datetime";
import type { SleeperSaveLimit } from "@/lib/sleeper-handle/types";

/**
 * The words around saving a Sleeper account, kept together so every form says
 * the same thing. The rules are enforced in the database (migration 0404).
 */

export const OWN_ACCOUNT_RULE =
  "This must be your own Sleeper username. Beacon Plus benefits you buy are locked to it.";

export const LOOKUP_STAYS_OPEN =
  "You can still look up any other username on every tool. A lookup never changes your saved account.";

/**
 * When a change opens, to the minute and with the zone. The database opens it at
 * an exact second, so a part minute is rounded up: the time given is never early.
 */
export function changeOpensAt(iso: string): string {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return formatEastern(iso);
  return formatEastern(new Date(Math.ceil(time / 60_000) * 60_000).toISOString());
}

/** What the next save costs. `limit` is null when it could not be read. */
export function limitSentence(limit: SleeperSaveLimit | null | undefined): string {
  if (!limit) {
    return "The first save on an account does not count as a change. After it you can change your account once, then once every 30 days.";
  }
  if (limit.firstSave) {
    return "This first save does not count as a change. After it you can change your account once, then once every 30 days.";
  }
  if (limit.nextChangeAt) {
    return `You have used your one change. The next change opens on ${changeOpensAt(limit.nextChangeAt)}.`;
  }
  return "You have one change available now. Once you use it, the next change opens 30 days later.";
}

/** The confirm question, in two sentences a screen reader hears on opening. */
export function confirmChangeCopy(input: {
  username: string;
  currentUsername: string | null;
  nextChangeAt: string;
}): { title: string; cost: string; benefits: string } {
  return {
    title: `Change your Sleeper account to @${input.username}?`,
    // "About", because the 30 days start when the person agrees, not when asked.
    cost: `This uses your one change. The next change opens 30 days after you agree, on about ${changeOpensAt(input.nextChangeAt)}.`,
    benefits: input.currentUsername
      ? `Any Beacon Plus benefits will apply to @${input.username}'s teams and stop applying to @${input.currentUsername}'s.`
      : `Any Beacon Plus benefits will apply only to @${input.username}'s teams.`,
  };
}

export function savedMessage(input: {
  username: string;
  nextChangeAt: string | null;
}): string {
  const saved = `Saved. Your Sleeper account is @${input.username}.`;
  return input.nextChangeAt
    ? `${saved} The next change opens on ${changeOpensAt(input.nextChangeAt)}.`
    : `${saved} You have one change available.`;
}

/**
 * Disconnecting is not a way around the limit, so it says so first.
 *
 * "Can use", not "uses": an account saved before Sleeper ids were stored has
 * nothing to compare the next save with, so the database lets that one through.
 */
export function disconnectCopy(
  username: string,
  limit: SleeperSaveLimit | null,
): { button: string; title: string; body: string } {
  const different = limit?.nextChangeAt
    ? `You cannot save a different account until ${changeOpensAt(limit.nextChangeAt)}, and disconnecting does not reset the 30 days.`
    : "Saving a different account can use your one change, and disconnecting does not give you another one.";
  return {
    button: `Disconnect @${username}`,
    title: `Disconnect @${username}?`,
    body: `Tools stop opening with your leagues, and any Beacon Plus benefits stop applying until you save an account again. Saving @${username} again does not use a change, but you cannot save it if another FF Beacon account has saved it first. ${different}`,
  };
}
