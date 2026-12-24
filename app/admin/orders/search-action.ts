"use server";

import type { LookupResult } from "@/components/admin/lookup-form";
import { requireAdmin } from "@/lib/admin-auth";
import { searchCustomers } from "@/lib/commerce/customers";
import { searchKind } from "@/lib/commerce/orders";
import { createAdminClient } from "@/lib/supabase/server";
import { MAX_SEARCH_CUSTOMERS, SEARCH_FAILED } from "./customer-orders";

const BASE = "/admin/orders";

/**
 * Where an order search leads. An order number or id goes in the address as it is.
 * An email address never does: the accounts it matches go there as account ids.
 */
export async function findOrdersAction(raw: unknown): Promise<LookupResult> {
  await requireAdmin(BASE);
  const text = typeof raw === "string" ? raw.trim().slice(0, 254) : "";
  const kind = searchKind(text);
  if (!kind) {
    return { error: "Type an order number, or at least two characters of an email address." };
  }
  if (kind !== "email") return { href: `${BASE}?q=${encodeURIComponent(text)}` };
  let customers;
  try {
    customers = await searchCustomers(createAdminClient(), text, MAX_SEARCH_CUSTOMERS);
  } catch {
    // Logged where it failed. A failed read is not "no such customer".
    return { error: SEARCH_FAILED };
  }
  if (customers.length === 0) return { error: "No customer has an email address containing that." };
  return { href: `${BASE}?customer=${customers.map((c) => c.userId).join(",")}` };
}
