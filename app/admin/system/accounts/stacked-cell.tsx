import type { ReactNode } from "react";
import { CELL_CLASS, CELL_LABEL_CLASS } from "./labels";

/**
 * One cell of a StackedTable row.
 *
 * Below the md breakpoint the cell is a block with its column name in front.
 * That visible name is hidden from screen readers, which announce the real
 * column header for the cell at every width.
 */
export function StackedCell({
  label,
  rowHeader = false,
  className = "",
  children,
}: {
  /** The column this cell belongs to, shown in front of it below md. */
  label: string;
  /** True for the cell that names the row. */
  rowHeader?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const content = (
    <>
      <span aria-hidden="true" className={CELL_LABEL_CLASS}>
        {label}
      </span>
      {children}
    </>
  );
  if (rowHeader) {
    return (
      <th role="rowheader" scope="row" className={`${CELL_CLASS} text-left font-normal ${className}`}>
        {content}
      </th>
    );
  }
  return (
    // The rule reads td as an interactive grid cell. This is a plain data cell, and it needs the explicit role because it is displayed as a block below md, which drops its table semantics in some browsers.
    // eslint-disable-next-line jsx-a11y/no-interactive-element-to-noninteractive-role
    <td role="cell" className={`${CELL_CLASS} ${className}`}>
      {content}
    </td>
  );
}
