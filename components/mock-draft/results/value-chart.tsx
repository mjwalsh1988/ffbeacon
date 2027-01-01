"use client";

import { useId, useState } from "react";
import type { StoredSteal } from "@/lib/mock-draft/draft-results";
import { judgePicks, timesMark } from "@/lib/mock-draft/pick-value";
import type { RoomPick, Seat } from "@/lib/mock-draft/types";
import { rookieNumbers, shortPickNumber } from "../board/board-helpers";
import { PlayerNameButton } from "../player-parts";
import { ValueColumns, type ValueColumn } from "../visuals/value-columns";
import { seatName } from "./seat-name";

/**
 * Value by pick for one team at a time (design spec 3, P10). Every team is drawn on the
 * room's scale, so switching teams compares them.
 */

export interface ValueChartProps {
  seats: readonly Seat[];
  picks: readonly RoomPick[];
  /** The best first. Null when they could not be loaded. */
  steals: readonly StoredSteal[] | null;
  mySeat: number | null;
  /** The team shown first. */
  startSeat: number;
  /** The value source's display name. Null when none was stored. */
  sourceName: string | null;
  playerHref: (playerId: string) => string | null;
}

export function ValueChart({ seats, picks, steals, mySeat, startSeat, sourceName, playerHref }: ValueChartProps) {
  const id = useId();
  const [seatNo, setSeatNo] = useState(startSeat);
  const teams = seats.length;
  const judged = judgePicks(picks);
  const scale = Math.max(1, ...[...judged.values()].map((one) => Math.abs(one.rankGap)));
  const rookies = rookieNumbers(picks, teams);
  const columns = picks
    .filter((pick) => pick.seat === seatNo)
    .sort((a, b) => a.pickNo - b.pickNo)
    .map((pick): ValueColumn => {
      const found = judged.get(pick.pickNo);
      const number = rookies.get(pick.pickNo);
      const player = pick.kind === "player";
      return {
        pick: shortPickNumber(pick.pickNo, teams),
        round: pick.round,
        playerId: player ? pick.playerId : null,
        name: player ? pick.name : `${pick.classYear} Rookie Pick ${number ?? ""}`.trim(),
        label: (
          <PlayerNameButton
            entry={pick}
            number={number}
            href={player ? (playerHref(pick.playerId) ?? undefined) : undefined}
          />
        ),
        place: found?.place ?? null,
        gap: found?.rankGap ?? null,
        note: player ? "Not measured for kickers and defenses" : "Not measured for rookie picks",
      };
    });
  const name = seatName(
    seats.find((one) => one.seat === seatNo),
    seatNo,
  );
  const rank = sourceName ? `${sourceName} rank` : "rank";
  const ordered = [...seats].sort((a, b) => Number(b.seat === mySeat) - Number(a.seat === mySeat) || a.seat - b.seat);

  return (
    <section aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="ss-display text-[32px] text-ink sm:text-[40px]">
        Value by pick
      </h2>
      <p className="mt-2 max-w-3xl text-sm text-ink-muted">
        {`Places between when each player was taken and his ${rank} when the draft started. Up means he lasted past his rank. Down means he was taken before it.`}
      </p>
      <div className="mt-4">
        <label htmlFor={`${id}-team`} className="ss-field-label">
          Team
        </label>
        <select
          id={`${id}-team`}
          className="ss-field min-h-11 max-w-full"
          value={String(seatNo)}
          onChange={(event) => setSeatNo(Number(event.target.value))}
        >
          {ordered.map((one) => (
            <option key={one.seat} value={String(one.seat)}>
              {`${seatName(one, one.seat)}${one.seat === mySeat ? " (You)" : ""}`}
            </option>
          ))}
        </select>
      </div>
      <ValueColumns
        columns={columns}
        steals={steals && steals.flatMap((steal) => (steal.seat === seatNo ? [{ playerId: steal.playerId, times: timesMark(steal) }] : []))}
        scale={scale}
        whose={seatNo === mySeat ? "Your" : `${name}:`}
        caption={`Picks by ${name} against their ${rank}`}
      />
    </section>
  );
}
