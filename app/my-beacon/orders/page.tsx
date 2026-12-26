import { readerAccess } from "@/lib/account-tracking/reader-access";
import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/commerce/constants";
import { listOrdersForOwner, loadOwnerFigures } from "@/lib/commerce/orders";
import { Panel } from "@/components/dashboard-panel";
import { Pager } from "@/components/admin/pager";
import { FigureTile } from "@/components/commerce/figure-tile";
import { OrderList } from "@/components/commerce/order-list";
import { SuspendedOrderNote } from "@/components/commerce/suspended-order-note";
import { memberOrdersSummary } from "@/components/membership/member-orders-summary";

export const metadata: Metadata = {
  // Absolute: this page stays open to a suspended account, whose layout
  // otherwise renames every tab (app/my-beacon/layout.tsx).
  title: { absolute: "Orders | My Beacon" },
  description: "Every review and membership you have bought, its receipt, and where it is right now.",
  robots: { index: false, follow: false },
};

const NOT_AVAILABLE = "Not available";

/** Reads go through the session client, so RLS scopes them to this reader. */
export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const sp = await searchParams;
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);

  // The layout draws no masthead for a suspended account, so the h1 is here.
  const reader = await readerAccess();
  const suspended = reader.state === "suspended";
  const supabase = await createClient();
  const [list, figures] = await Promise.all([listOrdersForOwner(supabase, page), loadOwnerFigures(supabase)]);
  const totalPages = Math.max(1, Math.ceil(list.total / list.pageSize));
  const membership = await memberOrdersSummary(supabase);

  return (
    <>
      {suspended && (
        <>
          <h1 className="ss-display mb-4 text-[clamp(40px,5.5vw,72px)] text-ink">Your orders</h1>
          <SuspendedOrderNote>This account is suspended, so orders cannot be placed or changed.</SuspendedOrderNote>
        </>
      )}
      {membership && <div className="mb-12">{membership}</div>}
      <Panel eyebrow="Yours" title="Orders" helper="Every review and membership you have bought, and where it is.">
        {list.failed ? (
          <p className="text-sm leading-relaxed text-ink">
            We could not load your orders. Reload the page to try again.
          </p>
        ) : list.total === 0 ? (
          suspended ? (
            <p className="text-sm leading-relaxed text-ink-muted">No orders on this account.</p>
          ) : (
            <p className="text-sm leading-relaxed text-ink-muted">
              No orders yet. A Personal Team Review starts from any team&apos;s Game Plan in League Pulse, and a Trade
              Review from any result in the trade calculator.{" "}
              <Link
                href="/tools/league-pulse"
                className="inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-2 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                Open League Pulse
              </Link>
            </p>
          )
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3">
              <FigureTile
                label="Open"
                value={figures.open ?? NOT_AVAILABLE}
                tone="cyan"
                compact={figures.open === null}
                srSuffix={figures.open === null ? undefined : figures.open === 1 ? "order" : "orders"}
              />
              <FigureTile
                label="Reviews delivered"
                value={figures.delivered ?? NOT_AVAILABLE}
                tone={figures.delivered === null ? "ink" : "positive"}
                compact={figures.delivered === null}
              />
              <FigureTile
                label="Spent"
                value={figures.spentCents === null ? NOT_AVAILABLE : formatMoney(figures.spentCents)}
                compact
                className="col-span-2 sm:col-span-1"
              />
            </dl>
            <div className="mt-6">
              <OrderList variant="customer" rows={list.rows} />
            </div>
            <Pager
              basePath="/my-beacon/orders"
              paramName="page"
              currentPage={list.page ?? page}
              totalPages={totalPages}
              label="Orders pages"
            />
          </>
        )}
      </Panel>
    </>
  );
}
