"use client";

import { useMemo } from "react";
import { MemberName } from "@/components/member-name";
import { canReadChat, type RoomState } from "@/lib/mock-draft/room-store";
import { useChatToasts } from "../chat/use-chat-toasts";
import type { RoomChat } from "./use-room-chat";

/** Toasts for messages that arrive off screen, and how many there are. Muted people are left out. */
export function useUnreadChat(state: RoomState, chat: RoomChat): number {
  const chatOn = state.room.settings.chat;
  return useChatToasts({
    ready: canReadChat(state),
    messages: useMemo(
      () =>
        chatOn
          ? state.chat.filter((line) => line.senderKey === null || !chat.mutedKeys.has(line.senderKey))
          : [],
      [chatOn, state.chat, chat.mutedKeys],
    ),
    list: chat.list,
    renderTitle: (line) => (line.name === null ? "Room" : <MemberName name={line.name} badge={line.badge} />),
    isOwn: (line) => (line as { own?: boolean }).own === true,
  });
}
