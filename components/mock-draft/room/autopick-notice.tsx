"use client";

import { useEffect, useRef } from "react";
import { useRoomAnnouncer } from "@/components/mock-draft/room-announcer";

export interface AutopickNoticeProps {
  onTakeBack: () => void;
  busy?: boolean;
  /**
   * True only when a live seat event with action "auto" and autopick true, on
   * the reader's own seat, put them here. False when they arrived already on
   * autopick or the owner switched it on: they missed no picks then.
   */
  announce: boolean;
}

/** Shown to a member put on autopick after two missed picks (design spec 12.4). */
export function AutopickNotice({ onTakeBack, busy = false, announce }: AutopickNoticeProps) {
  const announcer = useRoomAnnouncer();
  const said = useRef(false);

  useEffect(() => {
    if (!announce || said.current) return;
    said.current = true;
    announcer.assertive("You missed two picks. The computer is picking for you.");
  }, [announce, announcer]);

  return (
    <div className="band flex items-center justify-between gap-3 px-4 py-2">
      <p className="min-w-0 text-sm text-ink">
        The computer is picking for you.
      </p>
      <button
        type="button"
        className="ss-btn ss-btn-lamp ss-btn-sm shrink-0"
        onClick={() => {
          if (!busy) onTakeBack();
        }}
      >
        {busy ? "Saving" : "Take back control"}
      </button>
    </div>
  );
}
