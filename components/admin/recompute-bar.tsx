"use client";

import { useState, useTransition } from "react";
import { RefreshCw } from "lucide-react";
import { recomputeBeacon } from "@/app/admin/beacon/actions";
import { answerOr, LOST } from "@/lib/lost-connection";

/**
 * Recompute-now control. Shows whether the board is stale relative to the last
 * recompute (a setting changed since the last run) and gives a clear path to
 * refresh so the reviewer is never tuning against stale numbers.
 */
export function RecomputeBar({ stale, lastRunLabel }: { stale: boolean; lastRunLabel: string }) {
  const [pending, startTransition] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);

  return (
    <div className="sm:flex sm:items-center sm:justify-between sm:gap-4 border-t border-line pt-4">
      <div className="min-w-0">
        <p className="font-semibold text-ink">Board recompute</p>
        <p className="mt-0.5 text-sm text-ink-muted">
          Last recompute: {lastRunLabel}.{" "}
          {stale ? (
            <span className="font-semibold text-signal-warning">
              Settings changed since then. Recompute to review current numbers.
            </span>
          ) : (
            <span className="text-ink-subtle">Numbers reflect the latest settings.</span>
          )}
        </p>
      </div>
      <div className="mt-3 flex items-center gap-3 sm:mt-0">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              setMsg(null);
              const res = await answerOr(recomputeBeacon, LOST);
              if (!res.ok) setMsg(`Failed: ${res.error}`);
              else if ("kept" in res && res.kept) setMsg(`Recompute finished, but not every board was replaced: ${res.kept.join("; ")}.`);
              else setMsg("Recompute complete. Numbers refreshed.");
            })
          }
          className="ss-btn ss-btn-outline ss-btn-sm"
        >
          <RefreshCw aria-hidden="true" className={`h-4 w-4 ${pending ? "animate-spin motion-reduce:animate-none" : ""}`} />
          {pending ? "Recomputing values, rankings, trends..." : "Recompute now"}
        </button>
      </div>
      <p aria-live="polite" className="sr-only">
        {pending ? "Recompute in progress" : msg ?? ""}
      </p>
      {msg && !pending && (
        <p className="mt-2 w-full text-sm text-ink-muted sm:mt-3">{msg}</p>
      )}
    </div>
  );
}
