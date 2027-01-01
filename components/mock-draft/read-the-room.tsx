"use client";

import { useEffect, useRef } from "react";
import { Volume2 } from "lucide-react";
import { useRoomAnnouncer } from "./room-announcer";
import { takesTyping } from "./takes-typing";

/**
 * Read the room (design spec 13.4): the button, and Shift and R from anywhere
 * but a text field, send one spoken summary to the announcer. The shortcut can
 * be turned off (WCAG 2.1.4); the button always works.
 */
export function ReadTheRoom({ build, shortcut }: { build: () => string; shortcut: boolean }) {
  const announcer = useRoomAnnouncer();
  const buildRef = useRef(build);
  buildRef.current = build;

  useEffect(() => {
    if (!shortcut) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.shiftKey || e.key.toLowerCase() !== "r") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // A held key repeats, which would start the summary over and over.
      if (e.repeat || takesTyping(e.target as Element | null)) return;
      e.preventDefault();
      announcer.now(buildRef.current());
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [shortcut, announcer]);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        aria-keyshortcuts={shortcut ? "Shift+R" : undefined}
        onClick={() => announcer.now(buildRef.current())}
        className="ss-btn ss-btn-outline ss-btn-sm"
      >
        <Volume2 aria-hidden="true" className="h-3.5 w-3.5" />
        Read the room
      </button>
      {/* One text, drawn where there is room for it: not on a phone, and not in a maximized room
          under 1280 px, whose header keeps to two lines. A screen reader has it at every size. */}
      {shortcut && (
        <span className="sr-only text-sm text-ink-subtle sm:not-sr-only max-[1279px]:room-max:!sr-only">or press Shift and R</span>
      )}
    </div>
  );
}
