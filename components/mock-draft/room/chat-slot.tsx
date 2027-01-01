"use client";

import { createContext, useContext } from "react";
import { ChatPanel } from "../chat/chat-panel";
import type { RoomChat } from "./use-room-chat";

/**
 * The chat beside the player list. It reads the messages from here and not from its props,
 * so the element the Draft view holds never changes and a chat line draws the chat alone.
 */

export const ChatSlot = createContext<RoomChat["panel"] | null>(null);

export function CompactChat() {
  const panel = useContext(ChatSlot);
  return panel && <ChatPanel {...panel} compact />;
}
