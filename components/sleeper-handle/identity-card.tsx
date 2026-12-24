"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Settings2 } from "lucide-react";
import { SleeperAvatar } from "@/components/sleeper-avatar";
import { takeFocusForCard } from "@/components/sleeper-handle/saved-focus";
import type {
  SavedSleeperHandle,
  SleeperViewer,
} from "@/lib/sleeper-handle/types";

export type IdentityCardStatus = "idle" | "loading" | "throttled" | "failed";

/** Whose list is on screen after a lookup by hand, and what it is a list of. */
export type ShownIdentity = {
  username: string;
  /** Plural noun: "drafts". */
  what: string;
};

/**
 * "You are using this tool as @handle", and the way back out of it.
 *
 * The form is UNMOUNTED while the card is closed, not hidden. A hidden form
 * still holds a focusable input, so a keyboard reader tabbing through a page
 * that says it has no search box lands in one anyway. The button mounts it and
 * moves focus into it; Close or Escape unmounts it and returns focus to the
 * button that opened it.
 *
 * The status line is ONE `role="status"` region and it carries only the
 * auto-run's state. It never carries a clock, and it is only escalated to
 * `role="alert"` for the one case that genuinely interrupts: a saved handle
 * Sleeper no longer resolves, where the form also opens itself.
 */
export function SleeperIdentityCard({
  toolName,
  handle,
  viewer,
  headingLevel = 2,
  status = "idle",
  statusMessage,
  onRetry,
  children,
  manageHref = "/my-beacon/sleeper-leagues",
  clearHref,
  showing = null,
  actions,
  changeLabel = "Look up a username",
  compact = false,
  className = "",
}: {
  /** "League Pulse", "On The Clock", "the FAAB Calculator". */
  toolName: string;
  handle: SavedSleeperHandle;
  /**
   * Present and `source: "url"` when the page address names somebody else. A
   * lookup by hand opens the same kind of address as a shared link, so the card
   * cannot say which one it was.
   */
  viewer?: SleeperViewer | null;
  headingLevel?: 1 | 2 | 3;
  status?: IdentityCardStatus;
  statusMessage?: string | null;
  /**
   * Rendered for "throttled": the auto-run can simply be tried again. Once
   * pressed, the button stays through "loading" so focus is not dropped.
   */
  onRetry?: () => void;
  /** The tool's own form. Mounted only while the disclosure is open. */
  children?: ReactNode;
  /**
   * The settings page the footer link points at. Pass null on the settings
   * page itself, where the link would point at the page the reader is on.
   */
  manageHref?: string | null;
  /** Where "Switch to your saved username" goes, when the URL won. */
  clearHref?: string;
  /**
   * Set when the list under the card belongs to neither the saved handle nor
   * the link's. The heading then names that person, and the saved handle is
   * named only as the reader's own.
   */
  showing?: ShownIdentity | null;
  /** Extra controls beside the button (Manager Pulse's "Open my own report"). */
  actions?: ReactNode;
  changeLabel?: string;
  /**
   * The same card, less tall.
   *
   * Nothing inside changes except its scale and where the footer link sits:
   * on a tool page this card is a STATUS LINE above the reader's leagues, not
   * a destination, and the whole point of hiding the search form was to put
   * the leagues near the top of the page. A full-size panel in its place gives
   * back exactly the vertical space that was saved.
   */
  compact?: boolean;
  className?: string;
}) {
  const headingId = useId();
  const formId = useId();
  const [open, setOpen] = useState(false);
  const regionRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  const fromLink = viewer?.source === "url";
  const acting = fromLink ? viewer : null;

  // A saved handle Sleeper no longer resolves is the one case where the reader
  // has to do something, so the form opens itself rather than hiding the fix
  // behind a button they have no reason to press.
  const failed = status === "failed";
  useEffect(() => {
    if (failed) setOpen(true);
  }, [failed]);

  // WHY FOCUS ONLY MOVES ON A PRESS
  //   The form opens for two different reasons and only one of them is a
  //   request. When the reader presses the button, moving the caret into the field
  //   they just asked for is the whole point. When the form opens ITSELF
  //   because a saved handle stopped resolving, the reader is somewhere near
  //   the top of a page they just loaded, and teleporting them into a text box
  //   halfway down it is not help; it also races the `role="alert"` rendering
  //   in the same commit, and one of the two announcements is then lost.
  //   So the failure state announces and opens, and the reader arrives under
  //   their own steam.
  const moveFocusRef = useRef(false);

  useEffect(() => {
    if (!open || !moveFocusRef.current) return;
    moveFocusRef.current = false;
    // The frame matters: without it the node is not in the document yet.
    const frame = requestAnimationFrame(() => {
      const input = regionRef.current?.querySelector<HTMLElement>(
        "input:not([type='hidden']):not([disabled])",
      );
      input?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  // Focusing the button synchronously here would focus it while it still reads
  // "Close" and still carries aria-expanded="true", because React has not
  // re-rendered yet. A screen reader then announces the state the card just
  // left. The frame puts the focus move after the re-render, so what is
  // announced is what is on screen.
  const returnFocusRef = useRef(false);
  useEffect(() => {
    if (open || !returnFocusRef.current) return;
    returnFocusRef.current = false;
    const frame = requestAnimationFrame(() => buttonRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const close = useCallback(() => {
    returnFocusRef.current = true;
    setOpen(false);
  }, []);

  const openByRequest = useCallback(() => {
    moveFocusRef.current = true;
    setOpen(true);
  }, []);

  const onKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      // A dialog opened by the form is a portal: its key presses reach here
      // through React but happened outside this card.
      if (!event.currentTarget.contains(event.target as Node)) return;
      if (event.key === "Escape") {
        event.stopPropagation();
        close();
      }
    },
    [close],
  );

  // A pressed Retry. If the answer removes the button, focus would fall to the
  // page, so it goes to the card's heading. Anything that took focus on
  // purpose (the reader, or a tool focusing its new list) keeps it.
  const [retried, setRetried] = useState(false);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => {
    if (!retried || status === "loading" || status === "throttled") return;
    setRetried(false);
    const focused = document.activeElement;
    const heading = headingRef.current;
    if (!heading || (focused && focused !== document.body)) return;
    heading.setAttribute("tabindex", "-1");
    heading.focus();
  }, [status, retried]);
  const pending = retried && status === "loading";

  // This card just replaced the save form the reader was in.
  useEffect(() => {
    const heading = headingRef.current;
    if (!heading || !takeFocusForCard()) return;
    heading.setAttribute("tabindex", "-1");
    heading.focus();
  }, []);

  const Heading = `h${headingLevel}` as "h1" | "h2" | "h3";
  const displayName = handle.displayName;
  const avatarId = showing ? null : acting ? acting.avatar : handle.avatar;

  return (
    <section
      aria-labelledby={headingId}
      className={`border-t border-line ${
        compact ? "pt-3" : "pt-6"
      } ${className}`}
    >
      <div
        className={`flex flex-wrap items-center gap-3 ${compact ? "" : "items-start"}`}
      >
        <SleeperAvatar avatarId={avatarId} title="" size={compact ? 32 : 40} />

        <div className="min-w-0 flex-1">
          <Heading
            ref={headingRef}
            id={headingId}
            className={`font-semibold tracking-tight text-ink ${
              compact ? "text-sm" : "text-base"
            }`}
          >
            {showing ? (
              <>
                Showing {showing.what} for{" "}
                <span className="text-accent">@{showing.username}</span>
              </>
            ) : acting ? (
              <>
                Showing{" "}
                <span className="text-accent">@{acting.username}</span>
              </>
            ) : (
              <>
                Using {toolName} as{" "}
                <span className="text-accent">@{handle.username}</span>
              </>
            )}
          </Heading>

          {showing && !acting && (
            <p className="mt-1 text-sm text-ink-muted">
              Your saved username is @{handle.username}.
            </p>
          )}

          {!showing && !acting && displayName && displayName !== handle.username && (
            <p className="mt-1 text-sm text-ink-muted">
              Sleeper shows you as {displayName}.
            </p>
          )}

          {acting && (
            <p className="mt-1 text-sm text-ink-muted">
              {clearHref ? (
                <Link
                  href={clearHref}
                  className="text-violet-ink underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  Switch to your saved username, @{handle.username}
                </Link>
              ) : (
                <>Your saved username is @{handle.username}.</>
              )}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {actions}
          {compact && manageHref && (
            <Link
              href={manageHref}
              className="inline-flex min-h-11 items-center gap-1.5 px-1 text-sm text-ink-subtle underline-offset-4 hover:text-accent hover:underline focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <Settings2 aria-hidden="true" className="h-3.5 w-3.5" />
              Manage
            </Link>
          )}
          {children && (
            <button
              ref={buttonRef}
              type="button"
              onClick={() => (open ? close() : openByRequest())}
              aria-expanded={open}
              aria-controls={formId}
              className="inline-flex h-11 min-h-11 items-center gap-1.5 border-t border-line px-4 text-sm font-medium text-ink transition-colors hover:text-accent focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              {open ? "Close" : changeLabel}
            </button>
          )}
        </div>
      </div>

      {/* One status region for the whole card. Empty when there is nothing to
          say, which is most of the time. */}
      {/* Two nodes, not one node whose `role` flips. Changing an element's
          role after it is in the accessibility tree is among the least
          reliably handled mutations across NVDA, JAWS and VoiceOver: several
          combinations keep the politeness they first computed. Keying them
          apart means the node identity changes when the politeness does. Only
          one is ever mounted, so there is still one region on the card. */}
      {failed ? (
        <p
          key="identity-alert"
          role="alert"
          className="mt-3 min-h-[1.25rem] text-sm text-ink-muted empty:mt-0 empty:min-h-0"
        >
          {statusMessage ?? ""}
        </p>
      ) : (
        <p
          key="identity-status"
          role="status"
          className="mt-3 min-h-[1.25rem] text-sm text-ink-muted empty:mt-0 empty:min-h-0"
        >
          {statusMessage ?? ""}
        </p>
      )}

      {(status === "throttled" || pending) && onRetry && (
        <button
          type="button"
          onClick={() => {
            if (pending) return;
            setRetried(true);
            onRetry();
          }}
          // aria-disabled, not disabled: a disabled button drops focus.
          aria-disabled={pending || undefined}
          className="mt-1 inline-flex h-11 min-h-11 items-center border-t border-line px-4 text-sm font-medium text-ink transition-colors hover:text-accent focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          Retry
        </button>
      )}

      {/* Unmounted while closed, on purpose. See the header. */}
      <div id={formId} ref={regionRef} onKeyDown={onKeyDown}>
        {open && children ? <div className="mt-4">{children}</div> : null}
      </div>

      {!compact && manageHref && (
        <p className="mt-4 text-sm">
          <Link
            href={manageHref}
            className="inline-flex items-center gap-1.5 text-ink-subtle underline-offset-4 hover:text-accent hover:underline focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <Settings2 aria-hidden="true" className="h-3.5 w-3.5" />
            Manage your Sleeper connection
          </Link>
        </p>
      )}
    </section>
  );
}
