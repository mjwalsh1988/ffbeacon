"use client";

import { useCallback, useEffect, useState } from "react";
import { chatClosesAt } from "@/lib/mock-draft/chat-window";
import type { RoomState } from "@/lib/mock-draft/room-store";

/** The longest wait one timer may have. */
const MAX_TIMEOUT_MS = 2_147_000_000;

/**
 * Whether the chat of a finished draft has closed, for the screen only. The server
 * decides each message, and lock() takes its word when it says so first.
 */
export function useChatWindow(state: RoomState | null, serverOffsetMs: number) {
  const room = state?.room;
  const closesAt =
    room?.status === "complete" ? chatClosesAt(room.completedAt, room.chatAfterFinishMinutes) : null;
  /** The closing time the server or this clock called over, so a later one opens it again. */
  const [over, setOver] = useState<number | null>(null);
  const past = closesAt !== null && Date.now() + serverOffsetMs >= closesAt;
  const locked = closesAt !== null && (past || over === closesAt);

  useEffect(() => {
    if (closesAt === null || locked) return;
    const left = closesAt - Date.now() - serverOffsetMs;
    const timer = setTimeout(() => setOver(closesAt), Math.min(MAX_TIMEOUT_MS, Math.max(0, left)));
    return () => clearTimeout(timer);
  }, [closesAt, locked, serverOffsetMs]);

  const lock = useCallback(() => setOver(closesAt), [closesAt]);
  return { closesAt, locked, lock };
}
