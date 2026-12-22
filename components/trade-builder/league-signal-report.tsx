"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { TradeResult } from "@/app/tools/trade-calculator/trade-result";
import type { GradeReport } from "@/lib/trade-finder-grade";

/**
 * The full Signal Check report behind the short grade in a league evaluation.
 *
 * The verdict and explanation are written as "Side A" and "Side B", so the
 * team labels are cleared here and the sides carry those same names, with one
 * sentence saying which is which.
 */
export function LeagueSignalReport({
  report,
  theirTeamLabel,
}: {
  report: GradeReport;
  theirTeamLabel: string;
}) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const view = {
    ...report.view,
    sides: report.view.sides.map((side) => ({ ...side, teamLabel: null })),
  };

  return (
    <div className="mt-6">
      {/* TradeResult opens with an h2, so this is one too. */}
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((was) => !was)}
          className="ss-btn ss-btn-outline inline-flex min-h-11 items-center gap-2"
        >
          Full Signal Check report
          <ChevronDown
            aria-hidden="true"
            className={`h-4 w-4 shrink-0 motion-safe:transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>
      </h2>
      <div id={panelId} hidden={!open} className="mt-4">
        {open && (
          <>
            <p className="mb-4 text-base leading-relaxed text-ink">
              Side A is what you receive. Side B is what you send to {theirTeamLabel}.
            </p>
            <TradeResult
              view={view}
              shareUrl={null}
              copied={false}
              onCopy={() => {}}
              assetMeta={report.assetMeta}
            />
          </>
        )}
      </div>
    </div>
  );
}
