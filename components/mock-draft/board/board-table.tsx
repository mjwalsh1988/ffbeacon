"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type RefObject,
} from "react";
import { pickNoForSeat } from "@/lib/on-the-clock/draft-derive";
import { draftShapeFor, roundForPick, seatForRoomPick } from "@/lib/mock-draft/order";
import type { PickMarks } from "@/lib/mock-draft/pick-marks";
import type { DraftOrderType, PoolEntry, RoomPick, Seat } from "@/lib/mock-draft/types";
import { useCardHost } from "../card-host";
import { MemberNameButton } from "../member-name-button";
import { PlanTag } from "../plan-tag";
import { BoardCell } from "./board-cell";
import {
  playersById,
  rookieLabels,
  rookieNumbers,
  seatLabel,
  seatPlan,
  THIRD_ROUND_REVERSAL_HELP,
  yourNextPickNo,
} from "./board-helpers";
import { RoundArrow } from "./round-arrow";
import { useKeptFocus } from "./use-kept-focus";

/** The draft board: teams across, rounds down (design spec 7.1). */

export interface BoardProps {
  /** Every seat in the room. Its length is the team count. */
  seats: readonly Seat[];
  rounds: number;
  order: DraftOrderType;
  picks: readonly RoomPick[];
  /** The pool, for photos and injury flags. Empty when the room has none left. */
  entries: readonly PoolEntry[];
  /** The reader's seat. Null with no team. */
  mySeat: number | null;
  /** Null when no pick is on the clock (finished room, results page). */
  onClockPickNo: number | null;
  /** The pick committed last. Null on results. */
  latestPickNo: number | null;
  /** Given to the owner while the draft is paused. */
  onEditPick?: (pickNo: number) => void;
  /** Given on results, where a player's name is a link when the slug is known. */
  playerHref?: (playerId: string) => string | null;
  /** Steals and reaches by pick number. Left out, none are drawn. */
  marks?: PickMarks;
}

export const boardHelp = (order: DraftOrderType) =>
  order === "snake_3rr"
    ? `Teams across, rounds down. ${THIRD_ROUND_REVERSAL_HELP}`
    : "Teams across, rounds down.";

/** Every team column is the same width, whoever is in it. */
const ROUND_WIDTH = 64;
const TEAM_WIDTH = 136;
/** Cells keep their own borders, as joined ones do not move with a sticky column. */
const ROUND_CELL = "sticky left-0 z-10 border-b border-r border-line bg-ground px-2 py-2 text-left";

const REDUCED = "(prefers-reduced-motion: reduce)";

/** The cell an event came from, inside the board's scroll box. */
function cellFrom(target: EventTarget, box: HTMLElement | null): HTMLElement | null {
  for (let node = target as HTMLElement | null; node && node !== box; ) {
    if (node.nodeName === "TD" && node.getAttribute("data-keep") !== null) return node;
    node = node.parentNode as HTMLElement | null;
  }
  return null;
}

/** Cells with something to press, the name first. */
function stopCells(box: HTMLElement | null) {
  return Array.from(box?.querySelectorAll<HTMLElement>("td[data-keep]") ?? []).flatMap((cell) => {
    const controls = [
      ...Array.from(cell.querySelectorAll<HTMLElement>("a")),
      ...Array.from(cell.querySelectorAll<HTMLElement>("button")),
    ];
    return controls.length > 0 ? [{ pickNo: Number(cell.getAttribute("data-keep")), controls }] : [];
  });
}

export function BoardTable({
  seats,
  rounds,
  order,
  picks,
  entries,
  mySeat,
  onClockPickNo,
  latestPickNo,
  onEditPick,
  playerHref,
  marks,
  boxRef,
}: BoardProps & { boxRef: RefObject<HTMLDivElement | null> }) {
  const teams = seats.length;
  const shape = draftShapeFor(order);
  const bySeat = new Map(seats.map((seat) => [seat.seat, seat]));
  const byPickNo = new Map(picks.map((pick) => [pick.pickNo, pick]));
  const players = playersById(entries);
  const rookies = rookieNumbers(picks, teams);
  const labels = rookieLabels(picks, teams);
  const next = yourNextPickNo(mySeat, onClockPickNo, teams, rounds, order, new Set(byPickNo.keys()));
  const clockSeat = onClockPickNo === null ? null : seatForRoomPick(onClockPickNo, teams, order);
  const arrows = Boolean(useCardHost()?.canOpenPlayer || onEditPick || playerHref);
  const seatNos = Array.from({ length: teams }, (_, i) => i + 1);

  // Stable for the memoized cells, whatever the caller passes each time.
  const edit = useRef(onEditPick);
  edit.current = onEditPick;
  const editPick = useCallback((pickNo: number) => edit.current?.(pickNo), []);

  useKeptFocus(boxRef, boxRef);

  // One tab stop for the whole board: the cell last focused, else the latest
  // pick. A removed pick falls back to the nearest earlier one.
  const chosen = useRef<number | null>(null);
  const rove = () => {
    const cells = stopCells(boxRef.current);
    const want = chosen.current ?? latestPickNo ?? Infinity;
    const earlier = cells.filter((cell) => cell.pickNo <= want).map((cell) => cell.pickNo);
    const active = earlier.length
      ? Math.max(...earlier)
      : Math.min(...cells.map((cell) => cell.pickNo));
    for (const { pickNo, controls } of cells) {
      for (const control of controls) control.setAttribute("tabindex", pickNo === active ? "0" : "-1");
    }
  };
  // No dependencies: any redraw can add or take away a control.
  useLayoutEffect(rove);

  /** Arrows move by row and column of the made picks. The table stays a table. */
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const from = cellFrom(event.target, boxRef.current);
    if (!from) return;
    const at = (pickNo: number) => ({
      round: roundForPick(pickNo, teams),
      seat: seatForRoomPick(pickNo, teams, order),
    });
    const here = at(Number(from.getAttribute("data-keep")));
    const cells = stopCells(boxRef.current).map((cell) => ({ ...cell, ...at(cell.pickNo) }));
    const row = cells.filter((cell) => cell.round === here.round).sort((a, b) => a.seat - b.seat);
    const column = cells.filter((cell) => cell.seat === here.seat).sort((a, b) => a.round - b.round);
    const moves: Record<string, () => (typeof cells)[number] | undefined> = {
      ArrowLeft: () => row.filter((cell) => cell.seat < here.seat).at(-1),
      ArrowRight: () => row.find((cell) => cell.seat > here.seat),
      ArrowUp: () => column.filter((cell) => cell.round < here.round).at(-1),
      ArrowDown: () => column.find((cell) => cell.round > here.round),
      Home: () => row[0],
      End: () => row.at(-1),
    };
    const target = moves[event.key]?.();
    if (!target) return;
    event.preventDefault();
    target.controls[0].focus();
  };

  // Bring the column on the clock into view, unless the reader is using the box.
  const pointerInside = useRef(false);
  useEffect(() => {
    const box = boxRef.current;
    if (!box || onClockPickNo === null || pointerInside.current) return;
    if (box.contains(document.activeElement)) return;
    const cell = box.querySelector<HTMLElement>(`[data-keep="${onClockPickNo}"]`);
    if (!cell || typeof box.scrollTo !== "function") return;
    box.scrollTo({
      left: Math.max(0, cell.offsetLeft - (box.clientWidth - cell.offsetWidth) / 2),
      behavior: window.matchMedia?.(REDUCED).matches ? "auto" : "smooth",
    });
  }, [boxRef, onClockPickNo]);

  return (
    <div
      ref={boxRef}
      tabIndex={0}
      role="region"
      aria-label="Draft board, scrolls sideways"
      onPointerEnter={() => {
        pointerInside.current = true;
      }}
      onPointerLeave={() => {
        pointerInside.current = false;
      }}
      onFocus={(event) => {
        const cell = cellFrom(event.target, boxRef.current);
        if (!cell) return;
        chosen.current = Number(cell.getAttribute("data-keep"));
        rove();
      }}
      onKeyDown={onKeyDown}
      // relative, so hidden text is clipped here and cells measure from this box.
      className="ss-scroll relative w-full overflow-x-auto [container-type:inline-size] scroll-pl-20 focus-visible:outline focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-focus"
    >
      <table
        className="min-w-full table-fixed border-separate border-spacing-0 text-xs"
        style={{ width: ROUND_WIDTH + teams * TEAM_WIDTH }}
      >
        <caption className="pb-2 text-left text-sm text-ink-muted">
          {/* Stays in view while the box is scrolled sideways, as wide as the box. */}
          <span className="sticky left-0 inline-block max-w-[100cqw]">
            {boardHelp(order)}
            {arrows && " Arrow keys move between picks."}
          </span>
        </caption>
        <thead>
          <tr>
            <th scope="col" className={ROUND_CELL} style={{ width: ROUND_WIDTH }}>
              Round
            </th>
            {seatNos.map((seatNo) => {
              const seat = bySeat.get(seatNo);
              const mine = seatNo === mySeat;
              const plan = seat ? seatPlan(seat) : null;
              return (
                <th
                  key={seatNo}
                  scope="col"
                  className={`relative break-words border-b border-line px-2 py-2 text-left align-top ${mine ? "ss-row-mine" : ""}`}
                >
                  <div className="flex flex-col items-start gap-1">
                    {seat?.occupant === "member" ? (
                      <MemberNameButton
                        memberKey={String(seatNo)}
                        name={seatLabel(seat, seatNo)}
                        badge={seat.badge}
                      />
                    ) : (
                      <>
                        <span className="font-bold text-ink">{seatLabel(seat, seatNo)}</span>
                        {/* The tag already says "Computer mode". */}
                        <span className="font-normal" aria-hidden={plan ? true : undefined}>
                          Computer
                        </span>
                      </>
                    )}
                    {plan && <PlanTag plan={plan} />}
                    {seat?.autopick && <span className="ss-tag ss-tag-dashed">Autopick</span>}
                    {mine && <span className="font-bold">(You)</span>}
                  </div>
                  {seatNo === clockSeat && (
                    // A new key on a new pick draws the line again.
                    <span key={onClockPickNo} aria-hidden="true" className="md-sweep absolute inset-x-0 bottom-0 h-1 bg-lamp" />
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rounds }, (_, i) => i + 1).map((round) => (
            <tr key={round}>
              <th scope="row" className={`${ROUND_CELL} align-top`}>
                <span className="sr-only">Round </span>
                <span className="ss-display block text-2xl text-ink">{round}</span>
                <RoundArrow round={round} order={order} />
              </th>
              {seatNos.map((seatNo) => {
                const pickNo = pickNoForSeat(round, seatNo, teams, shape);
                const pick = byPickNo.get(pickNo) ?? null;
                return (
                  <BoardCell
                    key={seatNo}
                    pickNo={pickNo}
                    pick={pick}
                    player={pick ? (players.get(pick.entryId) ?? null) : null}
                    rookieNumber={rookies.get(pickNo) ?? null}
                    rookieLabel={labels.get(pickNo) ?? null}
                    href={pick?.kind === "player" ? (playerHref?.(pick.playerId) ?? undefined) : undefined}
                    state={
                      pick ? "made" : pickNo === onClockPickNo ? "onClock" : pickNo === next ? "next" : "open"
                    }
                    mine={seatNo === mySeat}
                    latest={pickNo === latestPickNo}
                    mark={marks?.get(pickNo)?.kind}
                    places={marks?.get(pickNo)?.places}
                    onEditPick={onEditPick ? editPick : undefined}
                  />
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
