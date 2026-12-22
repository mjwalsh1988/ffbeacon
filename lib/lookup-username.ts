/**
 * The shape a typed Sleeper username must have before a tool looks it up.
 *
 * The dot is allowed because Sleeper handles may contain one, but a run of
 * them would become a path segment in the Sleeper URL, so ".." is refused.
 * Looser than the grammar a handle must pass to be saved
 * (lib/sleeper-handle/validate.ts).
 */
const USERNAME_PATTERN = /^[A-Za-z0-9_.-]{1,64}$/;

export function isLookupUsername(username: string): boolean {
  return USERNAME_PATTERN.test(username) && !username.includes("..");
}
