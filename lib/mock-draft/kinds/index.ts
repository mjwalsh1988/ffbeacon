/**
 * The draft kind registry. A new kind is added here and in DRAFT_KIND_SLUGS;
 * the room, clock and events never name a kind.
 */

import { DRAFT_KIND_SLUGS, type DraftKind, type DraftKindSlug } from "../types";
import { dynastyStartupKind } from "./dynasty-startup";

const KINDS: Record<DraftKindSlug, DraftKind> = {
  "dynasty-startup": dynastyStartupKind,
};

export function isKindSlug(slug: string): slug is DraftKindSlug {
  return (DRAFT_KIND_SLUGS as readonly string[]).includes(slug);
}

/** Null for a slug that is not a known kind. */
export function getKind(slug: string): DraftKind | null {
  return isKindSlug(slug) ? KINDS[slug] : null;
}
