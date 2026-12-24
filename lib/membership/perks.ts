/**
 * The free team review a paid membership includes, and its code.
 *
 *   - A paid year includes a Premium Review.
 *   - A season pass at full price includes a Basic Review. A reduced one does
 *     only when the buyer switched the review add-on on.
 *   - Monthly includes none.
 *   - A membership a coupon alone made free includes none, on any plan. The
 *     only review it has is one bought as an add-on.
 *
 * The code is "PLUS" and 10 characters from an alphabet without I, L, O, 0 and
 * 1, so it can be read aloud and typed without mistakes. The caller supplies the
 * random bytes, which keeps this module pure.
 */

import type { MembershipSettings } from "./default-settings";
import type { IncludedReview, MembershipPlan } from "./types";

export function includedReviewFor(input: {
  plan: MembershipPlan;
  seasonReduced: boolean;
  reviewAddOn: boolean;
  freeByCoupon?: boolean;
  addOnKind?: IncludedReview | null;
}): IncludedReview | null {
  if (input.freeByCoupon) return input.addOnKind ?? null;
  if (input.plan === "yearly") return "premium";
  if (input.plan === "season" && (!input.seasonReduced || input.reviewAddOn)) return "basic";
  return null;
}

/** The product the included review is redeemed against. */
export function perkProductSlug(kind: IncludedReview, settings: MembershipSettings): string {
  return kind === "basic" ? settings.perks.season : settings.perks.yearly;
}

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const RANDOM_LENGTH = 10;

export function generatePerkCode(randomBytes: Uint8Array): string {
  if (randomBytes.length < RANDOM_LENGTH) {
    throw new Error(`A review code needs ${RANDOM_LENGTH} random bytes.`);
  }
  let code = "PLUS";
  for (let i = 0; i < RANDOM_LENGTH; i += 1) {
    code += ALPHABET[randomBytes[i] % ALPHABET.length];
  }
  return code;
}
