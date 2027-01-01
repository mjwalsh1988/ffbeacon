"use client";

import { memo } from "react";
import { NflTeamLogo } from "@/components/nfl-team-logo";
import type { PickKind } from "@/lib/mock-draft/pick-value";
import type { PlayerEntry, RoomPick } from "@/lib/mock-draft/types";
import { InjuryFlag } from "../injury-flag";
import { EntryPhoto, EntryTag, PlayerNameButton } from "../player-parts";
import { PickTag } from "../visuals/pick-tag";
import { FOCUS_RING } from "./board-helpers";

/** One cell of the draft board (design spec 7.1). */

export interface BoardCellProps {
  pickNo: number;
  /** Null for a pick that has not been made. */
  pick: RoomPick | null;
  /** The pool player behind the pick, when the pool is still there. */
  player: PlayerEntry | null;
  /** "1.01" for a rookie pick. */
  rookieNumber: string | null;
  /** "2027 1.01" for a rookie pick. */
  rookieLabel: string | null;
  /** The player's page, on results. */
  href?: string;
  state: "made" | "onClock" | "next" | "open";
  mine: boolean;
  latest: boolean;
  /** A steal or a reach, and the places it is printed with. */
  mark?: PickKind;
  places?: number;
  /** Given to the owner while the draft is paused. */
  onEditPick?: (pickNo: number) => void;
}

const CELL = "border-b border-r border-line-soft py-2 pr-2 text-left align-top";

function madeContent(
  pick: RoomPick,
  { pickNo, player, rookieNumber, rookieLabel, href, mine, latest, mark, places }: BoardCellProps,
) {
  const note = `${mine ? ", yours" : ""}${latest ? ", latest" : ""}`;
  return (
    // Keyed by the entry, so a button is never reused for a different player.
    <div key={pick.entryId} className={`flex flex-col items-start gap-1 ${latest ? "md-pick-in" : ""}`}>
      <div className="flex w-full items-center justify-between gap-2">
        <span className="ss-label">{`#${pickNo}${note}`}</span>
        <EntryTag entry={pick} />
      </div>
      {pick.changed && <span className="ss-label">Changed</span>}
      <div className="flex items-center gap-2">
        <EntryPhoto entry={player ?? pick} size={40} number={rookieNumber ?? undefined} />
        {pick.kind === "player" ? (
          <PlayerNameButton entry={pick} href={href} className="min-w-0 break-words" />
        ) : (
          <span className="flex flex-col">
            <span className="font-bold text-ink">{rookieLabel ?? pick.classYear}</span>
            <span>Rookie pick</span>
          </span>
        )}
      </div>
      {pick.kind === "player" && (
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-ink-subtle">
          <span className="inline-flex items-center gap-1">
            {pick.nflTeam && pick.position !== "DEF" && (
              <span className={`inline-flex ${pick.nflTeam === "CAR" ? "dark:bg-ink" : ""}`}>
                <NflTeamLogo team={pick.nflTeam} size={16} />
              </span>
            )}
            {pick.nflTeam ?? "Free agent"}
          </span>
          <InjuryFlag name={pick.name} injury={player?.injury} />
          {mark && places !== undefined && <PickTag mark={{ kind: mark, places }} />}
        </span>
      )}
    </div>
  );
}

function Cell(props: BoardCellProps) {
  const { pickNo, pick, state, mine, onEditPick } = props;
  const look = pick
    ? mine
      ? "ss-row-mine"
      : ""
    : state === "onClock"
      ? "otc-onclock-cell"
      : state === "next"
        ? "bg-wash"
        : "";
  // The bar takes its 4 px out of the padding, so marked and plain cells line up.
  const edge =
    !pick || !props.mark
      ? "pl-2"
      : props.mark === "reach"
        ? "border-l-4 border-l-line-strong pl-1 [border-left-style:dashed]"
        : "border-l-4 border-l-lamp pl-1";
  return (
    <td data-keep={pickNo} tabIndex={-1} className={`${CELL} ${edge} ${FOCUS_RING} ${look}`}>
      {pick ? (
        madeContent(pick, props)
      ) : (
        <div className="flex flex-col items-start gap-1">
          <span className="ss-label">{`#${pickNo}`}</span>
          {state === "onClock" ? (
            <>
              <span className="ss-display text-xl text-ink">On the clock</span>
              {mine && <span className="font-bold text-ink">You</span>}
              <span aria-hidden="true" className="md-sweep h-1 w-full bg-lamp" />
            </>
          ) : (
            <span className={state === "next" ? "font-bold text-ink" : "text-ink-subtle"}>
              {state === "next" ? "Your next pick" : "Open"}
            </span>
          )}
        </div>
      )}
      {/* Outside the keyed div, so a changed pick leaves this button in place. */}
      {pick && onEditPick && (
        <button type="button" className="ss-btn ss-btn-outline ss-btn-sm mt-1" onClick={() => onEditPick(pickNo)}>
          Edit<span className="sr-only">{` pick ${pickNo}`}</span>
        </button>
      )}
    </td>
  );
}

/** Redraws on the entry, the state and the injury level (design spec 7.1). */
export const BoardCell = memo(
  Cell,
  (a, b) =>
    a.pickNo === b.pickNo &&
    a.state === b.state &&
    a.mine === b.mine &&
    a.latest === b.latest &&
    a.mark === b.mark &&
    a.places === b.places &&
    a.rookieNumber === b.rookieNumber &&
    a.href === b.href &&
    a.pick?.entryId === b.pick?.entryId &&
    a.pick?.changed === b.pick?.changed &&
    a.player?.sleeperId === b.player?.sleeperId &&
    a.player?.injury?.level === b.player?.injury?.level &&
    a.onEditPick === b.onEditPick,
);
