/**
 * The preview text of a shared trade grade (/tools/trade-calculator/v/[shareId]).
 * Pure.
 */

import type { PublicSharePayload } from "./types";

const DESCRIPTION_MAX = 200;
const NAMES_PER_SIDE = 4;

/** The explanation, cut after a whole word when it is too long. */
export function shareDescription(explanation: string, max = DESCRIPTION_MAX): string {
  const text = explanation.trim();
  if (text.length <= max) return text;
  // One past the limit, so a word ending exactly on it is kept.
  const head = text.slice(0, max - 2);
  const space = head.lastIndexOf(" ");
  const cut = space > 0 ? head.slice(0, space) : text.slice(0, max - 3);
  return `${cut.replace(/[\s,;:.]+$/, "")}...`;
}

/** Says what is on each side of the trade, for the picture's text description. */
export function shareImageAlt(payload: PublicSharePayload): string {
  const sides = payload.sides.map((side) => {
    const names = side.assets.map((asset) => asset.name);
    const shown = names.slice(0, NAMES_PER_SIDE);
    const rest = names.length - shown.length;
    const list = shown.length ? shown.join(", ") : "nothing";
    const label = side.teamLabel || `Side ${side.side.toUpperCase()}`;
    return `${label}: ${list}${rest > 0 ? `, plus ${rest} more` : ""}.`;
  });
  return [`FF Beacon trade grade: ${payload.verdictLabel.replace(/\.$/, "")}.`, ...sides].join(" ");
}
