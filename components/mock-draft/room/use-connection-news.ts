"use client";

import { useEffect, useRef, useState } from "react";
import type { RoomConnection } from "@/lib/mock-draft/room-session";
import { useRoomAnnouncer } from "../room-announcer";
import { connectionWords, isDown } from "./connection-line";

/** A dropout shorter than this is neither shown nor said. */
export const DOWN_AFTER_MS = 3000;

/**
 * Says once that live updates are down, and once that they are back. Answers what
 * ConnectionLine should show: null while a dropout is still too new to tell. Held
 * above the lobby and the draft, so moving between them says nothing again.
 */
export function useConnectionNews(
  connection: RoomConnection,
  active: boolean,
  finished = false,
): RoomConnection | null {
  const announcer = useRoomAnnouncer();
  /** The trouble the reader has been told about. */
  const [told, setTold] = useState<RoomConnection | null>(null);
  const downSince = useRef<number | null>(null);

  useEffect(() => {
    if (!active) return;
    if (!isDown(connection)) {
      downSince.current = null;
      if (told === null || connection === "joining") return;
      setTold(null);
      announcer.polite(connection === "live" ? "Live updates are back." : "The room is up to date again.");
      return;
    }
    if (told === connection) return;
    downSince.current ??= Date.now();
    const tell = () => {
      setTold(connection);
      announcer.polite(connectionWords(connection, finished)!);
    };
    const wait = told === null ? downSince.current + DOWN_AFTER_MS - Date.now() : 0;
    if (wait <= 0) return tell();
    const timer = setTimeout(tell, wait);
    return () => clearTimeout(timer);
  }, [connection, active, finished, told, announcer]);

  return isDown(connection) ? told : connection;
}
