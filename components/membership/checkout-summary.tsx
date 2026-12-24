/** "Your order": ruled rows, the total, then the access and renewal terms. */

import { formatMoney } from "@/lib/commerce/constants";
import type { SummaryRow } from "./checkout-copy";

export function CheckoutSummary({
  rows,
  totalCents,
  access,
  earlier,
  renewal,
}: {
  rows: SummaryRow[];
  totalCents: number;
  access: string;
  /** What happens to the renewal the reader already has; empty when they have none. */
  earlier: string;
  renewal: string;
}) {
  return (
    <section aria-labelledby="summary-title" className="border-t border-line pt-6">
      <h2 id="summary-title" className="text-[18px] font-bold text-ink">
        Your order
      </h2>
      <dl className="mt-3">
        {rows.map((row) => (
          <div key={row.label} className="flex justify-between gap-4 border-b border-line-soft py-3">
            <dt className="min-w-0 text-sm text-ink-muted">{row.label}</dt>
            <dd className="ss-fig shrink-0 text-base text-ink">
              {row.value}
              {row.off && <span className="sr-only"> off</span>}
            </dd>
          </div>
        ))}
        <div className="flex items-end justify-between gap-4 border-t border-line py-3">
          <dt className="text-base font-bold text-ink">Total today</dt>
          <dd className="ss-display text-[44px] text-ink">{formatMoney(totalCents)}</dd>
        </div>
      </dl>
      <p className="mt-3 text-base text-ink">{access}</p>
      {earlier && <p className="mt-2 text-base text-ink">{earlier}</p>}
      <p className="mt-2 text-base text-ink">{renewal}</p>
      <p className="mt-2 text-sm text-ink-muted">All sales are final.</p>
    </section>
  );
}
