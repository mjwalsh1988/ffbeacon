import type { Route } from "next";
import Link from "next/link";
import { Pager } from "@/components/admin/pager";
import { StatusChip } from "@/components/commerce/status-chip";
import { Panel } from "@/components/dashboard-panel";
import { RULED } from "@/components/league-blueprint/sheet";
import { formatMoney } from "@/lib/commerce/constants";
import { paymentChip } from "@/lib/commerce/transitions";
import type { PaymentStatus } from "@/lib/commerce/types";
import { formatEasternLongDate as day } from "@/lib/datetime";

export interface PaymentRow {
  id: string;
  number: string;
  createdAt: string;
  what: string;
  amountCents: number;
  refundedCents: number;
  status: PaymentStatus;
}

export function MemberPaymentsPanel({
  rows,
  page,
  totalPages,
}: {
  rows: PaymentRow[];
  page: number;
  totalPages: number;
}) {
  if (rows.length === 0) return null;
  return (
    <Panel id="payments" title="Payments">
      <ul role="list" aria-label="Your Beacon Plus payments, newest first" className={RULED}>
        {rows.map((row) => (
          <li key={row.id}>
            <Link
              href={`/my-beacon/orders/${row.id}` as Route}
              className="ss-row-edge grid min-h-11 gap-x-4 gap-y-1 py-3 hover:bg-wash focus-visible:outline-offset-[-2px] sm:grid-cols-[9rem_minmax(0,1fr)_auto] sm:items-baseline"
            >
              <span className="text-sm text-ink-muted">{day(row.createdAt)}</span>
              <span className="min-w-0">
                <span className="block break-words text-sm font-semibold text-ink">{row.what}</span>
                <span className="block font-mono text-sm text-ink-muted">{row.number}</span>
              </span>
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-bold tabular-nums text-ink">
                  {formatMoney(row.amountCents)}
                </span>
                <StatusChip
                  chip={paymentChip(
                    { payment_status: row.status, refunded_cents: row.refundedCents },
                    "customer",
                  )}
                />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <Pager
        basePath="/my-beacon/membership"
        paramName="page"
        currentPage={page}
        totalPages={totalPages}
        label="Payments pages"
        hash="payments"
      />
    </Panel>
  );
}
