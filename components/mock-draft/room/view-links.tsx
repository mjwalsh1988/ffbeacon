"use client";

import { useEffect, useRef, type MouseEvent, type ReactNode } from "react";
import { useRoomAnnouncer } from "@/components/mock-draft/room-announcer";
import { MaximizeButton } from "./maximize-button";

export const ROOM_VIEWS = ["draft", "board", "teams", "chat"] as const;
export type RoomView = (typeof ROOM_VIEWS)[number];

/** The view named by `?view=`. Anything else is the Draft view. */
export function parseRoomViewParam(value: string | null): RoomView {
  return ROOM_VIEWS.find((view) => view === value) ?? "draft";
}

export function roomViewLabel(view: RoomView, chatOn: boolean): string {
  if (view === "chat") return chatOn ? "Chat and log" : "Log";
  return { draft: "Draft", board: "Board", teams: "Teams" }[view];
}

/** The same address with `view` set. Other parts of the query are kept. */
export function roomViewHref(pathname: string, search: string, view: RoomView): string {
  const params = new URLSearchParams(search);
  params.set("view", view);
  return `${pathname}?${params.toString()}`;
}

export interface ViewLinksProps {
  view: RoomView;
  pathname: string;
  /** The current query string, with or without "?". */
  search: string;
  chatOn: boolean;
  unreadChat: number;
  /** Told after the address changes. The open view comes from the address. */
  onSelectView?: (view: RoomView) => void;
  /** Drawn under the links and held in place with them. */
  under?: ReactNode;
}

/** Writes the links' height, so a focused control is scrolled clear of them. 0 where a phone has the bar. */
function useLinksHeight() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = document.documentElement;
    const measure = () => root.style.setProperty("--md-links-h", `${ref.current?.offsetHeight ?? 0}px`);
    measure();
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("resize", measure);
      root.style.setProperty("--md-links-h", "0px");
    };
  }, []);
  return ref;
}

export function ViewLinks({ view, pathname, search, chatOn, unreadChat, onSelectView, under }: ViewLinksProps) {
  const announcer = useRoomAnnouncer();
  const ref = useLinksHeight();

  function onClick(event: MouseEvent<HTMLAnchorElement>, next: RoomView) {
    // A modified click opens the link the browser's way (a new tab, say).
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (next === view) return;
    window.history.pushState(null, "", roomViewHref(pathname, search, next));
    announcer.polite(`Showing ${roomViewLabel(next, chatOn)}.`);
    onSelectView?.(next);
  }

  return (
    // Under the clock band as the page scrolls. Below lg the room's bottom bar takes this place.
    <div data-room-bar="" className="z-[15] bg-ground lg:sticky lg:top-[var(--md-band-h,0px)] [@media(max-height:479px)]:!static">
      {/* Maximize is last here in both sizes of the room, so the way back is always in reach. The
          links get no wider than in the normal room. */}
      <div ref={ref} className="flex items-center justify-between gap-4">
        <nav aria-label="Room views" className="hidden min-w-0 flex-1 lg:block room-max:max-w-[1328px]">
          <ul role="list" className="flex">
            {ROOM_VIEWS.map((id, index) => (
              <li key={id} className={`flex flex-1${index > 0 ? " -ml-px" : ""}`}>
                <a
                  href={roomViewHref(pathname, search, id)}
                  aria-current={id === view ? "page" : undefined}
                  onClick={(event) => onClick(event, id)}
                  className="ss-seg min-h-12 flex-1 gap-2"
                >
                  {roomViewLabel(id, chatOn)}
                  {id === "chat" && chatOn && unreadChat > 0 && (
                    <>
                      {" "}
                      <span className="ss-tag ss-tag-violet">{`${unreadChat} new`}</span>
                    </>
                  )}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <MaximizeButton />
      </div>
      {under}
    </div>
  );
}
