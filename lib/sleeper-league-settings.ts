/**
 * Typed accessors for `user_preferences.sleeper_league_settings` (jsonb).
 *
 * Migration 0028 consolidated everything Sleeper-related into one jsonb
 * column so we stop accumulating per-feature columns. Use these helpers
 * everywhere instead of poking at the jsonb directly so the shape stays
 * consistent and we never accidentally clobber sibling keys.
 *
 * Shape (kept in sync with the column comments in migrations 0028 and 0268):
 *   {
 *     username?: string,                  // linked Sleeper handle, lowercased
 *     sleeper_user_id?: string,           // resolved from Sleeper at save time
 *     sleeper_display_name?: string,      // from Sleeper at save time
 *     sleeper_avatar?: string | null,     // Sleeper avatar id at save time
 *     handle_verified_at?: string,        // ISO time of the last resolution
 *   }
 *
 * The five identity keys are written only by the save_sleeper_account function
 * (migration 0404), after the handle resolved on Sleeper. They are read only
 * through lib/sleeper-handle/resolve.ts; lib/sleeper-handle/guard.test.ts
 * fails the suite on any other read.
 */
export type SleeperLeagueSettings = {
  username?: string | null;
  sleeper_user_id?: string | null;
  sleeper_display_name?: string | null;
  sleeper_avatar?: string | null;
  handle_verified_at?: string | null;
};

/** The keys migration 0268 documents beside `username`, all plain strings. */
const IDENTITY_KEYS = [
  "sleeper_user_id",
  "sleeper_display_name",
  "sleeper_avatar",
  "handle_verified_at",
] as const;

/** Sleeper user ids are digit strings. This one reaches a URL path segment. */
const SLEEPER_USER_ID_PATTERN = /^[0-9]{1,32}$/;

/** Matches lib/sleeper-avatar-url.ts, which builds the URL from this value. */
const SLEEPER_AVATAR_ID_PATTERN = /^[A-Za-z0-9]{1,64}$/;

/**
 * Coerce an unknown jsonb value into the typed settings shape. Treats
 * anything that isn't a plain object (null, array, string, etc.) as an
 * empty settings record so callers never need to defensively type-check.
 */
export function parseSleeperLeagueSettings(value: unknown): SleeperLeagueSettings {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  const record = value as Record<string, unknown>;
  const out: SleeperLeagueSettings = {};

  if (typeof record.username === "string" && record.username.length > 0) {
    out.username = record.username;
  } else if (record.username === null) {
    out.username = null;
  }

  // The four identity keys coerce the way `username` does: a non-empty string
  // is kept, an explicit null is kept as a clear, anything else is dropped so a
  // hostile or half-written jsonb cannot reach a consumer.
  //
  // Two of them are additionally shape-checked. Every value stored since
  // migration 0323 is one Sleeper itself returned, and older rows may hold
  // anything: `sleeper_user_id` reaches a URL path segment and `sleeper_avatar`
  // reaches an image URL, so both are checked at the one door every read uses.
  for (const key of IDENTITY_KEYS) {
    const value = record[key];
    if (typeof value === "string" && value.length > 0) {
      if (key === "sleeper_user_id" && !SLEEPER_USER_ID_PATTERN.test(value)) continue;
      if (key === "sleeper_avatar" && !SLEEPER_AVATAR_ID_PATTERN.test(value)) continue;
      out[key] = value;
    } else if (value === null) {
      out[key] = null;
    }
  }

  return out;
}
