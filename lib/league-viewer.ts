/**
 * Resolving whose team it is.
 *
 * Extracted verbatim from components/team-filter.tsx (formerly
 * resolveOwnerRosterId), because a server-side caller now needs the same rule
 * as the client-side team filter, and two copies of it would drift.
 *
 * The rule, in order:
 *   1. An explicit ?roster= wins when it names a team in the list.
 *   2. The viewer's Sleeper USER ID, matched against the roster's owner and
 *      then against its co-owners.
 *   3. A case-insensitive, whitespace-trimmed match of the viewer's handle
 *      against the owner's display name, and only when no owner has that name,
 *      against the co-owners' display names.
 *   4. Null.
 *
 * Step 2 exists because a Sleeper USERNAME and a Sleeper DISPLAY NAME are
 * different strings, and step 3 compares against the display name. That worked
 * only for as long as every reader arrived through League Pulse, which forwards
 * `user.display_name` into `?username=`. A SAVED handle is a username, so a
 * reader whose two names differ would have matched nobody and been told, on
 * their own league, that none of these teams is theirs. See D3 in
 * docs/saved-handle/saved-handle-plan.md.
 *
 * Step 3 stays because a guest following a shareable `?username=` link has no
 * user id to match on, and that is still the common way into a league.
 */

export type ViewerCandidate = {
  sleeperRosterId: number;
  /** league_users.display_name for this roster's owner. */
  ownerSleeperUsername: string | null;
  /** rosters.owner_user_id, which holds the Sleeper user id verbatim. */
  ownerSleeperUserId: string | null;
  /** rosters.co_owners: the Sleeper user ids sharing this roster. */
  coOwnerIds: string[];
  /** league_users.display_name for each co-owner, in the order of coOwnerIds
   * (null where the league holds no name). */
  coOwnerUsernames?: (string | null)[];
};

/**
 * Does this stored roster belong to this Sleeper account, as its owner or as
 * one of its co-owners?
 *
 * The per-roster half of the rule above, for callers that hold raw `rosters`
 * rows and an exact Sleeper user id rather than a candidate list: the league
 * list actions on the tool pages, the bid-across-leagues loader and the
 * current league action. The id is compared as stored. `co_owners` is jsonb, so
 * it is checked to be an array of strings before it is searched. An empty id
 * owns nothing.
 *
 * Which roster wins when one account holds two in a league is pickOwnRoster's
 * rule, below.
 */
export function rosterOwnedBy(
  roster: { owner_user_id: string | null; co_owners: unknown },
  sleeperUserId: string,
): boolean {
  if (!sleeperUserId) return false;
  if (roster.owner_user_id === sleeperUserId) return true;
  const co = Array.isArray(roster.co_owners) ? roster.co_owners : [];
  return co.some((c) => typeof c === "string" && c === sleeperUserId);
}

/**
 * The one roster of a league that is this account's, out of the rows given: a
 * roster they own first, then one they co-own, the lowest roster id breaking a
 * tie. Null when none of them is theirs.
 */
export function pickOwnRoster<
  T extends { owner_user_id: string | null; co_owners: unknown; sleeper_roster_id: number },
>(rows: readonly T[], sleeperUserId: string): T | null {
  const theirs = rows
    .filter((r) => rosterOwnedBy(r, sleeperUserId))
    .sort(
      (a, b) =>
        Number(b.owner_user_id === sleeperUserId) - Number(a.owner_user_id === sleeperUserId) ||
        a.sleeper_roster_id - b.sleeper_roster_id,
    );
  return theirs[0] ?? null;
}

export function matchViewerRoster(
  teams: readonly ViewerCandidate[],
  searchedUsername: string | null | undefined,
  focusedRosterId: number | null | undefined,
  viewerSleeperUserId?: string | null,
): number | null {
  // Explicit roster focus (e.g. clicking a row on Power Rankings) wins over
  // the broader "searched username" default so deep-links land on the exact
  // team the user picked even when they also have a username in the URL.
  if (focusedRosterId != null) {
    const match = teams.find((t) => t.sleeperRosterId === focusedRosterId);
    if (match) return match.sleeperRosterId;
  }

  // The Sleeper user id is exact, so it is tried before the name.
  const userId = viewerSleeperUserId?.trim();
  if (userId) {
    const owned = teams.find((t) => t.ownerSleeperUserId === userId);
    if (owned) return owned.sleeperRosterId;
    const shared = teams.find((t) => (t.coOwnerIds ?? []).includes(userId));
    if (shared) return shared.sleeperRosterId;
  }

  if (!searchedUsername || !searchedUsername.trim()) return null;
  const needle = searchedUsername.trim().toLowerCase();
  const named = (name: string | null) => (name ?? "").trim().toLowerCase() === needle;
  // Every owner name is tried before any co-owner name, so an owner always wins.
  const match =
    teams.find((t) => named(t.ownerSleeperUsername)) ??
    teams.find((t) => (t.coOwnerUsernames ?? []).some(named));
  return match ? match.sleeperRosterId : null;
}
