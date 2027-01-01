"use client";

import { useId, useRef, type KeyboardEvent, type ReactNode, type Ref } from "react";

/**
 * The Chat and Log tabs (design spec 11.1). Only the selected panel's content is
 * drawn; the chat's text and scroll place live in the caller. With chat off there
 * are no tabs, only the log.
 */

export type ChatTab = "chat" | "log";

const TABS: readonly { id: ChatTab; label: string }[] = [
  { id: "chat", label: "Chat" },
  { id: "log", label: "Log" },
];

export function ChatTabs({
  chatEnabled,
  tab,
  onTabChange,
  chat,
  log,
  headingRef,
}: {
  chatEnabled: boolean;
  tab: ChatTab;
  onTabChange: (tab: ChatTab) => void;
  chat: ReactNode;
  log: ReactNode;
  /** For a view change that moves focus to the heading. */
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  const id = useId();
  const buttons = useRef<Partial<Record<ChatTab, HTMLButtonElement | null>>>({});

  if (!chatEnabled) {
    return (
      <section>
        <h2 ref={headingRef} tabIndex={-1} className="sr-only">
          Log
        </h2>
        {log}
      </section>
    );
  }

  const onKeyDown = (event: KeyboardEvent) => {
    // Alt and Left is the browser's Back.
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const at = TABS.findIndex((t) => t.id === tab);
    const to =
      event.key === "ArrowRight"
        ? (at + 1) % TABS.length
        : event.key === "ArrowLeft"
          ? (at + TABS.length - 1) % TABS.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? TABS.length - 1
              : null;
    if (to === null) return;
    event.preventDefault();
    const next = TABS[to].id;
    onTabChange(next);
    buttons.current[next]?.focus();
  };

  return (
    <section className="space-y-3">
      <h2 ref={headingRef} tabIndex={-1} className="ss-display text-[32px] text-ink sm:text-[40px]">
        Chat and log
      </h2>
      <div role="tablist" aria-label="Room channels" className="flex">
        {TABS.map((t) => (
          <button
            key={t.id}
            ref={(node) => {
              buttons.current[t.id] = node;
            }}
            type="button"
            role="tab"
            id={`${id}-${t.id}-tab`}
            aria-selected={tab === t.id}
            aria-controls={`${id}-${t.id}`}
            tabIndex={tab === t.id ? 0 : -1}
            className="ss-seg min-h-11 min-w-20"
            onClick={() => onTabChange(t.id)}
            onKeyDown={onKeyDown}
          >
            {t.label}
          </button>
        ))}
      </div>
      {TABS.map((t) => (
        <div
          key={t.id}
          role="tabpanel"
          id={`${id}-${t.id}`}
          aria-labelledby={`${id}-${t.id}-tab`}
          hidden={tab !== t.id}
          // The message list is already a stop inside the chat panel.
          tabIndex={t.id === "log" ? 0 : undefined}
          className="focus-visible:outline focus-visible:outline-3 focus-visible:outline-focus"
        >
          {tab === t.id && (t.id === "chat" ? chat : log)}
        </div>
      ))}
    </section>
  );
}
