/**
 * The pure half of the pick pricing rule (lib/pick-pricing.ts loads the
 * prices). Safe to import from a client component.
 */

export type PickSource = { slug: string; display: string };

export type PickSlot = "early" | "mid" | "late";

export type PickPricing = {
  /** The reader's source, newest prices keyed season|round|position. */
  own: Record<string, number>;
  /** FF Beacon's, for the picks `own` lacks. Empty for an FF Beacon reader. */
  backup: Record<string, number>;
  /** Who `backup` belongs to. Null when there is no backup to use. */
  backupSource: PickSource | null;
};

export type PickPrice = {
  value: number;
  /** Set when this pick was priced by a source other than the reader's. */
  substitute: PickSource | null;
};

function read(
  prices: Record<string, number>,
  season: number,
  round: number,
  position: string,
): number | null {
  const value = prices[`${season}|${round}|${position}`] ?? prices[`${season}|${round}|mid`];
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : null;
}

/**
 * One pick's price: the reader's source (the slot, then the round's mid), else
 * FF Beacon the same way. Null means no market value, never a price of zero.
 */
export function pickPrice(
  pricing: PickPricing,
  season: number,
  round: number,
  position: PickSlot | "unknown",
): PickPrice | null {
  const own = read(pricing.own, season, round, position);
  if (own !== null) return { value: own, substitute: null };
  if (!pricing.backupSource) return null;
  const backup = read(pricing.backup, season, round, position);
  return backup === null ? null : { value: backup, substitute: pricing.backupSource };
}

/** False when the reader's source prices no pick at all on this board. */
export function pricesAnyPick(pricing: PickPricing): boolean {
  return Object.keys(pricing.own).length > 0;
}

/** Whether any of these assets is one of the listed picks. */
export function usesPickFrom(
  assets: readonly object[],
  keys: readonly string[] | undefined,
): boolean {
  if (!keys?.length) return false;
  return assets.some((a) => "key" in a && keys.includes(a.key as string));
}
