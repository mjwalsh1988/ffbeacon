"use client";

import { useId, useRef, useState, useTransition } from "react";
import { updateSignalWeight } from "@/app/admin/beacon/actions";
import { answerOr, LOST_SAVE } from "@/lib/lost-connection";

export type WeightRow = {
  id: string;
  signal_type: string;
  source_slug: string | null;
  weight: number;
  is_enabled: boolean;
};

/** Per-signal / per-source weight and enable toggle editor. */
export function SignalWeightsTable({ weights }: { weights: WeightRow[] }) {
  return (
    <div className="overflow-x-auto ss-scroll">
      <table className="ss-table w-full">
        <caption className="sr-only">FF Beacon signal weights and enable toggles</caption>
        <thead>
          <tr className="text-left text-xs uppercase tracking-wide text-ink-subtle">
            <th scope="col">Signal</th>
            <th scope="col">Source</th>
            <th scope="col">Weight</th>
            <th scope="col">Enabled</th>
            <th scope="col">Save</th>
          </tr>
        </thead>
        <tbody>
          {weights.map((w) => (
            <WeightTableRow key={w.id} row={w} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function WeightTableRow({ row }: { row: WeightRow }) {
  const [weight, setWeight] = useState(String(row.weight));
  const [enabled, setEnabled] = useState(row.is_enabled);
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<string | null>(null);
  const [refused, setRefused] = useState(false);
  const weightRef = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const invalid = refused && !weight.trim();
  const label = `${row.signal_type}${row.source_slug ? ` (${row.source_slug})` : ""}`;

  return (
    <tr>
      <td className="font-medium text-ink">{row.signal_type}</td>
      <td className="font-mono text-xs text-ink-subtle">{row.source_slug ?? "global"}</td>
      <td>
        <input
          ref={weightRef}
          aria-label={`Weight for ${label}`}
          aria-describedby={invalid ? errorId : undefined}
          aria-invalid={invalid || undefined}
          type="number" step="any" value={weight}
          onChange={(e) => {
            setWeight(e.target.value);
            if (refused) setStatus(null);
            setRefused(false);
          }}
          className="ss-field w-20"
        />
      </td>
      <td>
        <input
          aria-label={`Enable ${label}`}
          type="checkbox" checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
          className="h-5 w-5 accent-violet-ink"
        />
      </td>
      <td>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (!weight.trim()) {
              setStatus("Enter a weight.");
              setRefused(true);
              weightRef.current?.focus();
              return;
            }
            setRefused(false);
            startTransition(async () => {
              setStatus(null);
              const res = await answerOr(
                () =>
                  updateSignalWeight(row.id, {
                    weight,
                    isEnabled: enabled,
                  }),
                LOST_SAVE,
              );
              setStatus(res.ok ? "Saved" : res.error);
            });
          }}
          className="ss-btn ss-btn-outline ss-btn-sm"
        >
          {pending ? "..." : "Save"}
        </button>
        <span id={errorId} aria-live="polite" className="ml-2 text-xs text-ink-muted">{status}</span>
      </td>
    </tr>
  );
}
