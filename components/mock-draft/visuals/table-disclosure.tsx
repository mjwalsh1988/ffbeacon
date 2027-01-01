import type { ReactNode } from "react";

/**
 * The real table behind a chart, closed until asked for. A page has several, so `label`
 * says which one this is: "value by pick".
 */
export function TableDisclosure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="group mt-3">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-bold text-ink underline underline-offset-4">
        <span aria-hidden="true" className="group-open:hidden">
          +
        </span>
        <span aria-hidden="true" className="hidden group-open:inline">
          -
        </span>
        <span>
          Show as a table<span className="sr-only">{`: ${label}`}</span>
        </span>
      </summary>
      {children}
    </details>
  );
}
