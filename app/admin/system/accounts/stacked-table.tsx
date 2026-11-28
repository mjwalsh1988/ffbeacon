import type { ReactNode } from "react";
import { BODY_CLASS, HEAD_CELL_CLASS, HEAD_CLASS, TABLE_CLASS } from "./labels";

/**
 * A table that is an ordinary table from the md breakpoint up and a stack of
 * labeled cards below it. Rows are <tr role="row"> with StackedCell children.
 *
 * Every part carries its ARIA table role, because changing an element's
 * display (which is how the rows stack) drops its table semantics in some
 * browsers. See ./labels.ts.
 */
export function StackedTable({
  caption,
  regionLabel,
  columns,
  children,
}: {
  caption: string;
  /** Names the scrollable region the table sits in. */
  regionLabel: string;
  columns: string[];
  children: ReactNode;
}) {
  return (
    <div
      tabIndex={0}
      role="region"
      aria-label={regionLabel}
      className="mt-4 overflow-x-auto rounded-card border border-line focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-cyan"
    >
      <table role="table" className={TABLE_CLASS}>
        <caption className="sr-only">{caption}</caption>
        {/* The role is redundant only while this is displayed as a table part. Below md it is not, and the explicit role is what keeps it a row group. */}
        {/* eslint-disable-next-line jsx-a11y/no-redundant-roles */}
        <thead role="rowgroup" className={HEAD_CLASS}>
          <tr role="row">
            {columns.map((column) => (
              <th key={column} role="columnheader" scope="col" className={HEAD_CELL_CLASS}>
                {column}
              </th>
            ))}
          </tr>
        </thead>
        {/* The role is redundant only while this is displayed as a table part. Below md it is a block, and the explicit role is what keeps it a row group. */}
        {/* eslint-disable-next-line jsx-a11y/no-redundant-roles */}
        <tbody role="rowgroup" className={BODY_CLASS}>
          {children}
        </tbody>
      </table>
    </div>
  );
}
