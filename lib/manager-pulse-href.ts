/**
 * The address of a manager's Manager Pulse report, from a league mate's synced
 * Sleeper username. Pure, with no server imports, so a client component can
 * use it (components/trade-finder-card.tsx is bundled for the browser).
 *
 * Sleeper's own handle grammar (lowercase alphanumeric plus underscore, 1 to
 * 32 characters) is copied rather than imported from
 * lib/manager-pulse/discover.ts, which pulls in server-side fetch plumbing.
 * The handle is our own synced username, not raw input from a stranger, so the
 * pattern is a display guard, not a security boundary; the address is still
 * built with encodeURIComponent. A handle that fails the pattern has no link.
 */
const HANDLE_PATTERN = /^[a-z0-9_]{1,32}$/;

export function managerPulseHref(ownerHandle: string | null | undefined): string | null {
  if (!ownerHandle || !HANDLE_PATTERN.test(ownerHandle)) return null;
  return `/tools/manager-pulse/${encodeURIComponent(ownerHandle)}`;
}
