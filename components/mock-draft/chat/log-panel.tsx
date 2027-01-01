"use client";

import { memo, useRef } from "react";
import { MemberName } from "@/components/member-name";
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
import { EntryPhoto, EntryTag, PlayerNameButton } from "../player-parts";
import { PickTag } from "../visuals/pick-tag";
import { useHoldPlace } from "./use-hold-place";

/**
 * The pick log, newest first, in rounds (design spec 4, 3.5). Each round is a list
 * of its own with a name, and the line over it is hidden from a screen reader so the
 * round is heard once. Not a live region.
 */

const MADE_BY: Partial<Record<PickMadeBy, string>> = {
  timer: "time ran out",
  owner: "picked by the owner",
};

/** Memoized: a chat line must redraw no pick row. */
export const LogPanel = memo(function LogPanel({
  seats,
  picks,
  entries,
  order,
  marks,
  mySeat = null,
}: {
  seats: readonly Seat[];
  picks: readonly RoomPick[];
  /** The pool, for photos. A finished room may have none. */
  entries: readonly PoolEntry[];
  order: DraftOrderType;
  /** Steals and reaches by pick number. */
  marks?: PickMarks;
  /** The reader's team, whose picks are marked. */
  mySeat?: number | null;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  useHoldPlace(rootRef, picks);
  const teams = seats.length;
  const bySeat = new Map(seats.map((seat) => [seat.seat, seat]));
  const players = playersById(entries);
  const rookies = rookieNumbers(picks, teams);
  const newest = [...picks].sort((a, b) => b.pickNo - a.pickNo);
  const rounds: { round: number; picks: RoomPick[] }[] = [];
  for (const pick of newest) {
    const round = Math.ceil(pick.pickNo / teams);
    const group = rounds[rounds.length - 1];
    if (group?.round === round) group.picks.push(pick);
    else rounds.push({ round, picks: [pick] });
  }

  const row = (pick: RoomPick) => {
    const seat = bySeat.get(pick.seat);
    const label = seatLabel(seat, pick.seat);
    const rookie = rookies.get(pick.pickNo);
    const made = MADE_BY[pick.madeBy];
    const mark = marks?.get(pick.pickNo);
    const mine = mySeat !== null && pick.seat === mySeat;
    const member = seat?.occupant === "member";
    return (
      <li
        key={pick.pickNo}
        data-pick={pick.pickNo}
        // The mark goes under the words where the log is narrow. Only the reader's own
        // rows have a left border, as forced colors would draw a clear one.
        className={`grid min-h-[60px] grid-cols-[64px_32px_minmax(0,1fr)] items-start gap-3 border-b border-b-line-soft py-2 sm:grid-cols-[64px_32px_minmax(0,1fr)_auto] lg:grid-cols-[64px_32px_minmax(0,1fr)] xl:grid-cols-[64px_32px_minmax(0,1fr)_auto] ${
          mine ? "border-l-4 border-l-violet-ink pl-2" : "pl-3"
        }`}
      >
        <span>
          <span className="ss-fig block text-[15px] font-bold text-ink">
            {shortPickNumber(pick.pickNo, teams)}
          </span>{" "}
          <span className="ss-fig block text-[13px] text-ink-muted">{`(${pick.pickNo})`}</span>
        </span>
        <EntryPhoto entry={players.get(pick.entryId) ?? pick} size={32} number={rookie} />
        <div className="min-w-0 break-words">
          <p className="flex items-start gap-x-2 text-[15px]">
            {/* The text is at the top of its 44 px, and the line under it uses the rest. */}
            <PlayerNameButton entry={pick} number={rookie} className="inline-flex min-w-0 items-start break-words pb-5" />{" "}
            <EntryTag entry={pick} />
          </p>
          <p className="pointer-events-none -mt-5 text-[13px] text-ink-muted">
            {member ? (
              // Text only: the card opens from the Teams view, the board and the chat.
              <MemberName name={label} badge={seat.badge} />
            ) : (
              <span className="font-bold">{label}</span>
            )}
            {mine && " (You)"}
            {pick.kind === "player" && (
              <>
                {", "}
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
        </div>
        {mark && (
          <span className="col-start-3 row-start-2 sm:col-start-4 sm:row-start-1 lg:col-start-3 lg:row-start-2 xl:col-start-4 xl:row-start-1">
            <PickTag mark={mark} />
          </span>
        )}
      </li>
    );
  };

  return (
    <div ref={rootRef}>
      <p className="text-sm text-ink-muted">
        2.06 is round 2, pick 6. The number in brackets counts from the first pick.
        {order === "snake_3rr" && ` ${THIRD_ROUND_REVERSAL_HELP}`}
      </p>
      {newest.length === 0 ? (
        <p className="mt-4 text-[15px] text-ink-muted">No picks yet. Each pick shows here as it is made.</p>
      ) : (
        rounds.map(({ round, picks: inRound }) => (
          <div key={round} className="mt-2">
            <p
              aria-hidden="true"
              className="ss-kicker flex h-8 items-center bg-ground lg:group-data-[scroller]:sticky lg:group-data-[scroller]:top-0 lg:group-data-[scroller]:z-[1]"
            >
              {`Round ${round}`}
            </p>
            <ol role="list" aria-label={`Round ${round} picks, newest first`}>
              {inRound.map(row)}
            </ol>
          </div>
        ))
      )}
    </div>
  );
});
