"use client";

import { useId, useState, type ReactNode, type RefObject } from "react";
import { SlidersHorizontal } from "lucide-react";
import type { PositionSupply } from "@/lib/mock-draft/starter-need";
import { supplyLevel } from "@/lib/mock-draft/supply-level";
import { ListFilters } from "../draft/list-filters";
import { OrderControl, type OrderControlProps } from "../draft/order-control";
import { SupplyStrip } from "../draft/supply-strip";
import type { AvailableList } from "../draft/use-available-list";

/** The tools over the tray's list (design spec 4, 1.3): what shows, search, filters and order. */

export type TraySide = "players" | "queue";

const STICKY = "sticky z-[5] bg-wash [@media(max-height:479px)]:static";

/** An open order or supply panel is in this line, and would fill the scroller if it stuck. */
const UNSTICK = "[&:has([data-tray-panel]:not([hidden]))]:!static";

/** The switch, the search and what else fits, which stay at the top of the scroller. */
export function TrayToolbar({
  toolbarRef,
  searchRef,
  list,
  side,
  onSide,
  queued,
  chipsHere,
  short,
  searchWords,
  children,
  pad,
}: {
  toolbarRef: RefObject<HTMLDivElement | null>;
  searchRef: RefObject<HTMLInputElement | null>;
  list: AvailableList;
  side: TraySide;
  /** Null where there is no switch: with no team, or with both showing. */
  onSide: ((side: TraySide) => void) | null;
  queued: number;
  /** There is room for the filters on this line too. */
  chipsHere: boolean;
  /** One line that only wraps under 360 px. */
  short: boolean;
  /** For a search box too narrow for "Search players". */
  searchWords?: string;
  /** Beside the list of players: the Filters button, or the order and the supply. */
  children?: ReactNode;
  pad: string;
}) {
  return (
    <div ref={toolbarRef} className={`${STICKY} ${UNSTICK} top-0 flex items-center gap-2 py-2 ${short ? "max-[359px]:flex-wrap" : "flex-wrap"} ${pad}`}>
      {onSide && (
        <div key="switch" role="group" aria-label="Show in the tray" className="flex shrink-0">
          <button
            type="button"
            className="ss-seg !px-2.5"
            aria-pressed={side === "players"}
            onClick={() => onSide("players")}
          >
            Players
          </button>
          <button
            type="button"
            className="ss-seg -ml-0.5 whitespace-nowrap !px-2.5"
            aria-pressed={side === "queue"}
            onClick={() => onSide("queue")}
          >
            {`Queue ${queued}`}
            <span className="sr-only">{queued === 1 ? " player" : " players"}</span>
          </button>
        </div>
      )}
      {side === "players" && (
        <div key="search" className={chipsHere ? "w-56" : `flex-1 ${short ? "min-w-0" : "min-w-[120px]"} ${short ? "max-[359px]:order-last max-[359px]:basis-full" : ""}`}>
          <ListFilters {...filterProps(list)} inputRef={searchRef} part="search" tight placeholder={searchWords} />
        </div>
      )}
      {chipsHere && (
        <div key="chips" className="min-w-0">
          <ListFilters {...filterProps(list)} part="chips" tight />
        </div>
      )}
      {side === "players" && children}
    </div>
  );
}

const filterProps = (list: AvailableList) => ({
  search: list.search,
  onSearch: list.setSearch,
  filters: list.filters,
  filter: list.filter,
  onFilter: list.setFilter,
});

/** On a tall screen these stay under the toolbar. On a shorter one they scroll away. */
export function TrayChips({
  chipsRef,
  list,
  pad,
  stick,
}: {
  chipsRef: RefObject<HTMLDivElement | null>;
  list: AvailableList;
  pad: string;
  /** False under the Filters button, where they always scroll away. */
  stick: boolean;
}) {
  return (
    <div
      ref={chipsRef}
      className={`bg-wash pb-2 ${stick ? "z-[5] [@media(min-height:760px)]:sticky [@media(min-height:760px)]:top-[60px]" : ""} ${pad}`}
    >
      <ListFilters {...filterProps(list)} part="chips" tight />
    </div>
  );
}

/** How many of the choices under Filters differ from the plain list. */
export const filtersOn = (list: AvailableList, order: Omit<OrderControlProps, "mode">) =>
  (list.filter === "ALL" ? 0 : 1) + (order.choice.id === "values" && !order.choice.formatSlug ? 0 : 1);

/** On a phone and beside the board the chips, the order and the supply are under this one button. */
export function FiltersButton({
  on,
  open,
  panelId,
  onToggle,
}: {
  on: number;
  open: boolean;
  panelId: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className={`ss-seg relative shrink-0 flex-col !min-w-[58px] gap-0.5 !px-1.5 !text-xs ${open ? "!bg-ink !text-ground" : ""}`}
      aria-expanded={open}
      aria-controls={panelId}
      onClick={onToggle}
    >
      <SlidersHorizontal aria-hidden="true" className="h-4 w-4" />
      <span>
        Filters
        {on > 0 && (
          <>
            <span className="sr-only">, </span>
            <span className="ss-fig absolute -right-1 -top-1 min-w-[18px] bg-lamp px-1 text-center text-[11px] leading-[18px] text-on-lamp">
              {on}
            </span>
            <span className="sr-only"> on</span>
          </>
        )}
      </span>
    </button>
  );
}

/**
 * The order, and the supply of each position, as two short buttons. They join the wrapping
 * line they are drawn in, and what each opens takes the whole line under it.
 */
export function TrayTools({
  order,
  supply,
  list,
  narrow,
}: {
  order: Omit<OrderControlProps, "mode">;
  supply: readonly PositionSupply[];
  list: AvailableList;
  /** No room for four positions across. */
  narrow: boolean;
}) {
  const supplyId = useId();
  const [supplyOpen, setSupplyOpen] = useState(false);
  const thin = supply.filter((one) => ["thin", "last", "none"].includes(supplyLevel(one))).length;
  return (
    <>
      <OrderControl mode="tray" {...order} />
      {supply.length > 0 && (
        <>
          {/* A set width, so its words changing between turns never moves the line. */}
          <button
            type="button"
            className="ss-btn ss-btn-outline ss-btn-sm w-[144px] whitespace-nowrap !px-2"
            aria-expanded={supplyOpen}
            aria-controls={supplyId}
            onClick={() => setSupplyOpen(!supplyOpen)}
          >
            <span>
              <span className="sr-only">Position </span>
              <span className="inline-block first-letter:uppercase">supply</span>
              {thin > 0 && (
                <>
                  <span className="sr-only">,</span>{" "}
                  <span aria-hidden="true" className="mx-0.5 inline-block h-2.5 w-2.5 border border-ink bg-lamp" />
                  {`${thin} `}
                  <span className="sr-only">running </span>
                  thin
                </>
              )}
            </span>
          </button>
          <div id={supplyId} hidden={!supplyOpen} data-tray-panel="" className="order-last min-w-0 basis-full">
            <SupplyStrip supply={supply} filter={list.filter} onFilter={list.setFilter} narrow={narrow} />
          </div>
        </>
      )}
    </>
  );
}
