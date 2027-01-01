"use client";

import { useEffect, useRef } from "react";
import { AnnouncerOutlet } from "@/components/mock-draft/room-announcer";
import { SlideUpDialog } from "@/components/slide-up-dialog";

export interface OpenTeam {
  seat: number;
  teamName: string;
  /** Players on its roster so far. */
  players: number;
}

export interface TakeTeamDialogProps {
  open: boolean;
  onClose: () => void;
  /** Computer teams that can be taken over. */
  teams: readonly OpenTeam[];
  onTake: (seat: number) => void;
  /** The seat whose request is running. */
  busySeat?: number | null;
  /** Why the last try failed, shown in the dialog. */
  problem?: string | null;
}

export function TakeTeamDialog({
  open,
  onClose,
  teams,
  onTake,
  busySeat = null,
  problem = null,
}: TakeTeamDialogProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const count = teams.length;
  const openSeats = teams.map((team) => team.seat).join(",");

  // A team someone else took leaves the list, and its button with it.
  useEffect(() => {
    if (open && document.activeElement === document.body) headingRef.current?.focus();
  }, [open, openSeats]);

  return (
    <SlideUpDialog open={open} onClose={onClose} label="Take a team" title="Take a team" titleRef={headingRef}>
      <AnnouncerOutlet />
      {problem && <p className="mt-3 border-l-4 border-flare-ink pl-3 text-sm text-ink">{problem}</p>}
      {count === 0 ? (
        <p className="mt-3 text-sm text-ink-muted">No computer team is open.</p>
      ) : (
        <ul role="list" className="mt-4">
          {teams.map((team) => (
            <li
              key={team.seat}
              className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft py-3"
            >
              <span className="min-w-0 break-words">
                {`${team.teamName}, ${team.players} ${team.players === 1 ? "player" : "players"} so far`}
              </span>
              <button
                type="button"
                className="ss-btn ss-btn-outline ss-btn-sm"
                onClick={() => {
                  if (busySeat === null) onTake(team.seat);
                }}
              >
                {busySeat === team.seat ? "Saving" : "Take over"}
                <span className="sr-only">{` ${team.teamName}`}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </SlideUpDialog>
  );
}
