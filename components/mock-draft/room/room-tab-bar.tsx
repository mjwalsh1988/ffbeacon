"use client";

import { useEffect, useState, type MouseEvent, type Ref } from "react";
import { createPortal } from "react-dom";
import { FOCUS_RING } from "../board/board-helpers";
import { useRoomAnnouncer } from "../room-announcer";
import { ROOM_VIEWS, roomViewHref, roomViewLabel, type RoomView } from "./view-links";

/**
 * The room's phone bar (design spec 17): the four views and Menu, fixed to the
 * bottom below lg in place of the site tab bar. It publishes its height as
 * --tab-bar-h, which the scroll padding and the sticky parts read. It draws into
 * the end of the page body, with a spacer, so the footer is never covered. The
 * room shell must hide the site tab bar while this is drawn.
 */

export interface RoomTabBarProps {
  view: RoomView;
  pathname: string;
  /** The current query string, with or without "?". */
  search: string;
  chatOn: boolean;
  unreadChat: number;
  /** Told after the address changes. The open view comes from the address. */
  onSelectView?: (view: RoomView) => void;
  /** Whether the site's menu drawer is open. */
  menuOpen: boolean;
  onOpenMenu: () => void;
  /** The drawer returns focus to this button. */
  menuButtonRef?: Ref<HTMLButtonElement>;
}

const CELL = `flex min-h-[56px] w-full flex-col items-center justify-center border-t-4 text-[13px] font-bold no-underline ${FOCUS_RING}`;
const ON = "border-accent text-accent";
const OFF = "border-transparent text-ink";

export function RoomTabBar({
  view,
  pathname,
  search,
  chatOn,
  unreadChat,
  onSelectView,
  menuOpen,
  onOpenMenu,
  menuButtonRef,
}: RoomTabBarProps) {
  const announcer = useRoomAnnouncer();
  const [ready, setReady] = useState(false);
  const [nav, setNav] = useState<HTMLElement | null>(null);
  const [height, setHeight] = useState(0);

  useEffect(() => setReady(true), []);

  useEffect(() => {
    if (!nav) return;
    const root = document.documentElement;
    const clear = () => root.style.removeProperty?.("--tab-bar-h");
    const measure = () => {
      // Zero from lg up, where the bar is not displayed.
      const next = nav.offsetHeight ?? 0;
      setHeight(next);
      if (next > 0) root.style.setProperty("--tab-bar-h", `${next + 2}px`);
      else clear();
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(nav);
    return () => {
      observer?.disconnect();
      clear();
    };
  }, [nav]);

  function onClick(event: MouseEvent<HTMLAnchorElement>, next: RoomView) {
    // A modified click opens the link the browser's way (a new tab, say).
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (next === view) return;
    window.history.pushState(null, "", roomViewHref(pathname, search, next));
    announcer.polite(`Showing ${roomViewLabel(next, chatOn)}.`);
    onSelectView?.(next);
  }

  if (!ready) return null;

  return createPortal(
    <div className="lg:hidden">
      <div
        aria-hidden="true"
        className="h-[calc(56px+3px+env(safe-area-inset-bottom))]"
        style={height > 0 ? { height: height + 2 } : undefined}
      />
      <nav
        ref={setNav}
        aria-label="Room views"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-ground pb-[env(safe-area-inset-bottom)]"
      >
        <ul role="list" className="flex">
          {ROOM_VIEWS.map((id) => {
            const current = !menuOpen && id === view;
            return (
              <li key={id} className="flex min-w-0 flex-1">
                <a
                  href={roomViewHref(pathname, search, id)}
                  aria-current={current ? "page" : undefined}
                  onClick={(event) => onClick(event, id)}
                  className={`${CELL} ${current ? ON : OFF}`}
                >
                  {id === "chat" && chatOn ? "Chat" : roomViewLabel(id, chatOn)}
                  {id === "chat" && chatOn && unreadChat > 0 && (
                    <>
                      {" "}
                      <span className="ss-fig text-xs">{`${unreadChat} new`}</span>
                    </>
                  )}
                </a>
              </li>
            );
          })}
          <li className="flex min-w-0 flex-1">
            <button
              ref={menuButtonRef}
              type="button"
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              data-settings-opener="drawer"
              onClick={onOpenMenu}
              className={`${CELL} ${menuOpen ? ON : OFF}`}
            >
              Menu
            </button>
          </li>
        </ul>
      </nav>
    </div>,
    document.body,
  );
}
