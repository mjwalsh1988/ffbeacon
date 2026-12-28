/**
 * A small hourglass hung on a figure that can still change. The description is
 * the mark's accessible name and its hover text. The caller positions it
 * outside the layout, so it never shifts the figure or the row.
 */

import { Hourglass } from "lucide-react";

export function InProgressMark({
  description,
  className = "",
}: {
  description: string;
  className?: string;
}) {
  return (
    <span role="img" aria-label={description} className={`inline-flex ${className}`}>
      {/* The hover text sits on a hidden child, so it is not read a second time. */}
      <span aria-hidden="true" title={description} className="inline-flex">
        <Hourglass aria-hidden="true" className="h-3 w-3 text-ink-muted" strokeWidth={2.25} />
      </span>
    </span>
  );
}
