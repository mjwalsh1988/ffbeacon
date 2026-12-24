/**
 * One-time backfill: move the full Game Plan view of older team review orders
 * out of orders.context (readable by the customer) into order_admin_snapshots
 * (service role only, migration 0400).
 *
 * ONE-TIME and never scheduled. Run it only after the code that reads the new
 * table is live. Each order's copy is saved before its view key is removed, and
 * an order with no view is skipped, so a second run changes nothing.
 *
 * Run:
 *   npm run backfill:order-snapshots
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { pathToFileURL } from "node:url";
import { splitBlueprintView } from "../lib/commerce/split-context";
import type { Database } from "../lib/database.types";
import type { JsonColumn } from "../lib/json-column";
import { getServiceClient } from "./_supabase";

/** Small, because a context that still holds a view is large. */
const PAGE = 200;

export async function backfillOrderSnapshots(client: SupabaseClient<Database>) {
  const counts = { scanned: 0, moved: 0, failed: 0 };
  // Every order, by id: filtering on the view would shrink the set while paging
  // through it, which skips rows.
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await client
      .from("orders")
      .select("id, context")
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`orders read failed: ${error.message}`);

    for (const row of data) {
      counts.scanned += 1;
      const split = splitBlueprintView(row.context);
      if (!split) continue;

      const saved = await client
        .from("order_admin_snapshots")
        .upsert(
          { order_id: row.id, blueprint_view: split.view as unknown as JsonColumn },
          { onConflict: "order_id" },
        );
      const failure =
        saved.error ??
        (
          await client
            .from("orders")
            .update({ context: split.context as unknown as JsonColumn })
            .eq("id", row.id)
        ).error;
      if (failure) {
        counts.failed += 1;
        console.error(`order ${row.id}: ${failure.message}`);
      } else {
        counts.moved += 1;
      }
    }

    if (data.length < PAGE) return counts;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  backfillOrderSnapshots(getServiceClient())
    .then(({ scanned, moved, failed }) => {
      console.log(`Orders scanned: ${scanned}. Moved: ${moved}. Failed: ${failed}.`);
      if (failed > 0) process.exitCode = 1;
    })
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}
