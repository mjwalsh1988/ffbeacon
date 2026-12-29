"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { TradeResult } from "@/app/tools/trade-calculator/trade-result";
import { toReaderView } from "@/lib/signal-check/reader-sides";
import type { GradeReport } from "@/lib/trade-finder-grade";

/**
 * The full Signal Check report behind the short grade in a league evaluation.
 *
 * The report arrives written as "Side A" and "Side B". It is shown in the
 * builder's words and order: what you send, then what you receive.
 */
export function LeagueSignalReport({ report }: { report: GradeReport }) {
  const panelId = useId();
  const [open, setOpen] = useState(false);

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
          <TradeResult
            view={toReaderView(report.view)}
            shareUrl={null}
            copied={false}
            onCopy={() => {}}
            assetMeta={report.assetMeta}
            readerSides
          />
        )}
      </div>
    </div>
  );
}
