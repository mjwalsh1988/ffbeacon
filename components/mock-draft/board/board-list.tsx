"use client";

import { useRef, type RefObject } from "react";
import { MemberName } from "@/components/member-name";
import { roundForPick, seatForRoomPick, totalPicks } from "@/lib/mock-draft/order";
import { InjuryFlag } from "../injury-flag";
import { EntryPhoto, EntryTag, NflLine, PlayerNameButton } from "../player-parts";
import { PickTag } from "../visuals/pick-tag";
import {
  FOCUS_RING,
  playersById,
  rookieNumbers,
  roundDirectionWords,
  seatLabel,
  shortPickNumber,
  THIRD_ROUND_REVERSAL_HELP,
  yourNextPickNo,
} from "./board-helpers";
import type { BoardProps } from "./board-table";
import { useKeptFocus } from "./use-kept-focus";

/** The board as one row per pick, in pick order (design spec 7.2). */

export function BoardList({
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
  fallbackRef,
}: BoardProps & { fallbackRef: RefObject<HTMLElement | null> }) {
  const containerRef = useRef<HTMLDivElement>(null);
  useKeptFocus(containerRef, fallbackRef);

  const teams = seats.length;
  const bySeat = new Map(seats.map((seat) => [seat.seat, seat]));
  const byPickNo = new Map(picks.map((pick) => [pick.pickNo, pick]));
  const players = playersById(entries);
  const rookies = rookieNumbers(picks, teams);
  const clock = onClockPickNo !== null && !byPickNo.has(onClockPickNo) ? onClockPickNo : null;
  const shown = [...byPickNo.keys(), ...(clock === null ? [] : [clock])].sort((a, b) => a - b);
  const toGo = totalPicks(teams, rounds) - shown.length;
  const next = yourNextPickNo(mySeat, onClockPickNo, teams, rounds, order, new Set(byPickNo.keys()));
  const byRound = new Map<number, number[]>();
  for (const pickNo of shown) {
    const round = roundForPick(pickNo, teams);
    byRound.set(round, [...(byRound.get(round) ?? []), pickNo]);
  }

  // Plain names: the member card opens from the board, Teams and the room, and a
  // button on every row would double the tab stops.
  const drafter = (seatNo: number) => {
    const seat = bySeat.get(seatNo);
    return seat?.occupant === "member" ? (
      <MemberName name={seatLabel(seat, seatNo)} badge={seat.badge} />
    ) : (
      <span>
        <span className="font-bold text-ink">{seatLabel(seat, seatNo)}</span>{" "}
        <span className="text-ink-muted">Computer</span>
      </span>
    );
  };

  return (
    <div ref={containerRef}>
      <p className="text-sm text-ink-muted">
        2.06 is round 2, pick 6. The number in brackets counts from the first pick.
        {order === "snake_3rr" && ` ${THIRD_ROUND_REVERSAL_HELP}`}
      </p>
      {shown.length === 0 && <p className="mt-4 text-sm text-ink-muted">No picks yet.</p>}
      {Array.from(byRound, ([round, pickNos]) => (
        <div key={round} className="mt-6">
          <h3 className="ss-display border-b border-line pb-2 text-2xl text-ink">
            {`Round ${round}, ${roundDirectionWords(round, order)}`}
          </h3>
          <ol role="list">
            {pickNos.map((pickNo) => {
              const pick = byPickNo.get(pickNo);
              const seatNo = pick?.seat ?? seatForRoomPick(pickNo, teams, order);
              const mine = seatNo === mySeat;
              const player = pick ? players.get(pick.entryId) : undefined;
              const rookie = rookies.get(pickNo);
              const mark = pick && marks?.get(pickNo);
              return (
                <li
                  key={pickNo}
                  data-keep={pickNo}
                  tabIndex={-1}
                  className={`flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line-soft py-2 ${FOCUS_RING} ${
                    mine ? "ss-row-mine px-2" : ""
                  } ${pick ? "" : "otc-onclock-cell px-2"}`}
                >
                  <span className="ss-fig text-sm font-bold text-ink">{`${shortPickNumber(pickNo, teams)} (${pickNo})`}</span>
                  {pick ? (
                    <span key={pick.entryId} className="flex flex-wrap items-center gap-2">
                      <EntryPhoto entry={player ?? pick} size={40} number={rookie} />
                      <PlayerNameButton
                        entry={pick}
                        number={rookie}
                        href={
                          pick.kind === "player" ? (playerHref?.(pick.playerId) ?? undefined) : undefined
                        }
                      />
                      <EntryTag entry={pick} />
                      {pick.kind === "player" && (
                        <>
                          <InjuryFlag name={pick.name} injury={player?.injury} />
                          <NflLine code={pick.nflTeam} position={pick.position} />
                        </>
                      )}
                    </span>
                  ) : (
                    <span className="ss-display text-xl text-ink">On the clock</span>
                  )}
                  {drafter(seatNo)}
                  {!pick && bySeat.get(seatNo)?.autopick && (
                    <span className="ss-tag ss-tag-dashed">Autopick</span>
                  )}
                  {mine && <span className="ss-label">{pick ? "Yours" : "You"}</span>}
                  {pickNo === latestPickNo && pick && <span className="ss-label">Latest</span>}
                  {pick?.changed && <span className="ss-label">Changed</span>}
                  {mark && <PickTag mark={mark} />}
                  {pick && onEditPick && (
                    <button
                      type="button"
                      className="ss-btn ss-btn-outline ss-btn-sm"
                      onClick={() => onEditPick(pickNo)}
                    >
                      Edit<span className="sr-only">{` pick ${pickNo}`}</span>
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      ))}
      {toGo > 0 && (
        <p className="mt-4 text-sm text-ink-muted">
          {`${toGo} ${toGo === 1 ? "pick" : "picks"} to go.`}
          {next !== null && ` Your next pick is ${shortPickNumber(next, teams)} (${next}).`}
        </p>
      )}
    </div>
  );
}
