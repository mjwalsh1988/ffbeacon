"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { shortPickNumber } from "@/components/mock-draft/board/board-helpers";
import { AnnouncerOutlet, useRoomAnnouncer } from "@/components/mock-draft/room-announcer";
import { SlideUpDialog } from "@/components/slide-up-dialog";
import { pickedName } from "@/lib/mock-draft/announce-lines";
import type { RoomPick } from "@/lib/mock-draft/types";

export { shortPickNumber };

/** Said and shown by the shell once a fix is saved (design spec 12.3). */
export const FIXED_PICK_LINE = "The draft is still paused. Press Resume when you are ready.";

export interface FixPickDialogProps {
  open: boolean;
  onClose: () => void;
  /** Every made pick of the room. */
  picks: readonly RoomPick[];
  teams: number;
  /** Team name by seat number. */
  teamNames: ReadonlyMap<number, string>;
  /** The pick an "Edit" button opened this on. Null starts on the newest. */
  initialPickNo?: number | null;
  onChangePlayer: (pickNo: number) => void;
  onRemove: (pickNo: number) => void;
  onRewind: (pickNo: number) => void;
  busy?: "remove" | "rewind" | null;
  problem?: string | null;
}

const ACTION = "ss-btn ss-btn-outline ss-btn-sm";
const PICK_GONE = "That pick was removed. Choose another.";
/** No pick has this number. It holds "the chosen pick is gone". */
const GONE = 0;

export function FixPickDialog({
  open,
  onClose,
  picks,
  teams,
  teamNames,
  initialPickNo = null,
  onChangePlayer,
  onRemove,
  onRewind,
  busy = null,
  problem = null,
}: FixPickDialogProps) {
  const id = useId();
  const [chosen, setChosen] = useState<number | null>(initialPickNo);
  const [confirm, setConfirm] = useState<{ action: "remove" | "rewind"; pickNo: number } | null>(null);

  const announcer = useRoomAnnouncer();
  const selectRef = useRef<HTMLSelectElement>(null);
  // ConfirmDialog calls back late and takes a second press, so one answer counts.
  const answered = useRef(false);
  const ask = (action: "remove" | "rewind", pickNo: number) => {
    answered.current = false;
    setConfirm({ action, pickNo });
  };

  const newestFirst = [...picks].sort((a, b) => b.pickNo - a.pickNo);
  const newest = newestFirst[0]?.pickNo ?? null;
  const current = chosen ?? initialPickNo ?? newest;
  const pick = newestFirst.find((one) => one.pickNo === current) ?? null;
  const gone = pick === null && newest !== null;

  useEffect(() => {
    if (open) setChosen(initialPickNo);
    else {
      setChosen(null);
      setConfirm(null);
    }
  }, [open, initialPickNo]);

  // The dialog keeps the pick it opened on, however many are made after it.
  useEffect(() => {
    if (open && chosen === null && newest !== null) setChosen(initialPickNo ?? newest);
  }, [open, chosen, newest, initialPickNo]);

  useEffect(() => {
    if (!open || !gone || chosen === GONE) return;
    setChosen(GONE);
    setConfirm(null);
    // The owner's own remove or rewind is not news.
    if (!busy) announcer.polite(PICK_GONE);
    if (document.activeElement === document.body) selectRef.current?.focus();
  }, [open, gone, chosen, busy, announcer]);

  const teamName = (seat: number) => teamNames.get(seat) ?? `Team ${seat}`;
  const nameOf = (one: RoomPick) => pickedName(one, picks, teams);
  const later = pick ? picks.filter((one) => one.pickNo > pick.pickNo).length : 0;

  // The pick being asked about may be gone by the time the owner answers.
  const asked = confirm ? (picks.find((one) => one.pickNo === confirm.pickNo) ?? null) : null;
  const askedCount = asked ? picks.filter((one) => one.pickNo >= asked.pickNo).length : 0;

  const actions = pick
    ? [
        {
          key: "change",
          label: "Change the player",
          help: `${nameOf(pick)} goes back to the list.`,
          run: () => onChangePlayer(pick.pickNo),
        },
        {
          key: "remove",
          label: "Remove this pick",
          help: `${teamName(pick.seat)} picks again, then the draft carries on from where it was.`,
          run: () => ask("remove", pick.pickNo),
        },
        {
          key: "rewind",
          label: "Rewind to here",
          help:
            later === 0
              ? "Removes this pick."
              : `Removes this pick and the ${later === 1 ? "one" : later} after it.`,
          run: () => ask("rewind", pick.pickNo),
        },
      ]
    : [];

  return (
    <>
      <SlideUpDialog open={open} onClose={onClose} label="Fix a pick" title="Fix a pick">
        <AnnouncerOutlet />
        <p className="text-sm text-ink-muted">The draft pauses while you fix a pick.</p>
        {problem && <p className="mt-3 border-l-4 border-flare-ink pl-3 text-sm text-ink">{problem}</p>}
        {gone && <p className="mt-4 text-sm text-ink">{PICK_GONE}</p>}
        {newest === null ? (
          <p className="mt-4 text-sm text-ink">No picks have been made yet.</p>
        ) : (
          <>
            <label htmlFor={`${id}-pick`} className="ss-field-label mt-4">
              Pick
            </label>
            <select
              id={`${id}-pick`}
              ref={selectRef}
              className="ss-field"
              value={pick ? String(pick.pickNo) : ""}
              onChange={(event) => setChosen(Number(event.target.value))}
            >
              {!pick && (
                <option value="" disabled>
                  Choose a pick
                </option>
              )}
              {newestFirst.map((one) => (
                <option key={one.pickNo} value={String(one.pickNo)}>
                  {`${shortPickNumber(one.pickNo, teams)} (${one.pickNo}) ${teamName(one.seat)}: ${nameOf(one)}`}
                </option>
              ))}
            </select>
            <ul role="list" className="mt-4">
              {actions.map((action) => (
                <li key={action.key} className="border-b border-line-soft py-3">
                  <button
                    type="button"
                    className={ACTION}
                    aria-describedby={`${id}-${action.key}`}
                    onClick={() => {
                      if (!busy) action.run();
                    }}
                  >
                    {busy === action.key ? "Saving" : action.label}
                  </button>
                  <p id={`${id}-${action.key}`} className="mt-1 text-sm text-ink-muted">
                    {action.help}
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}
      </SlideUpDialog>
      {open && confirm && asked && (
        <ConfirmDialog
          tone="danger"
          focusCancel
          announcer={<AnnouncerOutlet />}
          title={
            confirm.action === "remove" ? `Remove pick ${asked.pickNo}?` : `Rewind to pick ${asked.pickNo}?`
          }
          description={
            confirm.action === "remove"
              ? `${nameOf(asked)} goes back to the list. ${teamName(asked.seat)} picks again.`
              : `This removes ${askedCount} ${askedCount === 1 ? "pick" : "picks"}. The players go back to the list.`
          }
          confirmLabel={confirm.action === "remove" ? "Remove pick" : "Rewind"}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            if (answered.current) return;
            answered.current = true;
            setConfirm(null);
            (confirm.action === "remove" ? onRemove : onRewind)(asked.pickNo);
          }}
        />
      )}
    </>
  );
}
