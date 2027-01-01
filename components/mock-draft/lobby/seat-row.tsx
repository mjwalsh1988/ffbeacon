"use client";

import { useId, type FormEvent } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { RANDOM_CPU_PLAN, type CpuMode } from "@/lib/mock-draft/cpu-modes";
import type { CpuPlan, Seat } from "@/lib/mock-draft/types";
import { MemberNameButton } from "../member-name-button";
import { PlanTag } from "../plan-tag";
import { OpenHole } from "../player-parts";
import { PlanSelect } from "./plan-select";

/**
 * One team in the lobby list (design spec 4). Each control carries data-seat and
 * data-control so the lobby can put focus back after the list changes.
 */

export type SeatControl = "take" | "leave" | "up" | "down" | "open" | "make-owner";

/** The team being worked on by a running request. */
export interface SeatBusy {
  control: SeatControl;
  seat: number;
}

export interface SeatRowProps {
  seat: Seat;
  /** The reader's own team. */
  mine: boolean;
  /** The reader has no team, so an open one can be taken. */
  canTake: boolean;
  /** The first open team while the reader has none. */
  firstOpen: boolean;
  /** Wait is chosen, so the owner picks for an empty team. */
  wait: boolean;
  isOwner: boolean;
  /** The owner sets the order by hand. */
  canMove: boolean;
  first: boolean;
  last: boolean;
  busy: SeatBusy | null;
  onTake: (seat: number) => void;
  onLeave: (seat: number) => void;
  onMove: (seat: number, direction: "up" | "down") => void;
  /** The computer modes this room can use. Left out means every mode. */
  modes?: readonly CpuMode[];
  onPlanChange: (seat: number, plan: CpuPlan) => void | boolean | Promise<boolean | void>;
  /** The reader's team name as typed. The lobby keeps it, so a move does too. */
  teamName: string;
  onTeamNameChange: (name: string) => void;
  /** Saves the reader's own team name. */
  onSaveTeamName: () => void;
  savingName: boolean;
  /** Why the team name was refused, in words. */
  nameProblem: string | null;
  /** Owner only: empty another person's seat, or give them the room. */
  onOpenSeat?: (seat: number) => void;
  onHandOver?: (seat: number) => void;
}

const OUTLINE = "ss-btn ss-btn-outline ss-btn-sm";
const ICON = "ss-btn ss-btn-outline ss-btn-sm min-h-11 min-w-11";
// The row's ink is white, and the outline button's hover fill is near white by day.
const MINE_HOVER = " hover:!bg-transparent hover:underline";

export function SeatRow({
  seat,
  mine,
  canTake,
  firstOpen,
  wait,
  isOwner,
  canMove,
  first,
  last,
  busy,
  onTake,
  onLeave,
  onMove,
  modes,
  onPlanChange,
  teamName,
  onTeamNameChange,
  onSaveTeamName,
  savingName,
  nameProblem,
  onOpenSeat,
  onHandOver,
}: SeatRowProps) {
  const id = useId();
  const n = seat.seat;
  const open = seat.occupant !== "member";
  const name = seat.displayName ?? `Team ${n}`;
  const moveName = open ? `team ${n}` : name;
  const hover = mine ? MINE_HOVER : "";

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!savingName) onSaveTeamName();
  };

  const running = (control: SeatControl) => busy?.control === control && busy.seat === n;

  return (
    <li className={`ss-row flex-wrap !items-center${mine ? " ss-row-mine ss-row-edge" : ""}`}>
      <span className="ss-display w-8 shrink-0 text-3xl text-ink sm:w-12">
        <span className="sr-only">Team </span>
        {n}
      </span>
      {open ? (
        <span className="inline-flex max-sm:hidden">
          <OpenHole size={40} />
        </span>
      ) : (
        <span
          aria-hidden="true"
          className={`ss-display flex h-10 w-10 shrink-0 items-center justify-center text-2xl ${
            mine ? "bg-lamp text-on-lamp" : "bg-wash text-ink"
          }`}
        >
          {name.slice(0, 1).toUpperCase()}
        </span>
      )}
      <div className={`min-w-0 ${open ? "max-sm:shrink-0 sm:flex-1 sm:basis-40" : "flex-1 basis-40"}`}>
        {open ? (
          <>
            <p className="font-bold text-ink">Open</p>
            {/* A phone has this once, over the list. */}
            <p className="text-sm text-ink-muted max-sm:hidden">
              {wait ? "The room owner picks if nobody joins" : "Computer team if nobody joins"}
            </p>
          </>
        ) : (
          <>
            <p className="flex flex-wrap items-center gap-2">
              <span data-seat={n} data-control="name" className="inline-flex max-w-full">
                <MemberNameButton memberKey={String(n)} name={name} badge={seat.badge} />
              </span>
              {mine && <span className="ss-tag ss-tag-ink">You</span>}
            </p>
            {!mine && seat.teamName && <p className="break-words text-sm text-ink-muted">{seat.teamName}</p>}
          </>
        )}
      </div>
      {open &&
        (isOwner ? (
          <div data-seat={n} data-control="plan" className="min-w-0 max-sm:flex-1">
            <PlanSelect seat={n} plan={seat.cpuPlan ?? RANDOM_CPU_PLAN} modes={modes} onChange={onPlanChange} />
          </div>
        ) : (
          seat.cpuPlan && <PlanTag plan={seat.cpuPlan} />
        ))}
      {canMove && (
        <div className="flex gap-2">
          {(["up", "down"] as const).map((direction) => {
            const end = direction === "up" ? first : last;
            const Icon = direction === "up" ? ArrowUp : ArrowDown;
            return (
              <button
                key={direction}
                type="button"
                className={`${ICON}${hover}`}
                aria-label={`Move ${moveName} ${direction}`}
                aria-disabled={end ? true : undefined}
                data-seat={n}
                data-control={direction}
                onClick={() => onMove(n, direction)}
              >
                <Icon aria-hidden="true" className="h-4 w-4" />
              </button>
            );
          })}
        </div>
      )}
      {open && canTake && (
        // Keyed, so this is never reused as the Leave button under focus.
        <button
          key="take"
          type="button"
          className={`ss-btn ss-btn-sm ${firstOpen && !isOwner ? "ss-btn-lamp" : "ss-btn-outline"}`}
          data-seat={n}
          data-control="take"
          onClick={() => onTake(n)}
        >
          {running("take") ? "Saving" : "Take this team"}
          <span className="sr-only">{`, team ${n}`}</span>
        </button>
      )}
      {mine && (
        <button
          key="leave"
          type="button"
          className={`${OUTLINE}${hover}`}
          data-seat={n}
          data-control="leave"
          onClick={() => onLeave(n)}
        >
          {running("leave") ? "Saving" : "Leave team"}
        </button>
      )}
      {!open && !mine && onOpenSeat && onHandOver && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={OUTLINE}
            data-seat={n}
            data-control="open"
            aria-haspopup="dialog"
            onClick={() => onOpenSeat(n)}
          >
            {running("open") ? "Saving" : "Remove from room"}
            <span className="sr-only">{`, ${name}`}</span>
          </button>
          <button
            type="button"
            className={OUTLINE}
            data-seat={n}
            data-control="make-owner"
            aria-haspopup="dialog"
            onClick={() => onHandOver(n)}
          >
            {running("make-owner") ? "Saving" : "Make room owner"}
            <span className="sr-only">{`, ${name}`}</span>
          </button>
        </div>
      )}
      {mine && (
        <form noValidate onSubmit={save} className="flex w-full flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1 basis-48">
            <label className="ss-field-label" htmlFor={`${id}-team`}>
              Team name
            </label>
            <input
              id={`${id}-team`}
              type="text"
              className="ss-field"
              maxLength={30}
              value={teamName}
              data-seat={n}
              data-control="team-name"
              aria-invalid={nameProblem ? true : undefined}
              aria-describedby={nameProblem ? `${id}-problem` : undefined}
              onChange={(event) => onTeamNameChange(event.target.value)}
            />
            {nameProblem && (
              <p id={`${id}-problem`} className="mt-1 text-sm text-ink">
                {nameProblem}
              </p>
            )}
          </div>
          <button
            type="submit"
            // As tall as the field beside it.
            className={`ss-btn ss-btn-outline${hover}`}
            data-seat={n}
            data-control="save-name"
            aria-disabled={savingName ? true : undefined}
          >
            {savingName ? "Saving" : "Save"}
            <span className="sr-only"> team name</span>
          </button>
        </form>
      )}
    </li>
  );
}
