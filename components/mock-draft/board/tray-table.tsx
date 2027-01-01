import type { ReactNode } from "react";
import { NEXT_PICK_CELL } from "./tray-table-row";

/**
 * The player list of the wide and bottom trays as one native table (design spec 4, 1.5). The
 * columns have set widths, and the player has what is left. The heading stays under the
 * tray's toolbar (--md-tray-stick).
 */

const STICKY = "sticky top-[var(--md-tray-stick,0px)] z-[4] bg-wash [@media(max-height:479px)]:static !py-1.5";
const HEAD = `${STICKY} !pl-0 !pr-2`;

export function TrayTable({
  orderName,
  statSeason,
  nextPick,
  actions,
  describedBy,
  children,
}: {
  /** "FF Beacon rankings", for the caption. */
  orderName: string;
  statSeason: number | null;
  /** Draws the Next pick column, from 1440 px. */
  nextPick: boolean;
  actions: boolean;
  describedBy: string;
  children: ReactNode;
}) {
  return (
    <table className="ss-table table-fixed" aria-describedby={describedBy}>
      <caption className="sr-only">{`Available players, ${orderName} order.`}</caption>
      <thead>
        <tr>
          <th scope="col" className={`${STICKY} w-[54px] !pl-1 !pr-0 !tracking-normal`}>
            Order
          </th>
          <th scope="col" className={HEAD}>
            Player
          </th>
          <th scope="col" className={`${HEAD} w-[74px]`}>
            Value
          </th>
          {nextPick && (
            <th scope="col" className={`${HEAD} ${NEXT_PICK_CELL} w-[146px]`}>
              Next pick
            </th>
          )}
          <th scope="col" className={`${HEAD} w-[62px]`}>
            Finish
            {statSeason !== null && <span className="sr-only">{` in ${statSeason}`}</span>}
          </th>
          <th scope="col" className={`${HEAD} w-[52px]`}>
            PPG
          </th>
          <th scope="col" className={`${HEAD} w-[62px]`}>
            Beat<span className="sr-only"> rate</span>
          </th>
          {actions && (
            <th scope="col" className={`${STICKY} w-[180px] !px-0`}>
              Actions
            </th>
          )}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}
