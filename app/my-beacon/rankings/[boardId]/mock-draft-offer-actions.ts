"use server";

/**
 * Offering a ranking board in mock drafts. Order: validate, session,
 * suspension, permission, then lib/mock-draft/public-boards.ts confirms the
 * board is the member's and writes. Turning an offer off needs no permission.
 *
 * A member who tries to offer or rename without the permission gets a plain
 * answer, not a redirect, and their offers are removed (the rule is in the
 * header of public-boards.ts).
 */

import { suspendedRefusal } from "@/lib/account-tracking/reader-access";
import {
  offerablePublishers,
  publish,
  unpublish,
  type PublishResult,
} from "@/lib/mock-draft/public-boards";
import { MAX_OFFER_LABEL_LENGTH } from "@/lib/mock-draft/offer-label";
import { cleanPublicName } from "@/lib/public-name";
import { createClient } from "@/lib/supabase/server";

export type OfferResult =
  | { ok: true; label: string | null }
  | {
      ok: false;
      error: string;
      /** The name was refused, so the name field is marked. */
      field?: "name";
      /** The board is no longer offered. */
      removed?: true;
    };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOT_FOUND = "Could not find that board.";

/** The refusal for a caller who may not change the offer, or their user id. */
async function caller(): Promise<{ userId: string } | { error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "You need to be signed in." };
  const blocked = await suspendedRefusal();
  if (blocked) return { error: blocked };
  return { userId: user.id };
}

function answer(result: PublishResult, label: string | null): OfferResult {
  if (result === "ok") return { ok: true, label };
  if (result === "not_owner") return { ok: false, error: NOT_FOUND };
  return { ok: false, error: "Could not save your change. Please try again." };
}

export async function offerBoard(boardId: string, rawLabel: string): Promise<OfferResult> {
  if (typeof boardId !== "string" || !UUID_RE.test(boardId)) {
    return { ok: false, error: NOT_FOUND };
  }
  const label = typeof rawLabel === "string" ? cleanPublicName(rawLabel) : "";
  if (!label) return { ok: false, error: "Give it a name people see.", field: "name" };
  // Counted in code points, as the database counts.
  if ([...label].length > MAX_OFFER_LABEL_LENGTH) {
    return {
      ok: false,
      error: `Use ${MAX_OFFER_LABEL_LENGTH} characters or fewer.`,
      field: "name",
    };
  }
  const who = await caller();
  if ("error" in who) return { ok: false, error: who.error };
  let permitted: boolean;
  try {
    permitted = (await offerablePublishers([who.userId])).has(who.userId);
  } catch (err) {
    console.error("[mock draft] publish permission read failed", err);
    return { ok: false, error: "Could not check your permission. Please try again." };
  }
  if (!permitted) {
    return { ok: false, error: "You can no longer offer boards in mock drafts.", removed: true };
  }
  return answer(await publish(boardId, who.userId, label), label);
}

export async function withdrawBoard(boardId: string): Promise<OfferResult> {
  if (typeof boardId !== "string" || !UUID_RE.test(boardId)) {
    return { ok: false, error: NOT_FOUND };
  }
  const who = await caller();
  if ("error" in who) return { ok: false, error: who.error };
  return answer(await unpublish(boardId, who.userId), null);
}
