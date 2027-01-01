"use client";

/**
 * Chat toasts and the unread count (design spec 11.5).
 *
 * A chat line from someone else that arrives while the chat list is not on
 * screen is shown as a toast and counted as unread. Speech is separate: the room
 * announcer reads chat lines whether or not a toast shows.
 */

import { createElement, useEffect, useRef, useState, type ReactNode } from "react";
import { useToast } from "@/components/toast";
import type { RoomEventPayloads } from "@/lib/mock-draft/types";

/**
 * A chat line as the live event carries it, without the room version. senderKey
 * is the sender's per room key, never the account id and never a seat: null for
 * a system line.
 */
export type ChatMessage = Omit<RoomEventPayloads["chat"], "v">;

export function useChatToasts({
  messages,
  list,
  renderTitle,
  isOwn,
  ready = true,
}: {
  /** Oldest first. */
  messages: readonly ChatMessage[];
  /**
   * The chat list element, null when it is not drawn. Keep it in state with a
   * callback ref (`const [list, setList] = useState(null)`, `ref={setList}`), so
   * a tab change or a late first draw is seen.
   */
  list: HTMLElement | null;
  renderTitle: (message: ChatMessage) => ReactNode;
  isOwn: (message: ChatMessage) => boolean;
  /** False until the history is loaded, so old lines never show as new. */
  ready?: boolean;
}): number {
  const toast = useToast();
  const [unread, setUnread] = useState(0);
  const onScreen = useRef(false);
  const seen = useRef<Set<string> | null>(null);
  const renderRef = useRef(renderTitle);
  renderRef.current = renderTitle;
  const isOwnRef = useRef(isOwn);
  isOwnRef.current = isOwn;

  useEffect(() => {
    onScreen.current = false;
    if (!list || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      onScreen.current = entries[entries.length - 1]?.isIntersecting ?? false;
      if (onScreen.current) setUnread(0);
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, [list]);

  useEffect(() => {
    // What is here when it turns true again is history, not news.
    if (!ready) {
      seen.current = null;
      return;
    }
    if (seen.current === null) {
      seen.current = new Set(messages.map((m) => m.messageId));
      return;
    }
    let added = 0;
    for (const message of messages) {
      if (seen.current.has(message.messageId)) continue;
      seen.current.add(message.messageId);
      // A system line has no name and is not someone's message.
      if (message.name === null || isOwnRef.current(message) || onScreen.current) continue;
      added += 1;
      toast.show({
        id: message.messageId,
        from: message.name,
        title: renderRef.current(message),
        body: message.text,
        media: createElement(
          "span",
          // Violet is the reader's own tile, and these are always someone else's.
          { className: "flex h-8 w-8 items-center justify-center border border-line-strong font-bold text-ink" },
          Array.from(message.name)[0]?.toUpperCase() ?? "",
        ),
      });
    }
    if (added > 0) setUnread((count) => count + added);
  }, [messages, ready, toast]);

  return unread;
}
