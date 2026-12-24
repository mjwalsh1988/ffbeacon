import type { Metadata } from "next";
import { requireAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/commerce/constants";
import { lookupCustomers, lookupCustomersStrict } from "@/lib/commerce/customers";
import {
  ADMIN_VIEWS,
  listOrdersForAdmin,
  loadAdminFigures,
  ORDER_PAGE_SIZE,
  searchKind,
  type AdminView,
} from "@/lib/commerce/orders";
import { Pager } from "@/components/admin/pager";
import { ViewTabs } from "@/components/admin/view-tabs";
import { OrdersSubnav } from "@/components/admin/orders-subnav";
import { LookupForm } from "@/components/admin/lookup-form";
import { SearchResultLine } from "@/components/admin/search-result-line";
import { FigureTile } from "@/components/commerce/figure-tile";
import { OrderList } from "@/components/commerce/order-list";
import { RevenueBars } from "@/components/commerce/revenue-bars";
import { customerIdsFrom, findOrder, loadCustomerOrders, SEARCH_FAILED } from "./customer-orders";
import { findOrdersAction } from "./search-action";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Orders" };

const BASE = "/admin/orders";

const VIEW_LABELS: Record<AdminView, string> = {
  attention: "Needs attention",
  queue: "Queue",
  awaiting: "Awaiting payment",
  delivered: "Delivered",
  closed: "Canceled and refunded",
  all: "All",
};

const EMPTY: Record<AdminView, string> = {
  attention: "Nothing needs attention.",
  queue: "The queue is empty.",
  awaiting: "No order is waiting for a payment.",
  delivered: "Nothing delivered yet.",
  closed: "Nothing canceled or refunded.",
  all: "No orders yet.",
};

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; q?: string; customer?: string; page?: string }>;
}) {
  await requireAdmin("/admin/orders");
  const sp = await searchParams;
  // An order number or id only. An email is looked up by findOrdersAction and
  // arrives here as account ids, so no address ever holds one.
  const typed = (sp.q ?? "").trim();
  const kind = searchKind(typed);
  const q = kind === "order-number" || kind === "id" ? typed : "";
  const customerIds = q ? [] : customerIdsFrom(sp.customer);
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);

  const admin = createAdminClient();
  const now = new Date();
  const figures = await loadAdminFigures(admin, now);

  const requested = ADMIN_VIEWS.find((v) => v === sp.view);
  const view: AdminView = requested ?? (figures.attention > 0 ? "attention" : "queue");

  // A search ignores the tab: the reader is looking for one person or one order.
  const search = q !== "" || customerIds.length > 0;
  let found = null;
  if (q) found = await findOrder(admin, q);
  else if (search) found = await loadCustomerOrders(admin, customerIds, page);
  const searchFailed = search && !found;
  const list = search
    ? (found ?? { rows: [], total: 0, pageSize: ORDER_PAGE_SIZE })
    : await listOrdersForAdmin(admin, view, page, now);
  const listed = [...customerIds.slice(0, 1), ...list.rows.map((row) => row.user_id)];
  let customersUnread = false;
  const customers = await lookupCustomersStrict(admin, listed).catch(() => {
    customersUnread = true;
    return lookupCustomers(admin, listed);
  });
  const totalPages = Math.max(1, Math.ceil(list.total / list.pageSize));

  let searchedFor = q;
  if (customerIds.length === 1) {
    searchedFor = customers.get(customerIds[0]!)?.email ?? "this customer";
  } else if (customerIds.length > 1) {
    searchedFor = `${customerIds.length} customers with a matching email address`;
  }
  const emptyMessage = searchFailed
    ? SEARCH_FAILED
    : search
      ? `No orders for ${searchedFor}.`
      : EMPTY[view];
  const searchParamsKept: Record<string, string> = q ? { q } : { customer: customerIds.join(",") };

  return (
    <div>
      <p className="ss-kicker">Orders</p>
      <h1 className="ss-display text-[clamp(40px,5vw,64px)] mt-1">Orders</h1>
      <p className="mt-4 max-w-2xl text-sm text-ink-muted">Every purchase, where it is, and what is due.</p>
      <OrdersSubnav />

      <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-6">
        <FigureTile
          label="Needs attention"
          value={figures.attention}
          tone={figures.attention > 0 ? "danger" : "ink"}
          hint={figures.attentionHint}
        />
        <FigureTile label="In the queue" value={figures.queued} tone="purple" />
        <FigureTile label="In progress" value={figures.inProgress} tone="cyan" />
        <FigureTile label="Awaiting payment" value={figures.awaiting} tone="warning" />
        <FigureTile
          label="Revenue, 30 days"
          value={formatMoney(figures.revenue30Cents)}
          compact
          className="col-span-2 sm:col-span-1"
        >
          <RevenueBars weeks={figures.weeks} />
        </FigureTile>
        <FigureTile
          label="Turnaround, 30 days"
          value={figures.turnaroundDays == null ? "No deliveries yet" : figures.turnaroundDays.toFixed(1)}
          srSuffix={figures.turnaroundDays == null ? undefined : "days"}
          compact
          className="col-span-2 sm:col-span-1"
        />
      </dl>

      <div className="mt-8">
        <LookupForm
          name="Find an order"
          label="Find an order"
          hint="Order number, or part of an email address"
          button="Search"
          clearHref={search ? BASE : undefined}
          action={findOrdersAction}
        />
      </div>

      {!search && (
        <div className="mt-6">
          <ViewTabs
            label="Order views"
            current={view}
            tabs={ADMIN_VIEWS.map((key) => ({
              key,
              label: VIEW_LABELS[key],
              href: `/admin/orders?view=${key}`,
            }))}
          />
        </div>
      )}

      <div className="mt-4">
        {search && (
          <SearchResultLine
            key={`${q || customerIds.join(",")} ${searchFailed}`}
            text={
              list.total === 0
                ? emptyMessage
                : `${list.total} ${list.total === 1 ? "order" : "orders"} for ${searchedFor}.`
            }
          />
        )}
        {customersUnread && list.rows.length > 0 && (
          <p className="mb-3 text-sm font-semibold text-signal-danger">
            Customer names and email addresses could not be read just now. Reload the page to try
            again.
          </p>
        )}
        {list.rows.length === 0 && search ? null : list.rows.length === 0 ? (
          <p className="py-6 text-sm text-ink-muted">{emptyMessage}</p>
        ) : (
          <OrderList variant="admin" rows={list.rows} customers={customers} now={now} />
        )}
        <Pager
          basePath={BASE}
          paramName="page"
          currentPage={page}
          totalPages={totalPages}
          label="Orders pages"
          extraParams={search ? searchParamsKept : { view }}
        />
      </div>
    </div>
  );
}
