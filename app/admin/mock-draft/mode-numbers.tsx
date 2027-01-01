"use client";

import { useState } from "react";
import { MODE_PARTS } from "@/lib/mock-draft/cpu-modes/tuning";
import type { WeightRule } from "@/lib/mock-draft/cpu-weights";

/**
 * One computer team mode on the admin page: a heading, then its numbers in a closed
 * details, grouped under their own headings. It opens by itself when a number in it was
 * refused, so focus can land on that box.
 */
export function ModeNumbers({
  title,
  note,
  rules,
  hasError,
  renderField,
}: {
  title: string;
  note: string;
  rules: readonly WeightRule[];
  hasError: boolean;
  renderField: (rule: WeightRule) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-6 border-t border-line pt-4">
      <h3 className="text-base font-bold text-ink">{title}</h3>
      <p className="mt-1 text-sm text-ink-muted">{note}</p>
      <details open={open || hasError} onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary className="min-h-11 cursor-pointer py-3 font-bold text-ink">{title} numbers</summary>
        {MODE_PARTS.map((part) => (
          <fieldset key={part.id} className="mt-4">
            <legend className="float-left w-full">
              <h4 className="text-sm font-bold text-ink">{part.title}</h4>
            </legend>
            <div className="clear-both grid grid-cols-1 gap-4 pt-3 sm:grid-cols-2">
              {rules.filter((rule) => rule.part === part.id).map(renderField)}
            </div>
          </fieldset>
        ))}
      </details>
    </div>
  );
}
