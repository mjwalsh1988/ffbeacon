import type { Metadata } from "next";
import { requireAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/server";
import { loadAllCoupons } from "@/lib/commerce/coupons";
import { lookupCustomers } from "@/lib/commerce/customers";
import { loadAllProducts } from "@/lib/commerce/products";
import { CouponsManager } from "@/components/admin/coupons-manager";
import { OrdersSubnav } from "@/components/admin/orders-subnav";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Coupons" };

/** Codes issued with memberships add up, so the id list is looked up in parts. */
const LOOKUP_CHUNK = 200;

async function lockedEmails(
  admin: ReturnType<typeof createAdminClient>,
  userIds: Array<string | null>,
): Promise<Map<string, string>> {
  const ids = [...new Set(userIds.filter((id): id is string => id != null))];
  const emails = new Map<string, string>();
  for (let i = 0; i < ids.length; i += LOOKUP_CHUNK) {
    for (const [id, customer] of await lookupCustomers(admin, ids.slice(i, i + LOOKUP_CHUNK))) {
      if (customer.email) emails.set(id, customer.email);
    }
  }
  return emails;
}

export default async function CouponsPage() {
  await requireAdmin("/admin/orders/coupons");
  const admin = createAdminClient();
  const [coupons, products] = await Promise.all([loadAllCoupons(admin), loadAllProducts(admin)]);
  const emails = await lockedEmails(
    admin,
    coupons.map((c) => c.locked_user_id),
  );
  // A plan is offered before it goes on sale, so its launch code can be made first.
  const choices = products.filter((p) => p.is_active || p.membership_plan != null);
  return (
    <div>
      <h1 className="ss-display text-[clamp(40px,5vw,64px)]">Coupons</h1>
      <p className="mt-4 max-w-2xl text-sm text-ink-muted">
        A code a customer types at checkout. A code that covers the whole price makes the order free and skips
        payment.
      </p>
      <OrdersSubnav />
      <CouponsManager
        coupons={coupons.map((c) => ({
          ...c,
          lockedEmail: c.locked_user_id ? (emails.get(c.locked_user_id) ?? null) : null,
        }))}
        products={choices.map((p) => ({ id: p.id, name: p.name }))}
      />
    </div>
  );
}
