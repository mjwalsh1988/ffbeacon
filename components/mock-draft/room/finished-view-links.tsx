"use client";

import type { MouseEvent } from "react";
import { useRoomAnnouncer } from "../room-announcer";
import { ROOM_VIEWS, roomViewHref, roomViewLabel, type RoomView } from "./view-links";

/**
 * The room views below lg once the draft is finished. The site's own tab bar is
 * back at the foot of the screen then, so the room's bar cannot hold them.
 */
export function FinishedViewLinks({
  view,
  pathname,
  search,
  chatOn,
  unreadChat,
}: {
  view: RoomView;
  pathname: string;
  search: string;
  chatOn: boolean;
  unreadChat: number;
}) {
  const announcer = useRoomAnnouncer();
  const open = (event: MouseEvent<HTMLAnchorElement>, next: RoomView) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (next === view) return;
    window.history.pushState(null, "", roomViewHref(pathname, search, next));
    announcer.polite(`Showing ${roomViewLabel(next, chatOn)}.`);
  };
  return (
    <nav aria-label="Room views" className="lg:hidden">
      <ul role="list" className="grid grid-cols-2 gap-2">
        {ROOM_VIEWS.map((id) => (
          <li key={id} className="flex">
            <a
              href={roomViewHref(pathname, search, id)}
              aria-current={id === view ? "page" : undefined}
              onClick={(event) => open(event, id)}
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
  );
}
