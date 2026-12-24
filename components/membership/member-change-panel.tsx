import type { Route } from "next";
import Link from "next/link";
import { RULED } from "@/components/league-blueprint/sheet";
import { Panel } from "@/components/dashboard-panel";
import { MemberConfirmButton } from "./member-confirm-button";
import type { ChangeRow } from "./member-state";

export function MemberChangePanel({
  rows,
  title = "Change your plan",
}: {
  rows: ChangeRow[];
  title?: string;
}) {
  if (rows.length === 0) return null;
  return (
    <Panel title={title}>
      <ul role="list" className={RULED}>
        {rows.map((row) => (
          <li key={row.key} className="py-4">
            <h3 className="text-lg font-bold text-ink">{row.title}</h3>
            <p className="mt-1 max-w-[65ch] text-base leading-relaxed text-ink-muted">
              {row.sentence}
            </p>
            {row.control && (
              <div className="mt-3">
                {row.control.type === "link" ? (
                  <Link
                    href={row.control.href as Route}
                    className="ss-btn ss-btn-outline ss-btn-sm"
                  >
                    {row.control.label}
                  </Link>
                ) : (
                  <MemberConfirmButton control={row.control} />
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
