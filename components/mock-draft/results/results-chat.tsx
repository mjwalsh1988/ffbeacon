"use client";

import { useMemo, useState } from "react";
import { DEFAULT_ANNOUNCE_SETTINGS } from "@/lib/mock-draft/announce-settings";
import type { SessionHandlers } from "@/lib/mock-draft/room-session";
import { AnnounceSettingsDialog } from "../announce-settings-dialog";
import { ChatPanel } from "../chat/chat-panel";
import { RoomAnnouncerProvider } from "../room-announcer";
import { ConnectionLine } from "../room/connection-line";
import { useConnectionNews } from "../room/use-connection-news";
import { useFocusRescue } from "../room/use-focus-rescue";
import { useOwnView } from "../room/use-own-view";
import { useRoomChannel } from "../room/use-room-channel";
import { useRoomChat } from "../room/use-room-chat";
import { useRoomVoice } from "../room/use-room-voice";

/**
 * The room's chat on the results page, so the last words can be said where the grades
 * are. It opens the room the way the room page does, and says nothing until something
 * new is written.
 */

/** The results page, a server page, writes the same id for its link. */
const RESULTS_CHAT_ID = "draft-chat";

const focusHeading = () => document.getElementById(RESULTS_CHAT_ID)?.focus();
const never = () => false;

export function ResultsChat({ code }: { code: string }) {
  // A message someone else removed may have had focus.
  const rescueFocus = useFocusRescue(focusHeading, never);
  return (
    <section
      aria-labelledby={RESULTS_CHAT_ID}
      className="ss-section mt-12 max-w-3xl space-y-3"
      onFocusCapture={rescueFocus}
    >
      <RoomAnnouncerProvider>
        <Chat key={code} code={code} />
      </RoomAnnouncerProvider>
    </section>
  );
}

function Chat({ code }: { code: string }) {
  const voice = useRoomVoice();
  const handlers = useMemo(
    (): SessionHandlers => ({
      // Only the chat is on this page, so no other room news is spoken on it.
      onEvent: (event, before, after) => {
        if (event.event === "chat" || event.event === "chat_removed") voice.onEvent(event, before, after);
      },
      // The first read is the page opening, which the reader knows about.
      onRead: (before, after) => {
        if (before !== null) voice.onRead(before, after);
      },
    }),
    [voice],
  );
  const { api, session, view } = useRoomChannel(code, handlers);
  const { phase, state } = view;
  const own = useOwnView({ api, session, view: view.view, active: false });
  const myKey = view.view?.memberKey ?? null;
  voice.facts.current = {
    settings: own.view?.announce ?? DEFAULT_ANNOUNCE_SETTINGS,
    chatViewOpen: false,
    myKey,
    ownMessageIds: session.ownMessageIds,
    serverOffsetMs: view.serverOffsetMs,
  };
  const chat = useRoomChat({ api, session, state, myKey, serverOffsetMs: view.serverOffsetMs });
  const connection = useConnectionNews(view.connection, phase === "ready", true);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const body = () => {
    if (phase === "failed") {
      return (
        <>
          <p className="text-sm text-ink">The chat did not load. Check your connection and try again.</p>
          <button
            type="button"
            className="ss-btn ss-btn-outline"
            onClick={() => {
              // This button goes away.
              focusHeading();
              session.retry();
            }}
          >
            Try again
          </button>
        </>
      );
    }
    if (phase === "signed_out" || phase === "suspended" || phase === "closed") {
      return <p className="text-sm text-ink">You cannot open this chat right now. Reload the page to check again.</p>;
    }
    if (!state) return <p className="text-sm text-ink-muted">Loading messages.</p>;
    return (
      <>
        <ConnectionLine connection={connection} finished />
        <ChatPanel {...chat.panel} />
      </>
    );
  };

  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <h2 id={RESULTS_CHAT_ID} tabIndex={-1} className="ss-display mr-auto text-[32px] text-ink">
          Chat
        </h2>
        {own.view && (
          <button
            type="button"
            className="ss-btn ss-btn-outline ss-btn-sm"
            aria-haspopup="dialog"
            onClick={() => setSettingsOpen(true)}
          >
            Your room settings
          </button>
        )}
      </div>
      {body()}
      <AnnounceSettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={own.view?.announce ?? DEFAULT_ANNOUNCE_SETTINGS}
        onChange={own.changeSettings}
      />
    </>
  );
}
