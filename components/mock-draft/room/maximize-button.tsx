"use client";

import { useContext, useLayoutEffect, useRef } from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import { RoomMaximizedContext } from "./room-frame";

/**
 * Gives the room the whole screen, and gives the site back (design spec 4, 11.2). Its words say
 * what a press does, as on the draft tray's buttons, so it has no pressed state. It is one element
 * in both states, so it keeps focus, and its right edge stays where it is. Nothing is drawn under
 * 1024 px or outside a room. If that takes the button from under focus, focus goes to the room's h1.
 */
export function MaximizeButton() {
  const room = useContext(RoomMaximizedContext);
  const available = room?.available ?? false;
  const focusTitle = room?.focusTitle;
  const focused = useRef(false);
  useLayoutEffect(() => {
    if (available || !focused.current) return;
    focused.current = false;
    focusTitle?.();
  }, [available, focusTitle]);
  if (!room?.available) return null;
  const Icon = room.maximized ? Minimize2 : Maximize2;
  return (
    <div className="flex shrink-0 items-center justify-end gap-2 whitespace-nowrap">
      <button
        type="button"
        // The ring is drawn inside, as the clock band is right over the row once the page scrolls.
        className="ss-btn ss-btn-outline ss-btn-sm min-w-[132px] focus-visible:!outline-offset-[-3px]"
        onFocus={() => {
          focused.current = true;
        }}
        // A window that loses focus blurs the button too, and it is still the focused one.
        onBlur={(event) => {
          focused.current = document.activeElement === event.currentTarget;
        }}
        onClick={room.toggle}
      >
        <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
        <span>
          {room.maximized ? "Restore" : "Maximize"}
          <span className="sr-only"> draft room</span>
        </span>
      </button>
      {/* Read after the button and drawn before it, so the button stays at the end of its row. */}
      {room.maximized && <span className="order-first text-sm text-ink-subtle">or press Escape</span>}
    </div>
  );
}
