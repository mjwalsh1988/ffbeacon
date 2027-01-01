"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { formatEastern, formatEasternDate, formatEasternShortDate } from "@/lib/datetime";
import { FOCUS_RING } from "../board/board-helpers";
import { useCardHost } from "../card-host";
import { MemberNameButton } from "../member-name-button";
import { PlayerNameButton, type PartEntry } from "../player-parts";
import { MessageActions, type MessageAction } from "./message-actions";
import type { ModerationAction } from "./moderation-confirm";
import type { ChatMessage } from "./use-chat-toasts";

/**
 * One line of the chat (design spec 11.2, and 3.2 of design spec 4). Another
 * person's message is a square bubble on the left under their name; the reader's
 * own is a violet bubble on the right under "You". A system line is centered
 * between dashed rules and has no tile. A removed line and a muted member's line
 * keep their place and say so; if focus was inside when they changed, it stays
 * on the line. Who wrote a message is always in its spoken name, never in the
 * side or the color alone.
 *
 * The line itself is the only thing in the tab order (the list moves it with the
 * arrow keys). Every button and name inside is taken out of the tab order, and
 * Enter on the line opens its actions.
 */

export type ChatLineState = "shown" | "removed" | "hidden" | "revealed";

/** "8:42 PM EST", with the date in front for a line that is not from today. */
export function chatTime(iso: string, now: number = Date.now()): string {
  const full = formatEastern(iso);
  const time = full.match(/\d{1,2}:\d{2}.*$/)?.[0] ?? full;
  return formatEasternDate(iso) === formatEasternDate(new Date(now).toISOString())
    ? time
    : `${formatEasternShortDate(iso)}, ${time}`;
}

/** The text of a system line, with the player's name opening the player card. */
function systemText(text: string, player: { entry: PartEntry; number?: string } | null): ReactNode {
  const entry = player?.entry;
  if (!entry || entry.kind !== "player") return text;
  const at = text.indexOf(entry.name);
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <PlayerNameButton entry={entry} number={player.number} />
      {text.slice(at + entry.name.length)}
    </>
  );
}

export function ChatLine({
  message,
  state,
  own,
  tabStop,
  grouped = false,
  compact = false,
  canRemove,
  canMute,
  canUnmute,
  reported,
  player,
  onChoose,
  onUnmute,
  onRepeatReport,
  onToggle,
  onActive,
}: {
  message: ChatMessage;
  state: ChatLineState;
  own: boolean;
  /** The one line of the list that Tab reaches. */
  tabStop: boolean;
  /** Joins the message before it: no tile and no name line in view. */
  grouped?: boolean;
  /** The side column, where a bubble may be wider. */
  compact?: boolean;
  canRemove: boolean;
  /** A moderator, another person who is not muted yet. */
  canMute: boolean;
  /** A moderator, a muted member. */
  canUnmute: boolean;
  reported: boolean;
  /** The player a system line names. */
  player: { entry: PartEntry; number?: string } | null;
  onChoose: (action: ModerationAction) => void;
  onUnmute: () => void;
  onRepeatReport: () => void;
  /** Shows or hides a muted member's line. */
  onToggle: () => void;
  /** Focus or a press inside this line. */
  onActive: () => void;
}) {
  const textId = useId();
  const headerId = useId();
  const timeId = useId();
  const ref = useRef<HTMLLIElement>(null);
  const hadFocus = useRef(false);
  const host = useCardHost();
  const [menuOpen, setMenuOpen] = useState(false);
  const { name, messageId, senderKey } = message;

  // Names drawn by shared parts have no tabIndex of their own, so all of them are
  // taken out of the tab order here.
  useLayoutEffect(() => {
    for (const tag of ["button", "a"]) {
      ref.current?.querySelectorAll(tag).forEach((el) => el.setAttribute("tabindex", "-1"));
    }
  });

  // An effect, so a dialog closing in the same commit has given focus back first.
  useEffect(() => {
    setMenuOpen(false);
    if (!hadFocus.current) return;
    const at = document.activeElement;
    if (at === null || at === document.body || !document.contains(at)) ref.current?.focus();
  }, [state]);

  const gone = state === "removed";
  const time = chatTime(message.sentAt);
  const whose = own ? "your" : `${name}'s`;
  const toLine = () => ref.current?.focus();
  /** Focus goes to the line first, so a dialog gives it back there. */
  const from = (run: () => void) => () => {
    toLine();
    setMenuOpen(false);
    run();
  };

  const actions: MessageAction[] = [];
  if (name !== null && !gone) {
    if (state === "hidden" || state === "revealed") {
      actions.push({
        key: "toggle",
        label: state === "hidden" ? "Show message" : "Hide message",
        suffix: ` from ${name}`,
        run: from(onToggle),
      });
    }
    if (!own && state !== "hidden") {
      actions.push({
        key: "report",
        label: reported ? "Reported" : "Report",
        suffix: ` ${name}'s message`,
        describedBy: textId,
        unavailable: reported,
        run: from(() => (reported ? onRepeatReport() : onChoose("report"))),
      });
    }
    if (canRemove) {
      actions.push({
        key: "remove",
        label: "Remove message",
        suffix: own ? " of yours" : ` from ${name}`,
        describedBy: textId,
        run: from(() => onChoose("remove")),
      });
    }
    if (canMute) {
      actions.push({
        key: "mute",
        label: `Mute ${name}`,
        describedBy: textId,
        run: from(() => onChoose("mute")),
      });
    }
    if (canUnmute) {
      actions.push({ key: "unmute", label: `Unmute ${name}`, run: from(onUnmute) });
    }
    if (host && senderKey !== null && state !== "hidden") {
      actions.push({
        key: "card",
        label: own ? "Open your card" : `Open ${name}'s card`,
        run: from(() => host.openMember(senderKey)),
      });
    }
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.target !== event.currentTarget) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    if (actions.length > 0) setMenuOpen(true);
    else if (name === null && player?.entry.kind === "player" && host?.canOpenPlayer) host.openPlayer(player.entry.entryId);
  };

  const more = (
    <MessageActions
      label={`More about ${whose} message, ${time}`}
      menuLabel={`Actions for ${whose} message, ${time}`}
      actions={actions}
      side={own ? "end" : "start"}
      open={menuOpen}
      onOpenChange={setMenuOpen}
      onReturnFocus={toLine}
    />
  );

  const system = name === null && !gone;
  const spokenName = name !== null && (state === "shown" || state === "revealed");
  const tile = grouped ? (
    <span aria-hidden="true" className="w-8 shrink-0" />
  ) : (
    <span
      aria-hidden="true"
      className="flex h-8 w-8 shrink-0 items-center justify-center self-start border border-line-strong font-bold text-ink"
    >
      {Array.from(name ?? "")[0]?.toUpperCase() ?? ""}
    </span>
  );
  // A bubble leaves room beside it for the tile and the More button, so the row never wraps.
  const column = `flex min-w-0 flex-col ${
    own
      ? compact
        ? "items-end max-w-[min(520px,86%,calc(100%_-_52px))]"
        : "items-end max-w-[min(520px,86%,calc(100%_-_52px))] lg:max-w-[min(520px,78%,calc(100%_-_52px))]"
      : compact
        ? "items-start max-w-[min(520px,86%,calc(100%_-_92px))]"
        : "items-start max-w-[min(520px,86%,calc(100%_-_92px))] lg:max-w-[min(520px,78%,calc(100%_-_92px))]"
  }`;
  const placeholder = "border border-dashed border-line px-3.5 py-2.5 text-[15px] text-ink-muted [overflow-wrap:anywhere]";

  return (
    // The arrow keys bring focus to a line and Enter opens its actions.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <li
      ref={ref}
      // The list is one tab stop, and it is a line.
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={tabStop ? 0 : -1}
      data-message={messageId}
      // So a line reached with the arrow keys reads as sender, time and text.
      aria-labelledby={spokenName ? `${headerId} ${timeId} ${textId}` : textId}
      onKeyDown={onKeyDown}
      onMouseDown={onActive}
      onFocus={() => {
        hadFocus.current = true;
        onActive();
      }}
      onBlur={(event) => {
        const to = event.relatedTarget as Node | null;
        if (to && !event.currentTarget.contains(to)) {
          hadFocus.current = false;
          setMenuOpen(false);
        }
      }}
      // Reversed for the reader's own: the bubble is at the right, More on its inner side.
      className={`flex flex-wrap items-end gap-x-2 gap-y-1 px-1 ${grouped ? "mt-1" : "mt-4 first:mt-2"} ${
        system ? "justify-center" : own ? "flex-row-reverse" : ""
      } ${FOCUS_RING}`}
    >
      {system ? (
        <p
          id={textId}
          className="min-w-0 max-w-[90%] border-y border-dashed border-line-strong px-3 py-2 text-center text-[15px] text-ink-subtle [overflow-wrap:anywhere]"
        >
          {systemText(message.text, player)}
        </p>
      ) : gone ? (
        <p id={textId} className={placeholder}>
          Message removed.
        </p>
      ) : state === "hidden" ? (
        <>
          <div className={column}>
            <div className={placeholder}>
              <p id={textId}>{`Message from ${name} hidden. ${name} is muted.`}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" className="ss-btn ss-btn-outline ss-btn-sm" onClick={from(onToggle)}>
                  Show<span className="sr-only">{` message from ${name}`}</span>
                </button>
                {canUnmute && (
                  <button type="button" className="ss-btn ss-btn-outline ss-btn-sm" onClick={from(onUnmute)}>
                    {`Unmute ${name}`}
                  </button>
                )}
              </div>
            </div>
          </div>
          {more}
        </>
      ) : (
        <>
          {!own && tile}
          <div className={column}>
            {grouped ? (
              <p id={headerId} className="sr-only">
                {own ? "You" : name}
              </p>
            ) : own ? (
              <p id={headerId} className="mb-1 text-[13px] font-bold text-ink">
                You
              </p>
            ) : (
              <p id={headerId}>
                <MemberNameButton memberKey={senderKey} name={name ?? ""} badge={message.badge} />
              </p>
            )}
            <div
              className={`min-w-0 max-w-full px-3.5 py-2.5 [@media(forced-colors:active)]:border ${
                own ? "bg-violet text-on-violet" : "border-l-4 border-line-strong bg-wash text-ink"
              }`}
            >
              <p id={textId} dir="auto" className="whitespace-normal text-[15px] [overflow-wrap:anywhere]">
                {message.text}
              </p>
              <p
                id={timeId}
                className={`ss-fig mt-1 text-right text-[11px] ${own ? "text-on-violet" : "text-ink-subtle"}`}
              >
                {time}
              </p>
            </div>
            {state === "revealed" && (
              <button type="button" className="ss-btn ss-btn-outline ss-btn-sm mt-1" onClick={from(onToggle)}>
                Hide<span className="sr-only">{` message from ${name}`}</span>
              </button>
            )}
          </div>
          {more}
        </>
      )}
      {system && more}
    </li>
  );
}
