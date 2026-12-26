/**
 * Open a brief_correction moderation row for each retracted Relay a published
 * edition quotes. A Relay retracted after publishing gets its row from
 * setRelayStatus; this covers one retracted before the edition went out.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { JsonColumn } from "@/lib/json-column";

export interface RetractedRelay {
  id: string;
  ingestion_id: string;
  headline: string;
  status_reason: string | null;
}

/** Null when every row is there; otherwise the first database message. */
export async function openRetractedCorrections(
  admin: SupabaseClient<Database>,
  articleId: string,
  relays: RetractedRelay[],
): Promise<string | null> {
  let failure: string | null = null;
  for (const relay of relays) {
    const { data: open } = await admin
      .from("beacon_brief_moderation")
      .select("id")
      .eq("article_id", articleId)
      .eq("type", "brief_correction")
      .eq("status", "pending")
      .filter("detail->>relay_id", "eq", relay.id)
      .limit(1);
    if (open && open.length > 0) continue;
    const { error } = await admin.from("beacon_brief_moderation").insert({
      article_id: articleId,
      ingestion_id: relay.ingestion_id,
      type: "brief_correction",
      status: "pending",
      detail: {
        relay_id: relay.id,
        headline: relay.headline,
        reason: relay.status_reason ?? "",
      } as unknown as JsonColumn,
    });
    if (error) failure ??= error.message;
  }
  return failure;
}
