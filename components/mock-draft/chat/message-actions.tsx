"use client";

import { useEffect, useId, useRef, type KeyboardEvent } from "react";
import { Ellipsis } from "lucide-react";

/**
 * The "More" button on a chat message and the named menu it opens in place
 * (design spec 11.2). The menu holds every action of the line, so a keyboard
 * reader gets them all from the focused line with Enter. Every name says whose
 * message or which member it acts on. The buttons are out of the tab order: the
 * line is the tab stop.
 */

export interface MessageAction {
  key: string;
  label: string;
  /** The rest of the name, for a screen reader. */
  suffix?: string;
  /** Read after the name, so the message it acts on is heard. */
  describedBy?: string;
  /** Still pressable, to say why. */
  unavailable?: boolean;
  run: () => void;
}

export function MessageActions({
  label,
  menuLabel,
  actions,
  open,
  onOpenChange,
  onReturnFocus,
  side = "start",
}: {
  /** The name of the More button. */
  label: string;
  menuLabel: string;
  actions: readonly MessageAction[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Puts focus back on the line. */
  onReturnFocus: () => void;
  /** The side the bubble is on: the menu opens under it there. */
  side?: "start" | "end";
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const items = () => Array.from(menuRef.current?.querySelectorAll<HTMLElement>("button") ?? []);

  useEffect(() => {
    if (open) items()[0]?.focus();
  }, [open]);

  if (actions.length === 0) return null;

  const onKeyDown = (event: KeyboardEvent) => {
    if (!open || event.altKey || event.ctrlKey || event.metaKey) return;
    // Back to the line first, so Tab carries on from there.
    if (event.key === "Tab") {
      onReturnFocus();
      onOpenChange(false);
      return;
    }
    const all = items();
    const at = all.indexOf(document.activeElement as HTMLElement);
    const to =
      event.key === "ArrowDown"
        ? (at + 1) % all.length
        : event.key === "ArrowUp"
          ? (at + all.length - 1) % all.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? all.length - 1
              : null;
    if (to === null && event.key !== "Escape") return;
    event.preventDefault();
    // A sheet or dialog around the chat stays open, and the list does not move.
    event.stopPropagation();
    if (to !== null) return all[to]?.focus();
    onReturnFocus();
    onOpenChange(false);
  };

  return (
    <div className="contents" onKeyDown={onKeyDown}>
      <button
        type="button"
        tabIndex={-1}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center text-ink-muted hover:bg-wash hover:text-ink focus-visible:outline focus-visible:outline-3 focus-visible:outline-focus"
        onClick={() => onOpenChange(!open)}
      >
        <Ellipsis aria-hidden="true" className="h-5 w-5" />
      </button>
      <div id={menuId} ref={menuRef} role="menu" aria-label={menuLabel} hidden={!open} className="basis-full">
        <div
          role="none"
          className={`flex flex-wrap gap-2 ${side === "end" ? "justify-end" : "justify-start sm:pl-10"}`}
        >
          {actions.map((action) => (
            <button
              key={action.key}
              type="button"
              role="menuitem"
              tabIndex={-1}
              className="ss-btn ss-btn-outline ss-btn-sm"
              aria-disabled={action.unavailable || undefined}
              aria-describedby={action.describedBy}
              onClick={action.run}
            >
              {action.label}
              {action.suffix && <span className="sr-only">{action.suffix}</span>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
