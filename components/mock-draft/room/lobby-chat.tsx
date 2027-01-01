"use client";

import { useRef, useState } from "react";
import { DEFAULT_ANNOUNCE_SETTINGS, type AnnounceSettings } from "@/lib/mock-draft/announce-settings";
import { AnnounceSettingsDialog } from "../announce-settings-dialog";
import { ChatPanel } from "../chat/chat-panel";
import { LOBBY_CHAT_ID } from "../lobby/lobby";
import { useFocusRescue } from "./use-focus-rescue";
import type { RoomChat } from "./use-room-chat";

/**
 * The chat section of the lobby, and the reader's own settings, which hold how much
 * of the chat is read aloud. It is always on the page, like the side column of the
 * draft, so it never counts as the open Chat view.
 */
export function LobbyChat({
  chat,
  settings,
  onChangeSettings,
}: {
  chat: RoomChat;
  /** Null until the reader's own view is read. */
  settings: AnnounceSettings | null;
  onChangeSettings: (next: AnnounceSettings) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // A message someone else removed may have had focus.
  const rescueFocus = useFocusRescue(
    () => headingRef.current?.focus(),
    () => false,
  );
  return (
    <section aria-labelledby={LOBBY_CHAT_ID} className="max-w-reading space-y-3" onFocusCapture={rescueFocus}>
      <div className="flex flex-wrap items-end gap-3 border-b border-line pb-2">
        <h2
          id={LOBBY_CHAT_ID}
          ref={headingRef}
          tabIndex={-1}
          className="ss-display mr-auto text-[32px] text-ink sm:text-[40px]"
        >
          Chat
        </h2>
        <button
          type="button"
          className="ss-btn ss-btn-outline ss-btn-sm"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          Your room settings
        </button>
      </div>
      <ChatPanel {...chat.panel} />
      <AnnounceSettingsDialog
        open={open}
        onClose={() => setOpen(false)}
        settings={settings ?? DEFAULT_ANNOUNCE_SETTINGS}
        onChange={onChangeSettings}
      />
    </section>
  );
}
