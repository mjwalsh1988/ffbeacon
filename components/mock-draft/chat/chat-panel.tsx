"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import type { PartEntry } from "../player-parts";
import { useRoomAnnouncer } from "../room-announcer";
import { ChatLine, type ChatLineState } from "./chat-line";
import { groupMessages } from "./group-messages";
import { ModerationConfirm, type ModerationAction } from "./moderation-confirm";
import type { ChatMessage } from "./use-chat-toasts";

/**
 * The chat messages and the message form (design spec 11.2 and 11.3). The
 * unsent text and the state of a send, the scroll place and every list of muted,
 * removed and reported lines come from the caller, so they survive a change of
 * view. Nothing here is a live region: chat lines are spoken from room events by
 * the room announcer, and this panel speaks only the answer to the reader's own
 * actions, ahead of anything waiting.
 *
 * A sender is known by the per room senderKey on each message, never by a seat
 * number. The list is one tab stop: the arrow keys move between lines.
 *
 * Messages are bubbles (design spec 4, section 3). With `fill` the panel takes the
 * height it is given, the list scrolls and the form stays at its foot.
 */

export const CHAT_LIMIT = 280;
/** The line that stands in for the form. One chat panel is drawn at a time. */
export const CHAT_CLOSED_ID = "md-chat-closed";
/** A compact panel shows this many lines. */
const COMPACT_LINES = 20;

export interface ChatView {
  /** Null while the reader is at the newest line. */
  scrollTop: number | null;
  /** The newest message the reader has had on screen. */
  seenId: string | null;
  /** When that message was sent, for when the message itself is gone. */
  seenAt: string | null;
  /** Which panel measured scrollTop. */
  compact?: boolean;
}

/** The message being written and sent. Held by the caller. */
export interface ChatCompose {
  text: string;
  sending: boolean;
  /** The send that is running, or one that may have arrived. */
  attempt: { text: string; messageId: string } | null;
  /** Why the last send was refused. */
  problem: string | null;
}

export const EMPTY_COMPOSE: ChatCompose = { text: "", sending: false, attempt: null, problem: null };

export type ChatRefusal = "rate_limited" | "filtered" | "muted" | "closed" | "failed";
export type ChatBlock = "muted" | "closed";
/** True when done. { problem } carries the server's own words. */
export type ChatActionResult = boolean | { problem: string };

export const CHAT_REFUSALS: Record<ChatRefusal, string> = {
  rate_limited: "You are sending messages quickly. Wait a few seconds.",
  filtered: "That message has a word we do not allow. Change it and send again.",
  muted: "You are muted in this room.",
  closed: "This room is closed. Your message was not sent.",
  failed: "We could not confirm that your message was sent. Try again.",
};

/** The form goes away once this is the answer. */
export const NOT_SENT = "Your message was not sent.";

/** Added to the muted words for a reader who has a team to draft for. */
const STILL_DRAFT = " You can still draft.";
const CLOSED_WORDS = "This room is closed. No new messages can be sent.";
const EMPTY_MESSAGE = "Type a message first.";
const ACTION_FAILED = "That did not work. Nothing changed.";
const ACTION_BUSY = "Still working on the last one. Try again in a moment.";
const KEY_HELP = "Use the up and down arrow keys to move between messages. Enter opens a message's actions.";

export function charactersLeftWords(left: number): string {
  if (left <= 0) return "No characters left";
  return `${left} ${left === 1 ? "character" : "characters"} left`;
}

/** 0 well inside the limit, then one step higher near the end. */
function limitStep(left: number): number {
  if (left <= 0) return 3;
  if (left <= 10) return 2;
  return left < 40 ? 1 : 0;
}

/** The lines after the last one the reader has had on screen. */
function linesAfter(all: readonly ChatMessage[], view: ChatView): readonly ChatMessage[] {
  const at = view.seenId === null ? -1 : all.findIndex((m) => m.messageId === view.seenId);
  if (at >= 0) return all.slice(at + 1);
  const since = view.seenAt;
  return since === null ? [] : all.filter((m) => m.sentAt > since);
}

const atEnd = (list: HTMLElement) => list.scrollHeight - list.scrollTop - list.clientHeight <= 8;

const NONE: ReadonlySet<string> = new Set();

export interface ChatPanelProps {
  /** Oldest first. Null while the history loads. */
  messages: readonly ChatMessage[] | null;
  /** The history could not be read. Said aloud by the caller. */
  problem?: string | null;
  compose: ChatCompose;
  /** Pass the state setter: an answer can arrive after this panel is gone. */
  onComposeChange: (update: (now: ChatCompose) => ChatCompose) => void;
  view: ChatView;
  onViewChange: (view: ChatView) => void;
  /** The side column: a heading of its own, the last 20 lines, a short box. */
  compact?: boolean;
  /** The Chat view: takes the height it is given, with the form at the foot. */
  fill?: boolean;
  /** The reader's own sender key in this room (me.view.memberKey). */
  myKey: string | null;
  /** Set when the reader cannot send. */
  blocked?: ChatBlock | null;
  /** Nobody, or not this reader, can write here now. These words take the place of the form. */
  closed?: string | null;
  /** Until when a finished draft takes messages, in words. */
  openUntil?: string | null;
  /** The reader has a team and the draft is not finished. */
  canDraft?: boolean;
  /** The owner and members with mock_draft.moderate_chat. */
  canModerate?: boolean;
  /** Sender keys. */
  mutedKeys?: ReadonlySet<string>;
  removedIds?: ReadonlySet<string>;
  reportedIds?: ReadonlySet<string>;
  /**
   * messageId is made here. Add it to the announcer's ownMessageIds first. "chat_closed"
   * means the caller has passed `closed`, settled `compose` and seen to what is said.
   */
  onSend: (text: string, messageId: string) => Promise<true | ChatRefusal | "chat_closed" | { problem: string }>;
  onReport: (messageId: string) => Promise<ChatActionResult>;
  onRemove?: (messageId: string) => Promise<ChatActionResult>;
  /** Mutes whoever wrote this message. The server works out who. */
  onMute?: (messageId: string) => Promise<ChatActionResult>;
  onUnmute?: (messageId: string) => Promise<ChatActionResult>;
  /** The player a system line names, so the name can open the player card. */
  systemPlayer?: (message: ChatMessage) => { entry: PartEntry; number?: string } | null;
  /** The message list, for useChatToasts. Null when it goes. */
  onListChange: (node: HTMLElement | null) => void;
  /** True while the list is drawn and at the newest line. */
  onAtEndChange?: (atEnd: boolean) => void;
}

export function ChatPanel(props: ChatPanelProps) {
  const {
    messages,
    problem,
    compose,
    onComposeChange,
    view,
    onViewChange,
    compact = false,
    fill = false,
    myKey,
    blocked = null,
    closed = null,
    openUntil = null,
    canDraft = false,
    canModerate = false,
    mutedKeys = NONE,
    removedIds = NONE,
    reportedIds = NONE,
  } = props;
  const announcer = useRoomAnnouncer();
  const id = useId();
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const closedRef = useRef<HTMLParagraphElement>(null);
  const isClosed = closed !== null;
  /** Focus was in the form in the last draw that had one. */
  const wasInForm = useRef(false);
  if (formRef.current) wasInForm.current = formRef.current.contains(document.activeElement);
  const newButtonRef = useRef<HTMLButtonElement>(null);
  const lastId = messages?.[messages.length - 1]?.messageId ?? null;
  const lastIdRef = useRef(lastId);
  lastIdRef.current = lastId;
  const sending = useRef(false);
  const acting = useRef(false);
  const mounted = useRef(true);
  const step = useRef(limitStep(CHAT_LIMIT - compose.text.length));
  const listChange = useRef(props.onListChange);
  listChange.current = props.onListChange;
  const atEndChange = useRef(props.onAtEndChange);
  atEndChange.current = props.onAtEndChange;
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ action: ModerationAction; message: ChatMessage } | null>(
    null,
  );
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(NONE);
  /** The line Tab reaches. Null means the newest one. */
  const [activeId, setActiveId] = useState<string | null>(null);
  /** The first line of a compact panel, held while the reader is among the lines. */
  const [held, setHeld] = useState<string | null>(() => {
    // A reader who was up in the other panel finds their first new line drawn.
    if (!compact || view.scrollTop === null || messages === null) return null;
    const first = linesAfter(messages, view)[0];
    if (!first) return null;
    const at = Math.min(messages.indexOf(first), Math.max(0, messages.length - COMPACT_LINES));
    return messages[at]?.messageId ?? null;
  });

  /** The first line the reader had not seen when they opened the chat or moved up. */
  const [newFromId, setNewFromId] = useState<string | null>(() => {
    if (messages === null) return null;
    const first = linesAfter(messages, view).find((m) => m.name !== null && m.senderKey !== myKey);
    return first?.messageId ?? null;
  });

  /** The line the reader removed or muted, which takes focus once it changes. */
  const [focusLine, setFocusLine] = useState<string | null>(null);

  const pinned = view.scrollTop === null;
  const pinnedRef = useRef(pinned);
  pinnedRef.current = pinned;
  /** False while the page is scrolled past the list, where nothing new is seen. */
  const [onScreen, setOnScreen] = useState(true);
  const all = messages ?? [];
  const heldAt = held === null ? -1 : all.findIndex((m) => m.messageId === held);
  const shown = !compact
    ? all
    : all.slice(heldAt >= 0 ? heldAt : Math.max(0, all.length - COMPACT_LINES));
  const tabStopId = shown.some((m) => m.messageId === activeId)
    ? activeId
    : (shown[shown.length - 1]?.messageId ?? null);

  const isOwn = (message: ChatMessage) => message.senderKey != null && message.senderKey === myKey;
  const isMuted = (message: ChatMessage) =>
    message.name !== null && message.senderKey != null && mutedKeys.has(message.senderKey);
  const stateOf = (message: ChatMessage): ChatLineState => {
    if (removedIds.has(message.messageId)) return "removed";
    if (!isMuted(message) || isOwn(message)) return "shown";
    return revealed.has(message.messageId) ? "revealed" : "hidden";
  };

  const unseen = pinned && onScreen
    ? []
    : linesAfter(all, view).filter(
        (m) =>
          m.name !== null && !isOwn(m) && !removedIds.has(m.messageId) && !(isMuted(m) && !isOwn(m)),
      );

  const firstUnseenId = unseen[0]?.messageId ?? null;
  useEffect(() => {
    if (firstUnseenId !== null) setNewFromId(firstUnseenId);
  }, [firstUnseenId]);

  const viewAt = (scrollTop: number | null, seenId: string | null): ChatView => ({
    scrollTop,
    seenId,
    seenAt:
      all.find((m) => m.messageId === seenId)?.sentAt ?? (seenId === view.seenId ? view.seenAt : null),
    compact,
  });

  const lineElement = (messageId: string) =>
    listRef.current?.querySelector<HTMLElement>(`[data-message="${messageId}"]`) ?? null;

  const attachList = useCallback((node: HTMLDivElement | null) => {
    listRef.current = node;
    listChange.current(node);
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      atEndChange.current?.(false);
    };
  }, []);

  useEffect(() => atEndChange.current?.(pinned), [pinned]);

  // The scroll place comes back when the panel is drawn again.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list || view.scrollTop === null) return;
    if ((view.compact ?? false) === compact) list.scrollTop = view.scrollTop;
    // Measured in the other panel, so go to the first line not seen yet.
    else list.scrollTop = unseen[0] ? (lineElement(unseen[0].messageId)?.offsetTop ?? 0) : list.scrollHeight;
    // Only on the first draw. Afterwards the list holds its own place.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The form has just gone, and focus with it.
  useLayoutEffect(() => {
    if (!isClosed || !wasInForm.current) return;
    wasInForm.current = false;
    closedRef.current?.focus();
  }, [isClosed]);

  // A list that changes height with no scroll (a refusal line, the clock band, a
  // phone's address bar) stays at its end. Focus is not moved and nothing is said.
  useEffect(() => {
    const list = listRef.current;
    if (!list || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const at = document.activeElement;
      const onALine = at !== null && at !== list && list.contains(at);
      if (pinnedRef.current && !onALine) list.scrollTop = list.scrollHeight;
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const list = listRef.current;
    if (!list || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) =>
      setOnScreen(entries[entries.length - 1]?.isIntersecting ?? true),
    );
    observer.observe(list);
    return () => observer.disconnect();
  }, []);

  // New lines move the list only for a reader who is at the newest one and is not
  // on a message.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list || !pinned) return;
    const at = document.activeElement;
    const onALine = at !== null && at !== list && list.contains(at);
    if (onALine && view.seenId !== null && view.seenId !== lastId) {
      onViewChange(viewAt(list.scrollTop, view.seenId));
      return;
    }
    list.scrollTop = list.scrollHeight;
    if (onScreen && view.seenId !== lastId) onViewChange(viewAt(null, lastId));
    // viewAt is made on each draw; these are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastId, pinned, onScreen, view.seenId, onViewChange]);

  // A confirm about a message that someone else removed has nothing to act on.
  useEffect(() => {
    if (!confirm) return;
    const { messageId } = confirm.message;
    const gone =
      removedIds.has(messageId) || (messages !== null && !messages.some((m) => m.messageId === messageId));
    if (!gone) return;
    setConfirm(null);
    announcer.now("That message was already removed.");
  }, [confirm, removedIds, messages, announcer]);

  // A send that could not be confirmed did arrive after all.
  useEffect(() => {
    const attempt = compose.attempt;
    if (!attempt || compose.sending || !messages?.some((m) => m.messageId === attempt.messageId)) return;
    onComposeChange((now) =>
      now.attempt?.messageId !== attempt.messageId
        ? now
        : {
            ...now,
            text: now.text.trim() === attempt.text ? "" : now.text,
            attempt: null,
            problem: null,
          },
    );
  }, [messages, compose.attempt, compose.sending, onComposeChange]);

  // Unmuted, so the old refusal no longer holds.
  useEffect(() => {
    if (blocked) return;
    onComposeChange((now) =>
      now.problem?.startsWith(CHAT_REFUSALS.muted) ? { ...now, problem: null } : now,
    );
  }, [blocked, onComposeChange]);

  useEffect(() => {
    if (compose.text === "") step.current = 0;
  }, [compose.text]);

  useEffect(() => {
    const message = messages?.find((m) => m.messageId === focusLine);
    if (!message || stateOf(message) === "shown") return;
    setFocusLine(null);
    const at = document.activeElement;
    if (at === null || at === document.body || !document.contains(at)) {
      lineElement(message.messageId)?.focus();
    }
    // stateOf is made on each draw; these are what it reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusLine, messages, removedIds, mutedKeys]);

  const holdLines = () => setHeld((now) => now ?? shown[0]?.messageId ?? null);

  const onScroll = () => {
    const list = listRef.current;
    if (!list) return;
    if (atEnd(list)) {
      // The jump button is about to go, so focus does not go with it.
      const onButton = newButtonRef.current !== null && document.activeElement === newButtonRef.current;
      if (!list.contains(document.activeElement)) setHeld(null);
      onViewChange(viewAt(null, onScreen ? lastId : view.seenId));
      if (onButton && tabStopId) lineElement(tabStopId)?.focus();
    } else {
      holdLines();
      onViewChange(viewAt(list.scrollTop, pinned ? lastId : view.seenId));
    }
  };

  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    const list = event.currentTarget;
    const to = event.relatedTarget as HTMLElement | null;
    if (to && list.contains(to)) return;
    if (pinned) setActiveId(null);
    // A confirm or a card gives focus back to the line, so the line stays drawn.
    for (let node = to; node?.getAttribute; node = node.parentNode as HTMLElement | null) {
      if (/dialog$/.test(node.getAttribute("role") ?? "")) return;
    }
    if (confirm || to === newButtonRef.current) return;
    if (pinned) setHeld(null);
    else if (atEnd(list)) {
      setHeld(null);
      onViewChange(viewAt(null, lastId));
    }
  };

  const onListKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key) || shown.length === 0) return;
    let line = event.target as HTMLElement | null;
    while (line && line !== event.currentTarget && !line.getAttribute("data-message")) {
      line = line.parentNode as HTMLElement | null;
    }
    const onList = !line || line === event.currentTarget;
    const from = onList ? tabStopId : line!.getAttribute("data-message");
    const at = shown.findIndex((m) => m.messageId === from);
    const last = shown.length - 1;
    const to =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? last
          : onList
            ? at
            : Math.min(last, Math.max(0, at + (event.key === "ArrowDown" ? 1 : -1)));
    event.preventDefault();
    const next = shown[to]?.messageId;
    if (next) lineElement(next)?.focus();
  };

  const showNew = () => {
    const list = listRef.current;
    if (!list) return;
    if (unseen.length === 0) {
      const newest = shown[shown.length - 1];
      if (!newest) return;
      lineElement(newest.messageId)?.focus();
      list.scrollTop = list.scrollHeight;
      onViewChange(viewAt(null, lastId));
      return;
    }
    const ids = new Set(unseen.map((m) => m.messageId));
    const first = shown.find((m) => ids.has(m.messageId));
    const line = first ? lineElement(first.messageId) : null;
    (line ?? list).focus();
    if (line) onViewChange(viewAt(list.scrollTop, lastId));
  };

  const mutedWords = CHAT_REFUSALS.muted + (canDraft ? STILL_DRAFT : "");
  const why = blocked === "muted" ? mutedWords : blocked === "closed" ? CLOSED_WORDS : null;

  const change = (text: string) => {
    onComposeChange((now) => ({ ...now, text, problem: null }));
    const left = CHAT_LIMIT - text.length;
    const next = limitStep(left);
    if (next > step.current) announcer.now(charactersLeftWords(left));
    step.current = next;
  };

  const refuse = (words: string) => {
    onComposeChange((now) => ({ ...now, problem: words }));
    announcer.now(words);
  };

  const send = async (event: FormEvent) => {
    event.preventDefault();
    inputRef.current?.focus();
    if (compose.sending || sending.current) return;
    if (why) return refuse(why);
    const typed = compose.text;
    const text = typed.trim();
    if (!text) return refuse(EMPTY_MESSAGE);
    // A send that may have arrived is tried again under the same id.
    const messageId =
      compose.attempt?.text === text ? compose.attempt.messageId : crypto.randomUUID();
    sending.current = true;
    onComposeChange((now) => ({
      ...now,
      sending: true,
      problem: null,
      attempt: { text, messageId },
    }));
    let result: Awaited<ReturnType<ChatPanelProps["onSend"]>> = "failed";
    try {
      result = await props.onSend(text, messageId);
    } catch {
      // Said below as a failed send.
    }
    sending.current = false;
    if (result === "chat_closed") return;
    if (result !== true) {
      const words =
        typeof result !== "string"
          ? result.problem
          : result === "muted"
            ? mutedWords
            : CHAT_REFUSALS[result];
      const unsure = result === "failed";
      onComposeChange((now) => ({
        ...now,
        sending: false,
        problem: words,
        attempt: unsure ? now.attempt : null,
      }));
      return announcer.now(words);
    }
    // Anything typed while it was sending stays.
    onComposeChange((now) => ({
      text: now.text === typed ? "" : now.text,
      sending: false,
      attempt: null,
      problem: null,
    }));
    if (mounted.current) {
      setHeld(null);
      setNewFromId(null);
      onViewChange(viewAt(null, lastIdRef.current));
    }
    announcer.now("Sent.");
  };

  const run = async (action: ModerationAction | "unmute", message: ChatMessage) => {
    if (acting.current) return announcer.now(ACTION_BUSY);
    acting.current = true;
    setActionError(null);
    const call = {
      report: props.onReport,
      remove: props.onRemove,
      mute: props.onMute,
      unmute: props.onUnmute,
    }[action];
    let result: ChatActionResult = false;
    try {
      result = (await call?.(message.messageId)) ?? false;
    } catch {
      // Said below as a failure.
    }
    acting.current = false;
    if (result !== true) {
      const words = result === false ? ACTION_FAILED : result.problem;
      setActionError(words);
      announcer.now(words);
      return;
    }
    if (action === "remove" || action === "mute") setFocusLine(message.messageId);
    if (action === "unmute") {
      // A later mute hides the lines again.
      setRevealed(NONE);
    }
    announcer.now(
      {
        report: "Reported. Thank you.",
        remove: "Message removed.",
        mute: `${message.name} is muted in this room.`,
        unmute: `${message.name} can send messages again.`,
      }[action],
    );
  };

  const act = () => {
    if (!confirm) return;
    const { action, message } = confirm;
    // Always first: the dialog has already faded out.
    setConfirm(null);
    void run(action, message);
  };

  const text = compose.text;
  const left = CHAT_LIMIT - text.length;
  const limitId = `${id}-limit`;
  const errorId = `${id}-error`;
  const keysId = `${id}-keys`;
  const words = compose.problem ?? why;
  const invalid =
    compose.problem === EMPTY_MESSAGE || compose.problem === CHAT_REFUSALS.filtered;

  const rows = groupMessages(shown, {
    isShown: (message) => stateOf(message) === "shown",
    newFromId,
  });
  const emptyWords = "m-auto py-6 text-center text-[15px] text-ink-muted";

  return (
    <div className={fill ? "flex min-h-0 flex-1 flex-col gap-2" : "space-y-2"}>
      {compact && (
        <h3 className="ss-display border-b border-line pb-2 text-2xl text-ink">Chat</h3>
      )}
      {problem && <p className="text-sm text-ink">{problem}</p>}
      {/* Holds the jump button, which lies over the list and never changes its height. */}
      <div className={`relative flex flex-col ${fill ? "min-h-0 flex-1" : ""}`}>
        <div
          ref={attachList}
          role="log"
          aria-live="off"
          aria-label="Chat messages"
          aria-describedby={shown.length > 0 ? keysId : undefined}
          // With lines, the newest or last used line is the tab stop.
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
          tabIndex={shown.length > 0 ? -1 : 0}
          onScroll={onScroll}
          onFocus={holdLines}
          onBlur={onBlur}
          onKeyDown={onListKeyDown}
          className={`ss-scroll relative flex scroll-pb-16 flex-col overflow-y-auto pb-2 focus-visible:outline focus-visible:outline-3 focus-visible:outline-focus ${
            fill ? "min-h-0 flex-1" : `border-y border-line ${compact ? "max-h-72" : "max-h-[60vh] min-h-48"}`
          }`}
        >
          {messages === null ? (
            !problem && <p className={emptyWords}>Loading messages.</p>
          ) : messages.length === 0 ? (
            <p className={emptyWords}>
              {isClosed ? "No messages to show." : "No messages yet. Say hello."}
            </p>
          ) : (
            <ol role="list">
              {rows.map(({ message, grouped, newAbove }) => {
                const own = isOwn(message);
                const other = canModerate && !own && message.senderKey != null;
                return (
                  <Fragment key={message.messageId}>
                    {newAbove && (
                      <li className="mt-4 flex items-center gap-3">
                        {/* Borders, not backgrounds, so forced colors keeps the rules. */}
                        <span aria-hidden="true" className="h-0 flex-1 border-t border-accent" />
                        <span className="ss-label text-accent">New messages</span>
                        <span aria-hidden="true" className="h-0 flex-1 border-t border-accent" />
                      </li>
                    )}
                    <ChatLine
                      message={message}
                      state={stateOf(message)}
                      own={own}
                      grouped={grouped}
                      compact={compact}
                      tabStop={message.messageId === tabStopId}
                      canRemove={canModerate && props.onRemove !== undefined}
                      canMute={other && !isMuted(message) && props.onMute !== undefined}
                      canUnmute={other && isMuted(message) && props.onUnmute !== undefined}
                      reported={reportedIds.has(message.messageId)}
                      player={message.name === null ? (props.systemPlayer?.(message) ?? null) : null}
                      onChoose={(action) => setConfirm({ action, message })}
                      onUnmute={() => void run("unmute", message)}
                      onRepeatReport={() => announcer.now("You already reported this message.")}
                      onActive={() => setActiveId(message.messageId)}
                      onToggle={() =>
                        setRevealed((now) => {
                          const next = new Set(now);
                          if (!next.delete(message.messageId)) next.add(message.messageId);
                          return next;
                        })
                      }
                    />
                  </Fragment>
                );
              })}
            </ol>
          )}
        </div>
        {!pinned && shown.length > 0 && (
          <button
            ref={newButtonRef}
            type="button"
            className="ss-btn ss-btn-sm absolute bottom-3 right-3"
            onClick={showNew}
          >
            {unseen.length > 0
              ? `${unseen.length} new ${unseen.length === 1 ? "message" : "messages"}`
              : "Jump to latest"}
          </button>
        )}
      </div>
      {shown.length > 0 && (
        <p id={keysId} className="hidden text-xs text-ink-muted [@media(any-pointer:fine)]:block">
          {KEY_HELP}
        </p>
      )}
      {actionError && (
        <p className="border-l-4 border-flare-ink pl-3 text-sm text-ink">{actionError}</p>
      )}
      {isClosed ? (
        <p
          ref={closedRef}
          id={CHAT_CLOSED_ID}
          tabIndex={-1}
          className="border-l-4 border-line-strong pl-3 text-sm text-ink"
        >
          {closed}
        </p>
      ) : (
        <form
          ref={formRef}
          onSubmit={(event) => void send(event)}
          className={`space-y-1 ${fill ? "shrink-0 border-t border-line py-3" : ""}`}
        >
          {openUntil && (
            <p id={`${id}-until`} className="text-sm text-ink">
              {openUntil}
            </p>
          )}
          <label className="ss-field-label" htmlFor={`${id}-message`}>
            Message
          </label>
          <div className="flex gap-2">
            <input
              ref={inputRef}
              id={`${id}-message`}
              className="ss-field min-w-0 flex-1"
              maxLength={CHAT_LIMIT}
              autoComplete="off"
              enterKeyHint="send"
              value={text}
              onChange={(event) => change(event.target.value)}
              aria-invalid={invalid || undefined}
              aria-describedby={[openUntil && `${id}-until`, limitId, words && errorId].filter(Boolean).join(" ")}
            />
            <button
              type="submit"
              className="ss-btn ss-btn-violet"
              aria-disabled={compose.sending || blocked !== null || undefined}
            >
              {compose.sending ? "Sending" : "Send"}
            </button>
          </div>
          <p id={limitId} className="text-xs text-ink-muted">
            {left < 40
              ? charactersLeftWords(left)
              : `Press Enter to send. Up to ${CHAT_LIMIT} characters. One line only.`}
          </p>
          {words && (
            <p id={errorId} className="border-l-4 border-flare-ink pl-3 text-sm text-ink">
              {words}
            </p>
          )}
        </form>
      )}
      {confirm && (
        <ModerationConfirm
          action={confirm.action}
          name={confirm.message.name ?? ""}
          own={isOwn(confirm.message)}
          onConfirm={act}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
