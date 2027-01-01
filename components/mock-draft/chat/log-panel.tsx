"use client";

import { NflTeamLogo } from "@/components/nfl-team-logo";
import type { PickMarks } from "@/lib/mock-draft/pick-marks";
import type { DraftOrderType, PickMadeBy, PoolEntry, RoomPick, Seat } from "@/lib/mock-draft/types";
import {
  playersById,
  rookieNumbers,
  seatLabel,
  shortPickNumber,
  THIRD_ROUND_REVERSAL_HELP,
} from "../board/board-helpers";
import { MemberNameButton } from "../member-name-button";
import { EntryPhoto, PlayerNameButton } from "../player-parts";
import { PickTag } from "../visuals/pick-tag";

/** The pick log, newest first (design spec 11.4). Not a live region. */

const MADE_BY: Partial<Record<PickMadeBy, string>> = {
  timer: "time ran out",
  owner: "picked by the owner",
};

export function LogPanel({
  seats,
  picks,
  entries,
  order,
  marks,
}: {
  seats: readonly Seat[];
  picks: readonly RoomPick[];
  /** The pool, for photos. A finished room may have none. */
  entries: readonly PoolEntry[];
  order: DraftOrderType;
  /** Steals and reaches by pick number. */
  marks?: PickMarks;
}) {
  const teams = seats.length;
  const bySeat = new Map(seats.map((seat) => [seat.seat, seat]));
  const players = playersById(entries);
  const rookies = rookieNumbers(picks, teams);
  const newest = [...picks].sort((a, b) => b.pickNo - a.pickNo);

  return (
    <div>
      <p className="text-sm text-ink-muted">
        2.06 is round 2, pick 6. The number in brackets counts from the first pick.
        {order === "snake_3rr" && ` ${THIRD_ROUND_REVERSAL_HELP}`}
      </p>
      {newest.length === 0 ? (
        <p className="mt-4 text-sm text-ink-muted">No picks yet.</p>
      ) : (
        <ol role="list" className="mt-2">
          {newest.map((pick) => {
            const seat = bySeat.get(pick.seat);
            const label = seatLabel(seat, pick.seat);
            const rookie = rookies.get(pick.pickNo);
            const made = MADE_BY[pick.madeBy];
            const mark = marks?.get(pick.pickNo);
            return (
              <li
                key={pick.pickNo}
                className="flex items-center gap-3 border-b border-line-soft py-2"
              >
                {/* As wide as the longest number, so every name starts in one line. */}
                <span className="ss-fig w-24 shrink-0 text-sm font-bold text-ink">
                  {`${shortPickNumber(pick.pickNo, teams)} (${pick.pickNo})`}
                </span>
                <EntryPhoto
                  entry={players.get(pick.entryId) ?? pick}
                  size={28}
                  number={rookie}
                />
                <p className="min-w-0 flex-1 break-words text-sm text-ink">
                  {seat?.occupant === "member" ? (
                    // The log shows who holds the team now, so the seat is right here.
                    <MemberNameButton memberKey={String(pick.seat)} name={label} badge={seat.badge} />
                  ) : (
                    <span className="font-bold">{label}</span>
                  )}
                  {": "}
                  <PlayerNameButton entry={pick} number={rookie} />
                  {pick.kind === "player" && (
                    <>
                      {`, ${pick.position}, `}
                      {pick.nflTeam && pick.position !== "DEF" && (
                        <span
                          className={`mr-1 inline-block align-middle ${pick.nflTeam === "CAR" ? "dark:bg-ink" : ""}`}
                        >
                          <NflTeamLogo team={pick.nflTeam} size={16} />
                        </span>
                      )}
                      {pick.nflTeam ?? "Free agent"}
                    </>
                  )}
                  {pick.changed && " (changed)"}
                  {made && ` (${made})`}
                </p>
                {mark && (
                  <span className="shrink-0">
                    <PickTag mark={mark} />
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
