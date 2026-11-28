"use client";

/**
 * The button that creates records for accounts that have none yet. The result
 * is announced through a polite live region.
 */

import { useState, useTransition } from "react";
import { backfillAccountRecordsAction } from "./actions";

function count(n: number, one: string, many: string): string {
  return n === 1 ? `1 ${one}` : `${n} ${many}`;
}

export function BackfillForm() {
  const [status, setStatus] = useState("");
  const [pending, startTransition] = useTransition();

  const run = () => {
    setStatus("");
    startTransition(async () => {
      try {
        const result = await backfillAccountRecordsAction();
        setStatus(
          result.ok
            ? result.created === 0 && result.checked === 0
              ? "Every account already has a record."
              : `Created ${count(result.created, "record", "records")} and checked ${count(result.checked, "email domain", "email domains")}.`
            : `Could not create the records. ${result.error}`,
        );
      } catch {
        setStatus("Could not create the records. Try again.");
      }
    });
  };

  return (
    <form
      className="flex flex-wrap items-center gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        run();
      }}
    >
      <button
        type="submit"
        disabled={pending}
        className="inline-flex min-h-11 items-center rounded-card border border-line px-4 text-sm font-semibold text-ink transition-colors hover:border-brand-cyan hover:text-brand-cyan focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-cyan disabled:opacity-60"
      >
        {pending ? "Working..." : "Create missing records"}
      </button>
      <p role="status" aria-live="polite" className="text-sm text-ink-muted">
        {status}
      </p>
    </form>
  );
}
