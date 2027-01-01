"use client";

import { memo, useRef } from "react";
import { seatForRoomPick } from "@/lib/mock-draft/order";
import type { DraftOrderType, Seat } from "@/lib/mock-draft/types";

/** Picks shown, and how many of them a phone has room for. */
const SHOWN = 12;
const ON_PHONE = 8;
/** Two picks closer together than this are Instant computers: a slide for each would blur. */
const TOO_FAST_MS = 250;

export const SQUARE =
  "ss-fig flex h-6 w-6 shrink-0 items-center justify-center border text-[10px] font-semibold sm:h-7 sm:w-7 sm:text-[11px]";

/** The next picks nobody has made, from the one on the clock. */
export function nextPicks(fromPickNo: number, totalPicks: number, made: ReadonlySet<number>, count = SHOWN): number[] {
  const next: number[] = [];
  for (let pickNo = fromPickNo; pickNo <= totalPicks && next.length < count; pickNo += 1) {
    if (pickNo === fromPickNo || !made.has(pickNo)) next.push(pickNo);
  }
  return next;
}

/**
 * The next twelve picks as squares with their team numbers (design spec 3, P4): lamp for
 * the one on the clock, violet for the reader's, a dashed border for a computer. The band
 * already says "You pick in 8 picks", so the row is hidden from screen readers.
 */
export const DraftPath = memo(function DraftPath({
  pickNo,
  totalPicks,
  made,
  teams,
  order,
  seats,
  mySeat,
}: {
  pickNo: number;
  totalPicks: number;
  made: ReadonlySet<number>;
  teams: number;
  order: DraftOrderType;
  seats: readonly Seat[];
  mySeat: number | null;
}) {
  const last = useRef({ pickNo, at: 0, slides: false });
  if (last.current.pickNo !== pickNo) {
    const now = Date.now();
    last.current = { pickNo, at: now, slides: pickNo > last.current.pickNo && now - last.current.at > TOO_FAST_MS };
  }
  const people = new Set(seats.filter((seat) => seat.occupant === "member").map((seat) => seat.seat));
  return (
    <span aria-hidden="true" data-draft-path="" className="mt-2 block overflow-hidden">
      <span
        // A new key on a new pick runs the slide again.
        key={pickNo}
        className={`flex gap-1 [--md-path-step:28px] sm:[--md-path-step:32px] ${last.current.slides ? "md-path-in" : ""}`}
      >
        {nextPicks(pickNo, totalPicks, made).map((at, index) => {
          const seat = seatForRoomPick(at, teams, order);
          const look =
            index === 0
              ? "border-lamp bg-lamp text-on-lamp"
              : seat === mySeat
                ? "border-violet bg-violet text-on-violet"
                : `border-line text-ink ${people.has(seat) ? "" : "border-dashed"}`;
          return (
            <span key={at} className={`${SQUARE} ${look} ${index >= ON_PHONE ? "max-sm:hidden" : ""}`}>
              {seat === mySeat ? "You" : seat}
            </span>
          );
        })}
      </span>
    </span>
  );
});
