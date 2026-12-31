"use client";

/**
 * Shown on a shared trade to the member who made the link. Turning it off cannot
 * be undone, so it asks first, then says what happened and takes focus there.
 */

import { useEffect, useRef, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { Link2Off } from "lucide-react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { turnOffShareLink, type TurnOffShareLinkResult } from "../../share-link-actions";

// No answer came back, so the link may be off already. A reload shows which.
const NOT_SENT =
  "We could not confirm that this link was turned off. Check your connection, then reload the page. If this page still opens, try again.";

export function TurnOffLink({ shareId }: { shareId: string }) {
  const [open, setOpen] = useState(false);
  const [off, setOff] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const doneRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (off) doneRef.current?.focus();
  }, [off]);

  const confirm = () => {
    setOpen(false);
    // Cleared first so the same failure twice is announced twice.
    setError(null);
    startTransition(async () => {
      let result: TurnOffShareLinkResult;
      try {
        result = await turnOffShareLink(shareId);
      } catch (err) {
        unstable_rethrow(err);
        result = { ok: false, error: NOT_SENT };
      }
      if (result.ok) setOff(true);
      else setError(result.error);
    });
  };

  if (off) {
    return (
      <p ref={doneRef} tabIndex={-1} className="mt-8 text-sm text-ink">
        This link is turned off. Anyone who opens it now gets a page not found.
      </p>
    );
  }

  return (
    <div className="mt-8">
      <p className="text-sm text-ink-muted">You made this link. Anyone who has it can see this trade.</p>
      <button
        type="button"
        onClick={() => {
          if (!pending) setOpen(true);
        }}
        aria-disabled={pending}
        className="ss-btn ss-btn-outline ss-btn-sm mt-3 min-h-11 aria-disabled:opacity-50"
      >
        <Link2Off aria-hidden="true" className="h-4 w-4" />
        Turn off this link
      </button>

      {open && (
        <ConfirmDialog
          title="Turn off this link?"
          description="Anyone who opens it will get a page not found, including where you have already posted it. You cannot turn it back on. A preview picture that was already shared may still show for up to a day. A Trade Review you ordered keeps its own copy of the trade."
          confirmLabel="Turn off link"
          tone="danger"
          icon={Link2Off}
          onConfirm={confirm}
          onCancel={() => setOpen(false)}
        />
      )}

      {error && (
        <p role="alert" className="mt-2 text-sm text-signal-danger">
          {error}
        </p>
      )}
    </div>
  );
}
