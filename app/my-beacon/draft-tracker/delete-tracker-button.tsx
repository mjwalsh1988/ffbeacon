"use client";

/**
 * Delete a saved draft, behind the shared confirmation dialog.
 *
 * A draft is two hours of somebody's evening, so this never deletes on a single
 * press. The dialog names the draft rather than saying "this item", because the
 * list can hold several and the confirmation is often read out loud rather than
 * looked at.
 *
 * IT SAYS SO AFTERWARDS, AND IT PUTS FOCUS SOMEWHERE. A destructive, stated
 * irreversible action that reports nothing is worse by ear than by eye: the row
 * simply stops existing, the confirm dialog hands focus back to a trash button
 * that has been removed with it, and focus lands on the body. So the parent is
 * told to announce the deletion and take focus, and this component says it too
 * for the moment before the list re-renders.
 */

import { useState, useTransition } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { deleteTracker } from "./actions";

// No answer came back, so the draft may be gone already. A reload shows which.
const NOT_SENT =
  "We could not confirm that this draft was deleted. Check your connection, then reload the page. If the draft is still listed, delete it again.";

export function DeleteTrackerButton({
  trackerId,
  trackerName,
  onDeleted,
}: {
  trackerId: string;
  trackerName: string;
  /** Announce the deletion and move focus. Runs before the list re-renders. */
  onDeleted: (name: string) => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const confirm = () => {
    setOpen(false);
    // Cleared first so the same failure twice is announced twice.
    setError(null);
    startTransition(async () => {
      let result: Awaited<ReturnType<typeof deleteTracker>>;
      try {
        result = await deleteTracker(trackerId);
      } catch (err) {
        unstable_rethrow(err);
        result = { ok: false, error: NOT_SENT };
      }
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onDeleted(trackerName);
      router.refresh();
    });
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (pending) return;
          setOpen(true);
        }}
        aria-disabled={pending}
        aria-label={`Delete the draft ${trackerName}`}
        className="inline-flex h-11 w-11 items-center justify-center border border-line text-ink transition-colors hover:text-flare-ink aria-disabled:opacity-50"
      >
        <Trash2 aria-hidden="true" className="h-4 w-4" />
      </button>

      {open && (
        <ConfirmDialog
          title="Delete this draft?"
          description={`Every pick you recorded in "${trackerName}" goes with it. This cannot be undone.`}
          confirmLabel="Delete draft"
          tone="danger"
          icon={Trash2}
          onConfirm={confirm}
          onCancel={() => setOpen(false)}
        />
      )}

      {error && (
        <p role="alert" className="mt-2 text-sm text-signal-danger">
          {error}
        </p>
      )}
    </>
  );
}
