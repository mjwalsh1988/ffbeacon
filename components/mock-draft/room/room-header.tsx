"use client";

import type { ReactNode } from "react";
import { useRoomAnnouncer } from "@/components/mock-draft/room-announcer";
import { ThreeRrTag } from "@/components/mock-draft/three-rr-tag";

/** Where focus goes back to when the owner cancels picking for a team. */
export const ROOM_CONTROLS_BUTTON_ID = "md-room-controls";

const KICKERS = {
  live: "Mock draft, live",
  paused: "Mock draft, paused",
  complete: "Mock draft, finished",
} as const;

export interface RoomHeaderProps {
  status: keyof typeof KICKERS;
  roomName: string;
  /** The reader's team. Null for a watcher. */
  myTeam: { seat: number; teamName: string | null } | null;
  formatName: string;
  teams: number;
  rounds: number;
  rookiePicks: boolean;
  thirdRoundReversal: boolean;
  isOwner: boolean;
  /** Holds mock_draft.manage_rooms without owning the room. */
  canManage: boolean;
  /** A watcher or late arrival, with a computer team open. */
  canTakeTeam: boolean;
  /** True while a pause or resume request runs. */
  pauseBusy?: boolean;
  onPause: () => void;
  onResume: () => void;
  onOpenControls: () => void;
  onOpenSettings: () => void;
  onTakeTeam: () => void;
  /** The "Read the room" button. */
  readTheRoom?: ReactNode;
}

const BUTTON = "ss-btn ss-btn-outline ss-btn-sm";

export function RoomHeader({
  status,
  roomName,
  myTeam,
  formatName,
  teams,
  rounds,
  rookiePicks,
  thirdRoundReversal,
  isOwner,
  canManage,
  canTakeTeam,
  pauseBusy = false,
  onPause,
  onResume,
  onOpenControls,
  onOpenSettings,
  onTakeTeam,
  readTheRoom,
}: RoomHeaderProps) {
  const announcer = useRoomAnnouncer();
  const running = status !== "complete";
  const tags = [formatName, `${teams} teams`, `${rounds} rounds`, ...(rookiePicks ? ["Rookie picks"] : [])];
  const teamLine = myTeam
    ? `You are team ${myTeam.seat}${myTeam.teamName ? `, ${myTeam.teamName}` : ""}.`
    : "You are watching.";

  return (
    <header className="grid gap-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:py-6 room-max:!py-2">
      {/* Maximized, these share a line or two, so the board starts higher. */}
      <div className="min-w-0 room-max:flex room-max:flex-wrap room-max:items-center room-max:gap-x-4 room-max:gap-y-1">
        <p className="ss-kicker">{KICKERS[status]}</p>
        <h1 className="ss-display mt-2 break-words text-[30px] sm:text-[44px] room-max:!mt-0 room-max:!text-[30px]">{roomName}</h1>
        <p className="text-sm text-ink-muted">{teamLine}</p>
        <ul role="list" className="mt-3 room-max:!mt-0 flex flex-wrap items-center gap-2">
          {tags.map((tag) => (
            <li key={tag}>
              <span className="ss-tag ss-tag-wash">{tag}</span>
            </li>
          ))}
          {thirdRoundReversal && (
            <li>
              <ThreeRrTag explain />
            </li>
          )}
        </ul>
      </div>
      <div className="flex flex-wrap gap-2 sm:justify-end">
        {running && isOwner && (
          <button
            type="button"
            className={BUTTON}
            aria-disabled={pauseBusy ? true : undefined}
            onClick={() => {
              if (pauseBusy) announcer.polite("Saving.");
              else (status === "paused" ? onResume : onPause)();
            }}
          >
            {pauseBusy ? "Saving" : status === "paused" ? "Resume" : "Pause"}
          </button>
        )}
        {running && (isOwner || canManage) && (
          <button
            type="button"
            id={ROOM_CONTROLS_BUTTON_ID}
            className={BUTTON}
            aria-haspopup="dialog"
            onClick={onOpenControls}
          >
            Room controls
          </button>
        )}
        <button type="button" className={BUTTON} aria-haspopup="dialog" onClick={onOpenSettings}>
          Settings
        </button>
        {readTheRoom}
        {running && canTakeTeam && (
          <button
            type="button"
            className="ss-btn ss-btn-lamp ss-btn-sm"
            aria-haspopup="dialog"
            onClick={onTakeTeam}
          >
            Take a team
          </button>
        )}
      </div>
    </header>
  );
}
