import { useId, type ReactNode } from "react";

/**
 * A table of figures. The first cell of each row is its header. The wrapper
 * scrolls sideways and takes focus, so a wide table is reachable by keyboard.
 */
export function MembershipAnalyticsTable({
  caption,
  columns,
  rows,
}: {
  caption: string;
  columns: string[];
  rows: Array<{ key: string; cells: ReactNode[] }>;
}) {
  const captionId = useId();
  return (
    <div
      role="group"
      tabIndex={0}
      aria-labelledby={captionId}
      className="ss-scroll mt-4 overflow-x-auto focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <table className="ss-table">
        <caption id={captionId} className="pb-2 text-left text-sm font-semibold text-ink">
          {caption}
        </caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ key, cells: [head, ...cells] }) => (
            <tr key={key}>
              <th scope="row" className="font-semibold">
                {head}
              </th>
              {cells.map((cell, i) => (
                <td key={columns[i + 1]}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
