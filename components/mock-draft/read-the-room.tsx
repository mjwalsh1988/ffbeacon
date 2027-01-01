"use client";

import { useEffect, useRef } from "react";
import { Volume2 } from "lucide-react";
import { useRoomAnnouncer } from "./room-announcer";

/** Inputs that take no typing, so the shortcut still works from them. */
const NO_TYPING = new Set(["checkbox", "radio", "button", "submit", "reset", "range", "color", "file", "image"]);

function takesTyping(target: HTMLElement | null): boolean {
  const tag = target?.tagName?.toLowerCase();
  if (tag === "input") return !NO_TYPING.has((target as HTMLInputElement).type);
  return tag === "textarea" || tag === "select" || Boolean(target?.isContentEditable);
}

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
      if (e.repeat || takesTyping(e.target as HTMLElement | null)) return;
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
        onClick={() => announcer.now(buildRef.current())}
        className="ss-btn ss-btn-outline ss-btn-sm"
      >
        <Volume2 aria-hidden="true" className="h-3.5 w-3.5" />
        Read the room
      </button>
      {/* A phone has no keyboard, and the shortcut is in Settings too. */}
      {shortcut && <span className="hidden text-sm text-ink-subtle sm:inline">or press Shift and R</span>}
    </div>
  );
}
