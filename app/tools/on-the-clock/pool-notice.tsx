"use client";

/**
 * One-time player-pool notice. When a draft room opens, this modal explains in
 * plain English which league type was detected and which player pool the room
 * is therefore showing ("Looks like this is a dynasty rookie draft, so we are
 * showing rookies only."). The pool is inferred automatically (no manual
 * toggle), so this is the user's window into WHY the pool is what it is.
 *
 * Anti-annoyance: shown once per draft (localStorage-keyed), dismissible by
 * button, Escape, or backdrop click. Accessible dialog semantics: role=dialog,
 * aria-modal, labeled title, focus moves to the dialog on open and returns to
 * the previously focused element on close (or to the open view when that element
 * is gone), focus is trapped while open.
 */

import { useCallback, useEffect, useRef } from "react";
import { Users, Baby, X } from "lucide-react";
import { focusIsLost } from "./room-entry";

const STORAGE_PREFIX = "ffbeacon.otc.pool-notice.";

/** True when this draft's notice has already been shown on this device. */
export function poolNoticeSeen(draftId: string): boolean {
  try {
    return window.localStorage.getItem(`${STORAGE_PREFIX}${draftId}`) === "1";
  } catch {
    return true; // storage unavailable: err on the quiet side
  }
}

export function markPoolNoticeSeen(draftId: string): void {
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${draftId}`, "1");
  } catch {
    // Storage unavailable; the notice may show again next time. Harmless.
  }
}

export function PoolNotice({
  open,
  pool,
  message,
  formatLabel,
  fallbackFocusId,
  onClose,
  onReportFormat,
}: {
  open: boolean;
  pool: "everyone" | "rookies";
  /** Plain-English explanation from describeInferredPool. */
  message: string;
  /** Detected FF Beacon format label, shown as supporting context. */
  formatLabel: string;
  /** What takes focus on close when the element that had it cannot. */
  fallbackFocusId?: string;
  onClose: () => void;
  /** Opens the "report incorrect format" dialog. Omit to hide the report link. */
  onReportFormat?: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);

  const fallbackIdRef = useRef(fallbackFocusId);
  useEffect(() => {
    fallbackIdRef.current = fallbackFocusId;
  }, [fallbackFocusId]);

  // Focus management: remember the opener, focus the dialog, restore on close.
  // This dialog opens by itself, so on arrival nothing may have had focus.
  useEffect(() => {
    if (!open) return;
    previouslyFocused.current = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();
    return () => {
      const saved = previouslyFocused.current;
      if (!focusIsLost(saved)) {
        saved?.focus();
        // Hidden and disabled elements ignore focus().
        if (document.activeElement === saved) return;
      }
      if (fallbackIdRef.current) {
        document
          .getElementById(fallbackIdRef.current)
          ?.focus({ preventScroll: true });
      }
    };
  }, [open]);

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
        return;
      }
      // Focus trap: cycle Tab within the dialog's focusable elements (the
      // corner close, the confirm button, and the optional "report incorrect
      // format" link).
      if (e.key !== "Tab") return;
      const root = dialogRef.current;
      if (!root) return;
      const items = Array.from(
        root.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    },
    [onClose],
  );

  if (!open) return null;

  const Icon = pool === "rookies" ? Baby : Users;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center"
      onKeyDown={onKeyDown}
    >
      {/* Backdrop (click closes; decorative). */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 bg-ground/80"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="otc-pool-notice-title"
        aria-describedby="otc-pool-notice-body"
        className="relative w-full max-w-md border border-line bg-ground p-6"
      >
        <div className="flex items-start gap-3">
          <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center text-ink">
            <Icon className="h-6 w-6" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="ss-kicker">Player pool detected</p>
            <h2 id="otc-pool-notice-title" className="ss-display mt-1 text-[30px] text-ink">
              {pool === "rookies" ? "Showing rookies only" : "Showing all players"}
            </h2>
          </div>
          {/* Corner close, matching every other dialog. "Got it" below does the
              same thing; this is the one you look for without reading. */}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close this notice"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center border border-line text-ink hover:bg-wash"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
        <div id="otc-pool-notice-body" className="mt-3 space-y-2 text-base leading-normal text-ink-muted">
          <p>{message}</p>
          <p className="text-sm text-ink-subtle">
            Detected format: <span className="font-medium text-ink">{formatLabel}</span>. The pool
            is set automatically from your Sleeper league and draft settings.
          </p>
        </div>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            className="ss-btn w-full sm:w-auto"
          >
            Got it
          </button>
          {onReportFormat && (
            <button
              type="button"
              onClick={onReportFormat}
              className="inline-flex min-h-11 items-center justify-center px-1 text-sm font-medium text-ink-muted underline underline-offset-4 hover:text-ink"
            >
              Wrong format? Report it
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
