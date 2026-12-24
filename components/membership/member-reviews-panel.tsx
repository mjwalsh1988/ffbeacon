import type { Route } from "next";
import Link from "next/link";
import { StatusChip } from "@/components/commerce/status-chip";
import { Panel } from "@/components/dashboard-panel";
import { RULED } from "@/components/league-blueprint/sheet";
import type { Chip } from "@/lib/commerce/transitions";
import { MemberCopyCode } from "./member-copy-code";

export interface ReviewRow {
  key: string;
  name: string;
  chip: Chip;
  sentence: string;
  /** Null until a code is issued. */
  code: string | null;
  /** Set on a code that can be used now. */
  ready: boolean;
  orderId: string | null;
}

export function MemberReviewsPanel({
  rows,
  note,
  failed,
  canUse,
}: {
  rows: ReviewRow[];
  /** Why a reduced season pass came without a review. */
  note: string | null;
  failed: boolean;
  canUse: boolean;
}) {
  if (rows.length === 0 && !note && !failed) return null;
  return (
    <Panel title="Included reviews">
      {failed && (
        <p className="text-base text-ink-muted">
          The review code could not be loaded. Refresh the page to try again.
        </p>
      )}
      {note && <p className="max-w-[65ch] text-base leading-relaxed text-ink">{note}</p>}
      {rows.length > 0 && (
        <ul role="list" className={RULED}>
          {rows.map((row) => (
            <li key={row.key} className="py-4">
              <h3 className="text-lg font-bold text-ink">{row.name}</h3>
              <p className="mt-2 flex flex-wrap items-center gap-2 text-base text-ink">
                <StatusChip chip={row.chip} />
                {row.sentence}
              </p>
              {row.code && (
                <p className="mt-2 break-all text-base text-ink">
                  Code: <span className="ss-fig select-all text-lg">{row.code}</span>
                </p>
              )}
              {row.ready && row.code && (
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <MemberCopyCode code={row.code} />
                  {canUse && (
                    <Link href="/tools/league-pulse" className="ss-btn ss-btn-outline ss-btn-sm">
                      Choose a team
                    </Link>
                  )}
                </div>
              )}
              {row.orderId && (
                <Link
                  href={`/my-beacon/orders/${row.orderId}` as Route}
                  className="ss-btn ss-btn-outline ss-btn-sm mt-3"
                >
                  Open the review
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
