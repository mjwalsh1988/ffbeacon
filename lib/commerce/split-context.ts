/**
 * Takes the full Game Plan view out of a stored order context. Orders placed
 * before order_admin_snapshots (migration 0400) keep it at blueprint.view,
 * where the customer who owns the order can read it.
 *
 * Pure, with no imports, so the one-time backfill script can use it.
 */
export type SplitContext = {
  /** The same context with blueprint.view removed and nothing else changed. */
  context: Record<string, unknown>;
  view: Record<string, unknown>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Null when there is no view to move, so a second run leaves the order alone. */
export function splitBlueprintView(context: unknown): SplitContext | null {
  if (!isRecord(context) || !isRecord(context.blueprint)) return null;
  const { view, ...blueprint } = context.blueprint;
  if (!isRecord(view)) return null;
  return { context: { ...context, blueprint }, view };
}
