"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RoomApi } from "@/lib/mock-draft/room-api";
import type { RoomSession } from "@/lib/mock-draft/room-session";
import type { HeldChatLine, RoomState } from "@/lib/mock-draft/room-store";
import { chatTime } from "../chat/chat-line";
import {
  CHAT_CLOSED_ID,
  CHAT_REFUSALS,
  EMPTY_COMPOSE,
  NOT_SENT,
  type ChatActionResult,
  type ChatPanelProps,
  type ChatRefusal,
  type ChatView,
} from "../chat/chat-panel";
import { useRoomAnnouncer } from "../room-announcer";
import { useChatWindow } from "./use-chat-window";

/**
 * What the chat panel needs. The message being written and the reading place are
 * held here, so moving between the side column and the Chat view keeps them.
 */

const CHAT_DOWN = "Chat is not working right now. Your message was not sent.";
export const CHAT_CLOSED = "Chat is closed.";
const NOT_IN_DRAFT = "Only people who were in this draft can write here.";
const TEAMS_ONLY = "Only people with a team can write in this room.";
const START: ChatView = { scrollTop: null, seenId: null, seenAt: null };
const NO_KEYS: ReadonlySet<string> = new Set();

/** The panel's word for a refused send. */
function sendRefusal(code: string, message: string): ChatRefusal | { problem: string } {
  switch (code) {
    case "rate_limited":
    case "muted":
    case "filtered":
      return code;
    case "room_closed":
      return "closed";
    case "no_answer":
      return "failed";
    case "failed":
      return message === CHAT_DOWN ? { problem: message } : "failed";
    default:
      return { problem: message };
  }
}

export function useRoomChat({
  api,
  session,
  state,
  myKey,
  serverOffsetMs,
}: {
  api: RoomApi;
  session: RoomSession;
  state: RoomState | null;
  myKey: string | null;
  serverOffsetMs: number;
}) {
  const announcer = useRoomAnnouncer();
  const [compose, setCompose] = useState(EMPTY_COMPOSE);
  const [view, setView] = useState<ChatView>(START);
  const [list, setList] = useState<HTMLElement | null>(null);
  const [reportedIds, setReportedIds] = useState<ReadonlySet<string>>(NO_KEYS);

  const me = state?.me;
  const keys = me?.mutedKeys;
  const mutedKeys = useMemo(() => new Set(keys ?? []), [keys]);
  const { closesAt, locked, lock } = useChatWindow(state, serverOffsetMs);
  const isLocked = useRef(locked);
  isLocked.current = locked;
  const canDraft = me?.seat != null && state?.room.status !== "complete";

  // Being muted or not, said once per change. The panel says a refused send itself.
  const muted = me?.muted ?? null;
  const told = useRef<boolean | null>(null);
  useEffect(() => {
    const before = told.current;
    told.current = muted;
    // Once chat is closed nobody can write, so neither line would mean anything.
    if (before === null || muted === null || before === muted || isLocked.current) return;
    announcer.polite(
      muted
        ? `${CHAT_REFUSALS.muted}${canDraft ? " You can still draft." : ""}`
        : "You can send messages in this room again.",
    );
  }, [muted, canDraft, announcer]);

  // Words still in the box go with the form, so the reader is told. A message on its
  // way may still be saved, so it is not called unsent.
  const unsent = compose.problem === NOT_SENT || (!compose.sending && compose.text.trim() !== "");
  const lockedWords = unsent ? `${CHAT_CLOSED} ${NOT_SENT}` : CHAT_CLOSED;
  // Said once, when it closes while the reader is here. Focus that was in the form is
  // on this line by now, which reads it.
  const chatOn = state?.room.settings.chat ?? false;
  const wasLocked = useRef<boolean | null>(null);
  const known = state !== null;
  useEffect(() => {
    if (!known) return;
    const before = wasLocked.current;
    wasLocked.current = locked;
    if (before !== false || !locked || !chatOn) return;
    if (document.activeElement?.id !== CHAT_CLOSED_ID) announcer.polite(lockedWords);
  }, [known, locked, chatOn, lockedWords, announcer]);

  const send = useCallback(
    async (text: string, messageId: string): Promise<true | ChatRefusal | "chat_closed" | { problem: string }> => {
      // First, so the line is not read back when its event beats this answer.
      session.ownMessageIds.add(messageId);
      const answer = await api.post<HeldChatLine>("/chat", { messageId, text });
      if (answer.ok) {
        session.addSentLine(answer.data);
        return true;
      }
      if (answer.code === "muted") {
        told.current = true;
        session.editMe({ muted: true });
      }
      session.noteRefusal(answer);
      if (answer.code === "chat_closed") {
        // The clock here may have closed it while the message was on its way.
        if (isLocked.current) announcer.now(NOT_SENT);
        setCompose((now) => ({ ...now, sending: false, attempt: null, problem: NOT_SENT }));
        lock();
        return "chat_closed";
      }
      return sendRefusal(answer.code, answer.message);
    },
    [api, session, lock, announcer],
  );

  const act = useCallback(
    async (path: string, body: object): Promise<ChatActionResult> => {
      const answer = await api.post(path, body);
      if (answer.ok) return true;
      session.noteRefusal(answer);
      return answer.code === "no_answer" ? false : { problem: answer.message };
    },
    [api, session],
  );

  const report = useCallback(
    async (messageId: string): Promise<ChatActionResult> => {
      const done = await act("/chat/report", { messageId });
      if (done === true) setReportedIds((now) => new Set(now).add(messageId));
      return done;
    },
    [act],
  );

  const remove = useCallback(
    async (messageId: string): Promise<ChatActionResult> => {
      const answer = await api.post<{ version: number }>("/chat/remove", { messageId });
      // Someone else removed it first, which is what was asked for.
      if (answer.ok || answer.code === "message_not_found") {
        announcer.dropChat((item) => item.messageId === messageId);
        if (answer.ok) await session.caughtUp(answer.data);
        else await session.readNow();
        return true;
      }
      session.noteRefusal(answer);
      return answer.code === "no_answer" ? false : { problem: answer.message };
    },
    [api, session, announcer],
  );

  /** Mutes or unmutes by member key, or by a message when that is all there is. */
  const mute = useCallback(
    async (on: boolean, who: { messageId: string } | { memberKey: string }): Promise<ChatActionResult> => {
      const done = await act(on ? "/chat/mute" : "/chat/unmute", who);
      if (done !== true) return done;
      const now = session.getView().state;
      const key =
        "memberKey" in who
          ? who.memberKey
          : (now?.chat.find((line) => line.messageId === who.messageId)?.senderKey ?? null);
      if (key === null || !now) return true;
      const others = (now.me.mutedKeys ?? []).filter((k) => k !== key);
      session.editMe({ mutedKeys: on ? [...others, key] : others });
      if (on) announcer.dropChat((item) => item.senderKey === key);
      return true;
    },
    [act, session, announcer],
  );

  const closed = (() => {
    if (!state) return null;
    const { status, settings } = state.room;
    if (locked) return lockedWords;
    if (status === "complete" && myKey === null) return NOT_IN_DRAFT;
    return settings.watch === "seated" && state.me.seat === null && !state.me.isOwner ? TEAMS_ONLY : null;
  })();

  const panel: Omit<ChatPanelProps, "compact" | "systemPlayer"> = {
    messages: state?.chat ?? null,
    compose,
    onComposeChange: setCompose,
    view,
    onViewChange: setView,
    myKey,
    blocked: muted ? "muted" : null,
    closed,
    openUntil: closesAt === null ? null : `Chat is open until ${chatTime(new Date(closesAt).toISOString())}.`,
    canDraft,
    canModerate: me?.canModerate ?? false,
    mutedKeys,
    reportedIds,
    onSend: send,
    onReport: report,
    ...(me?.canModerate
      ? {
          onRemove: remove,
          onMute: (messageId: string) => mute(true, { messageId }),
          onUnmute: (messageId: string) => mute(false, { messageId }),
        }
      : {}),
    onListChange: setList,
  };

  return { panel, list, mutedKeys, mute };
}

export type RoomChat = ReturnType<typeof useRoomChat>;
