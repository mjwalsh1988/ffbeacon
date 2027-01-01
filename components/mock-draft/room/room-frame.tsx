"use client";

import { createContext, useCallback, useMemo, useRef, type ReactNode } from "react";
import { PageBody } from "@/components/app-shell/page-body";
import { useRoomMaximized, type RoomMaximized } from "./use-room-maximized";

/** For the button, which the lobby draws in its header and the draft beside its view links. */
export const RoomMaximizedContext = createContext<(RoomMaximized & { focusTitle: () => void }) | null>(null);

/**
 * The page column of a room that is open, which can take the whole screen (design spec 4,
 * section 11). It stays the same element from the lobby to the finished draft, and its children
 * are not drawn again when it changes.
 */
export function RoomFrame({ children }: { children: ReactNode }) {
  const pageRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLDivElement>(null);
  const { available, maximized, toggle } = useRoomMaximized({ pageRef, sheetRef, lineRef });
  const focusTitle = useCallback(() => {
    const title = pageRef.current?.querySelector<HTMLElement>("h1");
    if (!title) return;
    // Only now, so a press on the title does not move focus the rest of the time.
    if (!title.hasAttribute("tabindex")) {
      title.setAttribute("tabindex", "-1");
      title.addEventListener("blur", () => title.removeAttribute("tabindex"), { once: true });
    }
    title.focus();
  }, []);
  const value = useMemo(
    () => ({ available, maximized, toggle, focusTitle }),
    [available, maximized, toggle, focusTitle],
  );
  return (
    <RoomMaximizedContext.Provider value={value}>
      {/* Both are shown only while the room moves. The sheet is before the room, so it is under it. */}
      <div ref={sheetRef} aria-hidden="true" className="md-undock bg-ground" />
      <PageBody elementRef={pageRef} className="room-max:!pb-6 room-max:!pt-0">
        {children}
      </PageBody>
      <div ref={lineRef} aria-hidden="true" className="md-undock z-[25] bg-accent" />
    </RoomMaximizedContext.Provider>
  );
}
