"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, type LucideIcon } from "lucide-react";
import { isTopDialog, lockPageScroll } from "@/lib/dialog-layer";

/** The slide up, with a little to spare. */
const ENTER_MS = 250;

/**
 * Accessible confirmation dialog. On desktop it pops as a centered modal; on
 * mobile it slides up from the bottom as a sheet. Follows the WAI-ARIA dialog
 * pattern: role="dialog", aria-modal, labeled + described by its title and
 * body, focus moved in on open and restored on close, focus trapped on Tab,
 * Escape and backdrop click cancel.
 *
 * Render it only when you want it shown (parent controls `open` via state).
 * Entrance and exit are animated; the exit runs before `onCancel`/`onConfirm`
 * fire so the parent can unmount after the animation. Only the first answer counts,
 * and the backdrop takes none until the entrance is over: a second press on the
 * button that opened this, or one on a box still sliding up, would cancel unseen.
 */
export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  tone = "default",
  icon: Icon,
  onConfirm,
  onCancel,
  focusCancel = false,
  announcer,
}: {
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "default" | "danger";
  icon?: LucideIcon;
  onConfirm: () => void;
  onCancel: () => void;
  /** First focus on Cancel, so a repeated Enter does not confirm. */
  focusCancel?: boolean;
  /** Live regions that must sit inside this modal dialog to be heard. */
  announcer?: React.ReactNode;
}) {
  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [mounted, setMounted] = useState(false);
  const [shown, setShown] = useState(false);
  const answered = useRef(false);
  const settled = useRef(false);

  // Portal needs a document; only available after hydration.
  useEffect(() => setMounted(true), []);

  // Animate in on mount, lock scroll, move + trap focus, restore on unmount.
  useEffect(() => {
    if (!mounted) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const raf = requestAnimationFrame(() => setShown(true));
    const entering = setTimeout(() => {
      settled.current = true;
    }, ENTER_MS);
    (focusCancel ? cancelRef : confirmRef).current?.focus();
    const unlock = lockPageScroll();

    const onKey = (event: KeyboardEvent) => {
      // A dialog opened over this one is the top layer and takes its own keys.
      if (!isTopDialog(dialogRef.current?.parentNode ?? null)) return;
      if (event.key === "Escape") {
        event.preventDefault();
        close(onCancel);
      } else if (event.key === "Tab" && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);

    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(entering);
      document.removeEventListener("keydown", onKey);
      unlock();
      previouslyFocused?.focus();
    };
    // We intentionally only run this on mount; close() is stable enough here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted]);

  // Play the exit animation, then invoke the chosen callback.
  const close = (cb: () => void) => {
    if (answered.current) return;
    answered.current = true;
    setShown(false);
    window.setTimeout(cb, 180);
  };

  if (!mounted) return null;

  const accent = tone === "danger" ? "text-flare-ink" : "text-ink";
  // A destructive confirm is the flare button; any other confirm is the
  // default ink button. Both pair their fill with its own text color.
  const confirmClass = tone === "danger" ? "ss-btn-flare" : "";

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descId}
      className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center"
    >
      <button
        type="button"
        aria-label="Dismiss dialog"
        onClick={() => {
          if (settled.current) close(onCancel);
        }}
        className={`absolute inset-0 bg-ground/80 transition-opacity duration-200 ${
          shown ? "opacity-100" : "opacity-0"
        }`}
      />
      <div
        ref={dialogRef}
        className={`ss-scroll relative max-h-[85vh] w-full max-w-md overflow-y-auto border border-line bg-ground p-6 text-ink motion-safe:transition-all motion-safe:duration-200 motion-safe:ease-out ${
          shown
            ? "translate-y-0 opacity-100 sm:scale-100"
            : "translate-y-full opacity-0 sm:translate-y-2 sm:scale-95"
        }`}
      >
        <div className="flex items-start gap-4">
          {Icon && (
            <span
              aria-hidden="true"
              className={`flex h-11 w-11 shrink-0 items-center justify-center ${accent}`}
            >
              <Icon className="h-5 w-5" />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="ss-display text-[36px] text-ink">
              {title}
            </h2>
            <div id={descId} className="mt-2 text-sm leading-relaxed text-ink-muted">
              {description}
            </div>
            {/* Beside the description, not inside it: status text must not
                become part of the dialog's description. */}
            {announcer}
          </div>
          {/* Corner close, same as every other dialog on the site. It cancels,
              which is what Escape and a backdrop tap already do; this is the
              version of that you can see and tap. */}
          <button
            type="button"
            onClick={() => close(onCancel)}
            aria-label={`${cancelLabel}, close this dialog`}
            className="-mr-2 -mt-2 inline-flex h-11 w-11 shrink-0 items-center justify-center text-ink-muted transition-colors hover:bg-wash hover:text-ink"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button
            ref={cancelRef}
            type="button"
            onClick={() => close(onCancel)}
            className="ss-btn ss-btn-outline w-full sm:w-auto"
          >
            {cancelLabel}
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={() => close(onConfirm)}
            className={`ss-btn w-full sm:w-auto ${confirmClass}`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
