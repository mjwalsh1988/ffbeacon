"use client";

/**
 * A yes or no question before something with consequences. The native modal
 * dialog traps focus, closes on Escape, hides the page behind it from screen
 * readers and gives focus back to the button that opened it.
 */

import { useEffect, useId, useRef } from "react";
import { ADMIN_BUTTON, ADMIN_DANGER } from "./order-action";

export function MembershipConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel = "Keep access",
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  /** The safe answer, in words that fit the question. */
  cancelLabel?: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-body`}
      onClose={onClose}
      className="m-auto w-full max-w-md border border-line bg-ground p-6 text-ink backdrop:bg-ground/80"
    >
      <h2 id={`${id}-title`} className="ss-display text-[28px]">
        {title}
      </h2>
      <p id={`${id}-body`} className="mt-3 text-base text-ink-muted">
        {body}
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        {/* First in the dialog, so showModal puts focus on the safe answer. */}
        <button type="button" onClick={onClose} className={`${ADMIN_BUTTON} min-h-11`}>
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={() => {
            onClose();
            onConfirm();
          }}
          className={`${ADMIN_DANGER} min-h-11`}
        >
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
