/**
 * When a move WENT THROUGH, which is what the relay treats as its time.
 *
 * Sleeper's `created` is when a claim was placed or a trade was offered. A claim
 * placed on Sunday and processed on Wednesday, or an offer accepted two days
 * later, is news on the day it goes through, and `status_updated` is that day.
 * We store Sleeper's whole object in `league_transactions.metadata`, so it is
 * read from there, falling back to `created_at_sleeper` when it is absent.
 *
 * RELAY ONLY. `created_at_sleeper` keeps its meaning everywhere else: trade
 * grading, Manager Pulse and the activity log date a move by it.
 *
 * The filter runs in the database. A league season can hold more moves than one
 * capped response returns, so reading wide and filtering here would miss some,
 * and the query is already narrowed to one league, so reading the JSON costs
 * little. jsonb compares numbers as numbers.
 */

/** The PostgREST path to order by. */
export const PROCESSED_ORDER = "metadata->status_updated";

/** A PostgREST `or` filter: processed after `floorIso`. */
export function processedAfter(floorIso: string): string {
  return (
    `metadata->status_updated.gt.${Date.parse(floorIso)},` +
    `and(metadata->>status_updated.is.null,created_at_sleeper.gt."${floorIso}")`
  );
}

/** ISO time the move went through, or null when Sleeper recorded neither time. */
export function processedAt(row: {
  metadata: unknown;
  created_at_sleeper: string | null;
}): string | null {
  const raw = (row.metadata as { status_updated?: unknown } | null)?.status_updated;
  return typeof raw === "number" && raw > 0
    ? new Date(raw).toISOString()
    : row.created_at_sleeper;
}
