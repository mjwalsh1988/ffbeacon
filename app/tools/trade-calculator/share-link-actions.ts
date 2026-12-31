"use server";

/**
 * Taking a public Signal Check link back.
 *
 * signal_check_analyses has no client update policy, so the write goes through
 * the service role. The user_id match against the signed-in session is what
 * limits it to the member who made the link. A link made by a guest has no
 * owner and cannot be turned off here.
 *
 * The row is kept and only stops being public: a Trade Review can still be
 * ordered on it by its owner (lib/commerce/context.ts).
 */

import { suspendedRefusal } from "@/lib/account-tracking/reader-access";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import { createAdminClient, createClient } from "@/lib/supabase/server";

const FAILED = "We could not turn off this link. Please try again.";

// Also what a limit that could not be read says, so it names no cause.
const BUSY = "We could not turn off this link right now. Wait a minute, then try again.";

export type TurnOffShareLinkResult = { ok: true } | { ok: false; error: string };

export async function turnOffShareLink(shareId: unknown): Promise<TurnOffShareLinkResult> {
  if (typeof shareId !== "string" || !shareId || shareId.length > 64) {
    return { ok: false, error: FAILED };
  }
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in to turn off this link." };
  const blocked = await suspendedRefusal();
  if (blocked) return { ok: false, error: blocked };
  if (!(await claimRateLimitSlot({ bucket: "signal-check-share-off", max: 10, windowSeconds: 60 }))) {
    return { ok: false, error: BUSY };
  }

  const { data, error } = await createAdminClient()
    .from("signal_check_analyses")
    .update({ is_public: false })
    .eq("public_share_id", shareId)
    .eq("user_id", user.id)
    .select("id");
  if (error) {
    console.error("[signal-check] turning off a share link failed", error.message);
    return { ok: false, error: FAILED };
  }
  if (!data || data.length === 0) {
    return { ok: false, error: "We could not find a link of yours to turn off." };
  }
  // No revalidatePath: it would swap the page the reader is on for "not found"
  // before they hear that it worked. The page is rendered on every request.
  return { ok: true };
}
