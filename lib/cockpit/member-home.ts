/**
 * The pure rules of the member home on "/" (CK-T132). No reads, no React, so
 * every rule here is tested on its own (member-home.test.ts).
 */

export type HomeKind = "marketing" | "cockpit";

/**
 * Whether the home page has to ask the session at all.
 *
 * The switch off, or no auth cookie on the request, answers on its own: the
 * marketing page, with no added read. That is what every crawler and every
 * signed-out reader gets. Only the switch on AND a cookie is worth a session
 * read.
 */
export function homeNeedsSessionCheck(
  switchOn: boolean,
  hasAuthCookie: boolean,
): boolean {
  return switchOn && hasAuthCookie;
}

/**
 * Which home this reader gets.
 *
 * The cockpit home needs all three: the switch on, the cookie hint, and a
 * session that says the reader really is signed in. The cookie is a hint and
 * can be stale or forged, so it never renders member content alone, and a
 * session check that could not be made (null) is not a signed-in reader.
 */
export function whichHome({
  switchOn,
  hasAuthCookie,
  signedIn,
}: {
  switchOn: boolean;
  hasAuthCookie: boolean;
  signedIn: boolean | null;
}): HomeKind {
  return switchOn && hasAuthCookie && signedIn === true
    ? "cockpit"
    : "marketing";
}

/** The h1: the reader's first name when one is saved, trimmed. */
export function cockpitGreeting(firstName: string | null | undefined): string {
  const name = typeof firstName === "string" ? firstName.trim() : "";
  return name ? `Welcome back, ${name}.` : "Welcome back.";
}

/** The line under the h1 once the league count is known. */
export function leagueCountLine(count: number): string {
  return count === 1
    ? "1 league this season."
    : `${count} leagues this season.`;
}

/**
 * What the league area of the cockpit home shows.
 *
 * - unread: the saved username could not be read. Says so, and offers no form.
 * - unsaved: no Sleeper username saved. The one-step form.
 * - handle-failed: a username is saved but Sleeper could not confirm an id for
 *   it. No league request was made.
 * - leagues-failed: the Sleeper league request itself failed. Never shown as
 *   an empty list.
 * - empty: Sleeper answered with no leagues for the season.
 * - list: the league table.
 */
export type MemberHomeState =
  | "unread"
  | "unsaved"
  | "handle-failed"
  | "leagues-failed"
  | "empty"
  | "list";

export function memberHomeState(result: {
  handle: unknown | null;
  handleReadFailed?: true;
  handleLookupFailed: boolean;
  leaguesFailed: boolean;
  leagues: readonly unknown[];
}): MemberHomeState {
  if (!result.handle) return result.handleReadFailed ? "unread" : "unsaved";
  if (result.handleLookupFailed) return "handle-failed";
  if (result.leaguesFailed) return "leagues-failed";
  return result.leagues.length === 0 ? "empty" : "list";
}

/**
 * The count line for a loader result, or null when there is no count to give:
 * nothing saved, a saved handle that could not be read, a failed handle lookup, or a failed league request. A failure
 * is never counted as zero leagues.
 */
export function leagueCountLineFor(
  result: Parameters<typeof memberHomeState>[0] | null,
): string | null {
  if (!result) return null;
  const state = memberHomeState(result);
  return state === "empty" || state === "list"
    ? leagueCountLine(result.leagues.length)
    : null;
}

/**
 * The id of the one-step form's heading. The league area watches for it to
 * leave after a save (components/cockpit/cockpit-league-area.tsx), so the
 * form and the watcher share the one id from here.
 */
export const COCKPIT_SAVE_HEADING_ID = "cockpit-save-heading";

/** The line focus moves to once a saved username has swapped the form away. */
export const COCKPIT_SAVED_LINE = "Username saved. Your leagues load below.";

/** Where a member whose session ended signs in again, coming back to "/". */
export const COCKPIT_SIGN_IN_HREF = "/login?next=%2F";

/** The "No league needed" row, in order. */
export const NO_LEAGUE_LINKS = [
  { label: "Player rankings", href: "/rankings" },
  { label: "Build your own rankings", href: "/tools/custom-rankings" },
  { label: "Trade calculator", href: "/tools/trade-calculator" },
  {
    label: "Track a draft that is not on Sleeper",
    href: "/my-beacon/draft-tracker",
  },
  { label: "Scout a manager", href: "/tools/manager-pulse" },
  { label: "All tools", href: "/tools" },
] as const;
