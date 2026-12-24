import "server-only";

/**
 * The full Game Plan a team review was ordered against. It lives in
 * order_admin_snapshots (service role only), never on the order row, which its
 * customer can read. Both functions take the service role client; a caller that
 * reads must have passed the admin check first.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { JsonColumn } from "@/lib/json-column";
import type { BlueprintView } from "@/lib/league-blueprint/types";
import { insertEvent } from "./orders";

type Client = SupabaseClient<Database>;

/**
 * Called once the order row exists. A failure never fails the order: it is
 * logged and noted on the order for the admin.
 */
export async function saveOrderBlueprintView(
  admin: Client,
  orderId: string,
  view: BlueprintView | null,
): Promise<void> {
  if (!view) return;
  const { error } = await admin
    .from("order_admin_snapshots")
    .upsert(
      { order_id: orderId, blueprint_view: view as unknown as JsonColumn },
      { onConflict: "order_id" },
    );
  if (!error) return;
  console.error("[orders] game plan copy write failed", orderId, error.message);
  await insertEvent(admin, {
    orderId,
    kind: "note",
    actor: "system",
    visible: false,
    title: "Game Plan copy was not saved",
    body: "The order stands. The Game Plan as it was at order time could not be stored.",
  });
}

/**
 * `legacy` is context.blueprint.view, present only on an order the backfill has
 * not moved yet.
 */
export async function loadOrderBlueprintView(
  admin: Client,
  orderId: string,
  legacy?: BlueprintView | null,
): Promise<BlueprintView | null> {
  const { data, error } = await admin
    .from("order_admin_snapshots")
    .select("blueprint_view")
    .eq("order_id", orderId)
    .maybeSingle();
  if (error) console.error("[orders] game plan copy read failed", orderId, error.message);
  return (data?.blueprint_view as unknown as BlueprintView | undefined) ?? legacy ?? null;
}
