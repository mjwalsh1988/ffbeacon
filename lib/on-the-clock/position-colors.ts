/**
 * Position color coding for On The Clock.
 *
 * One tag style per positional group, mapped to the shared ss-tag classes in
 * app/globals.css (QB ink, RB violet, WR outline, TE lamp, K and DEF dashed,
 * DL double, LB dotted, DB wash). Every place that uses a tag also names the
 * position in text, so nothing is color-only. Cells and rows are flat; the
 * tag carries the position.
 */

import { foldDefenderPosition } from "@/lib/site";

export type PositionColorKey = "QB" | "RB" | "WR" | "TE" | "K" | "DEF";

/** Coerce a raw Sleeper/FF Beacon position string to one of the six color keys. */
export function normalizePositionColor(pos: string | null | undefined): PositionColorKey | null {
  const p = (pos ?? "").toUpperCase();
  if (p === "QB" || p === "RB" || p === "WR" || p === "TE" || p === "K") return p;
  if (p === "DEF" || p === "DST") return "DEF";
  if (p === "PK") return "K";
  return null;
}

/**
 * The three individual defensive positions. Kept apart from PositionColorKey
 * on purpose: the draft tracker types its board positions AS PositionColorKey
 * and stays offense-only (plan R-11), so widening that type would quietly put
 * defenders on the draft board. Anything that wants a defender chip calls
 * positionColorKey() or positionBadgeClass() instead.
 */
export type IdpColorKey = "DL" | "LB" | "DB";
export type AnyPositionColorKey = PositionColorKey | IdpColorKey;

/**
 * Like normalizePositionColor, and also resolves a defender, including the
 * sub-position labels Sleeper puts on a player object (DE, DT, NT, ILB, OLB,
 * CB, S, SS, FS) to the fantasy position a league starts him at.
 */
export function positionColorKey(pos: string | null | undefined): AnyPositionColorKey | null {
  const six = normalizePositionColor(pos);
  if (six) return six;
  // The one defender fold (lib/site.ts), shared with the players sync and the
  // IDP guide so the three can never disagree about what "OLB" is.
  return foldDefenderPosition(pos);
}

/** A square position tag: the fill or border style differs per position, not just the letters. */
export const POSITION_BADGE: Record<AnyPositionColorKey, string> = {
  QB: "ss-tag ss-tag-ink",
  RB: "ss-tag ss-tag-violet",
  WR: "ss-tag",
  TE: "ss-tag ss-tag-lamp",
  K: "ss-tag ss-tag-dashed",
  DEF: "ss-tag ss-tag-dashed",
  DL: "ss-tag ss-tag-double",
  LB: "ss-tag ss-tag-dotted",
  DB: "ss-tag ss-tag-wash",
};

/** Board view: a drafted cell is flat; the position shows in its tag, not a tint. */
export const POSITION_CELL: Record<AnyPositionColorKey, string> = {
  QB: "bg-ground",
  RB: "bg-ground",
  WR: "bg-ground",
  TE: "bg-ground",
  K: "bg-ground",
  DEF: "bg-ground",
  DL: "bg-ground",
  LB: "bg-ground",
  DB: "bg-ground",
};

/** List view: a drafted row is flat; the position shows in its tag. */
export const POSITION_ROW: Record<AnyPositionColorKey, string> = {
  QB: "bg-ground",
  RB: "bg-ground",
  WR: "bg-ground",
  TE: "bg-ground",
  K: "bg-ground",
  DEF: "bg-ground",
  DL: "bg-ground",
  LB: "bg-ground",
  DB: "bg-ground",
};

/** Neutral fallback classes when a position cannot be mapped (e.g. unknown slot). */
export const POSITION_BADGE_FALLBACK = "ss-tag";
export const POSITION_CELL_FALLBACK = "bg-wash";
