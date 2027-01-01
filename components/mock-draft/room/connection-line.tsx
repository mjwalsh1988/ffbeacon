"use client";

import { WifiOff } from "lucide-react";
import type { RoomConnection } from "@/lib/mock-draft/room-session";

/**
 * How the room is kept up to date, when it is not by live updates (design spec
 * 5.4). use-connection-news.ts says a change. A visitor who may not listen live
 * sees how the room works for them, and hears nothing, because nothing is wrong.
 */

export const CONNECTION_WORDS: Partial<Record<RoomConnection, string>> = {
  reconnecting: "Live updates are down. The room checks for new picks every few seconds.",
  offline: "The room is not answering. What you see may be out of date.",
  polling: "The room checks for new picks every few seconds.",
};

/** Once the draft is over only the chat can change, so the words are about it. */
const FINISHED_WORDS: Partial<Record<RoomConnection, string>> = {
  ...CONNECTION_WORDS,
  reconnecting: "Live updates are down. Chat may be up to a minute late.",
  polling: "Chat may be up to a minute late.",
};

export const connectionWords = (connection: RoomConnection, finished: boolean) =>
  (finished ? FINISHED_WORDS : CONNECTION_WORDS)[connection];

export const isDown = (connection: RoomConnection) => connection === "reconnecting" || connection === "offline";

/** Null shows nothing. */
export function ConnectionLine({
  connection,
  finished = false,
}: {
  connection: RoomConnection | null;
  finished?: boolean;
}) {
  const words = connection && connectionWords(connection, finished);
  if (!words) return null;
  return (
    <p className="flex items-center gap-2 text-sm text-ink-muted">
      {isDown(connection) && <WifiOff aria-hidden="true" className="h-4 w-4 shrink-0" />}
      {words}
    </p>
  );
}
