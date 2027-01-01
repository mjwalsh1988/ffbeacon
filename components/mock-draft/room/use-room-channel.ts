"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { roomApi, type RoomApi } from "@/lib/mock-draft/room-api";
import {
  createRoomSession,
  type RoomSession,
  type SessionHandlers,
  type SessionView,
} from "@/lib/mock-draft/room-session";

/**
 * One room for as long as the page is open: its session, its routes and what the
 * session holds now. The rules are in lib/mock-draft/room-session.ts. Give the
 * component a key of the room code, because a session belongs to one room.
 */
export function useRoomChannel(
  code: string,
  handlers: SessionHandlers,
): { api: RoomApi; session: RoomSession; view: SessionView } {
  // Read when an event arrives, so the newest render's handlers are used.
  const latest = useRef(handlers);
  latest.current = handlers;
  const [{ api, session }] = useState(() => {
    const made = roomApi(code);
    return {
      api: made,
      session: createRoomSession(made, {
        onEvent: (...args) => latest.current.onEvent(...args),
        onRead: (...args) => latest.current.onRead(...args),
      }),
    };
  });

  useEffect(() => {
    session.start();
    return () => session.stop();
  }, [session]);

  const view = useSyncExternalStore(session.subscribe, session.getView, session.getView);
  return { api, session, view };
}
