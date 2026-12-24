import type { Route } from "next";
import Link from "next/link";
import { Panel } from "@/components/dashboard-panel";
import type { TimelineItem } from "./member-state";

function Items({ items, wantMonths }: { items: TimelineItem[]; wantMonths: boolean }) {
  return (
    <ol role="list">
      {items.map((item) => (
        <li
          key={item.key}
          aria-current={item.now ? "true" : undefined}
          className={`border-l-6 py-4 pl-5 ${item.type === "gap" ? "border-line-soft" : "border-ink"}`}
        >
          <p className="text-base font-bold text-ink">
            {item.dates}{" "}
            {item.now && <span className="ss-tag ss-tag-ink ml-2">Now</span>}
          </p>
          <p className="text-base text-ink-muted">{item.line}</p>
          {wantMonths && item.type === "gap" && (
            <p className="text-base text-ink">
              Want those months too?{" "}
              <Link
                href={"/plus/checkout?plan=yearly" as Route}
                className="inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-2"
              >
                Move to yearly
              </Link>
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}

export function MemberAccessPanel({
  items,
  earlier,
  wantMonths,
}: {
  items: TimelineItem[];
  earlier: TimelineItem[];
  /** A season pass holder who can be sold the yearly plan. */
  wantMonths: boolean;
}) {
  if (items.length === 0) return null;
  return (
    <Panel title="Your access">
      <Items items={items} wantMonths={wantMonths} />
      {earlier.length > 0 && (
        <details className="mt-4">
          <summary className="flex min-h-11 cursor-pointer items-center text-base font-bold text-ink">
            Earlier access
          </summary>
          <Items items={earlier} wantMonths={false} />
        </details>
      )}
    </Panel>
  );
}
