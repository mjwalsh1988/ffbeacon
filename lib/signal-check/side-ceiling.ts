/**
 * The longest trade side a public schema is ever asked to read. A schema checks
 * every item and keeps every problem it finds, so a huge list is refused by
 * length first. This is not the trade limit: each tool enforces its own, with
 * its own message. Keep this far above those.
 *
 * Still needed after zod is upgraded to 4.6.6 or later: that version stops early
 * only on an array that has a maximum, and the shared Signal Check sides have
 * none (saved admin test cases are read with the same schema).
 */
export const TRADE_SIDE_CEILING = 200;

/** True when any named list on the untrusted value is longer than the ceiling. */
export function hasOversizedSide(value: unknown, keys: readonly string[]): boolean {
  if (!value || typeof value !== "object") return false;
  return keys.some((key) => {
    const side = (value as Record<string, unknown>)[key];
    return Array.isArray(side) && side.length > TRADE_SIDE_CEILING;
  });
}
