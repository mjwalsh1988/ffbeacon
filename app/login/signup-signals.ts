/**
 * The two things the sign-up form reports about how it was filled in.
 *
 * Pure, and report only. Nothing that calls these may use the answer to stop,
 * slow or change a sign-up: a filled trap is written down for an admin to read
 * (app/login/actions.ts) and the person, or the script, signs up all the same.
 */

/** Whether the hidden trap field holds anything at all. */
export function trapWasFilled(value: string | null | undefined): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Whole seconds between the form appearing and now, or null when the form
 * never recorded when it appeared.
 */
export function secondsSince(startedAtMs: number | null | undefined, nowMs: number): number | null {
  if (typeof startedAtMs !== "number" || !Number.isFinite(startedAtMs)) return null;
  const seconds = Math.floor((nowMs - startedAtMs) / 1000);
  if (!Number.isFinite(seconds)) return null;
  return Math.min(86_400, Math.max(0, seconds));
}
