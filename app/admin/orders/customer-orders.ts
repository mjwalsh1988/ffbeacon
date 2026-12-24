import type { SupabaseClient } from "@supabase/supabase-js";
import { ORDER_PAGE_SIZE, type OrderListRow, type OrderPage } from "@/lib/commerce/orders";
import type { Database } from "@/lib/database.types";

/** The most accounts one email search carries in an address. */
export const MAX_SEARCH_CUSTOMERS = 50;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** The columns a list row draws, the same as listOrdersForAdmin reads. */
const COLUMNS =
  "id, order_number, user_id, amount_cents, refunded_cents, payment_method, payment_status, fulfillment_status, dispute_status, livemode, due_at, delivered_at, created_at, product_name:product_snapshot->>name, team_name:context->>teamName, league_name:context->>leagueName, summary:context->>summary";

/** The account ids in a `customer` parameter. Anything else in it is dropped. */
export function customerIdsFrom(raw: string | undefined): string[] {
  const ids = (raw ?? "").toLowerCase().split(",").filter((id) => UUID.test(id));
  return [...new Set(ids)].slice(0, MAX_SEARCH_CUSTOMERS);
}

/** These accounts' orders, newest first. Service role, admin pages only. */
export async function loadCustomerOrders(
  admin: SupabaseClient<Database>,
  customerIds: string[],
  page: number,
): Promise<OrderPage> {
  const from = (page - 1) * ORDER_PAGE_SIZE;
  const { data, count, error } = await admin
    .from("orders")
    .select(COLUMNS, { count: "exact" })
    .in("user_id", customerIds)
    .order("created_at", { ascending: false })
    .order("id")
    .range(from, from + ORDER_PAGE_SIZE - 1);
  if (error) console.error("[orders] customer orders failed", error.message);
  return {
    rows: (data ?? []) as unknown as OrderListRow[],
    total: count ?? 0,
    pageSize: ORDER_PAGE_SIZE,
  };
}
