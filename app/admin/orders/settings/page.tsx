import type { Metadata } from "next";
import { requireAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/server";
import { readCommerceSettingsStrict } from "@/lib/commerce/settings";
import { CommerceSettingsManager } from "@/components/admin/commerce-settings-manager";
import { OrdersSubnav } from "@/components/admin/orders-subnav";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Store settings" };

export default async function OrderSettingsPage() {
  await requireAdmin("/admin/orders/settings");
  // The form is what gets saved back, so it is read fresh and never from the memo.
  const read = await readCommerceSettingsStrict(createAdminClient()).catch((err) => {
    console.error("[commerce] settings page read failed", err instanceof Error ? err.message : err);
    return null;
  });
  return (
    <div>
      <h1 className="ss-display text-[clamp(40px,5vw,64px)]">Store settings</h1>
      <p className="mt-4 max-w-2xl text-sm text-ink-muted">
        Whether reviews are on sale, how they are paid for, and who hears about what. A save lands within a minute.
      </p>
      <OrdersSubnav />
      {!read ? (
        <p role="alert" className="mt-4 max-w-2xl font-bold text-flare-ink">
          The settings could not be read. Reload the page to try again.
        </p>
      ) : (
        <>
          {read.unreadable && (
            <p role="alert" className="mt-4 max-w-2xl font-bold text-flare-ink">
              The saved settings are not valid, so the store is using the defaults shown here. Saving replaces what
              is stored.
            </p>
          )}
          <CommerceSettingsManager initialSettings={read.settings} />
        </>
      )}
    </div>
  );
}
