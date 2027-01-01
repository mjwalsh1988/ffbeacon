/**
 * Owns the public name of a board offered in mock drafts: its longest length
 * (the database check) and the name the field starts with. Pure.
 */

export const MAX_OFFER_LABEL_LENGTH = 60;

const SUFFIX = "'s Rankings";

/** "{Name}'s Rankings", with the name cut so the whole label fits. */
export function defaultOfferLabel(displayName: string): string {
  const room = MAX_OFFER_LABEL_LENGTH - SUFFIX.length;
  return `${[...displayName].slice(0, room).join("").trim()}${SUFFIX}`;
}
