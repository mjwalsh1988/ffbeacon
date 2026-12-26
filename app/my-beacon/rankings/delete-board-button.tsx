"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { deleteBoard } from "./actions";

/**
 * Delete a board (and, via ON DELETE CASCADE, all of its player rows). Two-step
 * confirm so a single tap never destroys a board. The write goes through the
 * `deleteBoard` server action, which re-derives the caller and re-verifies
 * ownership before deleting; the owner-only RLS delete policy is the backstop.
 */
export function DeleteBoardButton({
  boardId,
  boardName,
}: {
  boardId: string;
  boardName: string;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const statusId = useId();
  // A failed delete collapses back to the trash icon, which mounts a new
  // button in place of "Confirm delete" and the browser drops focus to
  // <body> the instant that happens. Send it back to the trash icon so a
  // keyboard or screen reader user doesn't lose their place.
  const triggerRef = useRef<HTMLButtonElement>(null);
  // A deleted board takes this button with it, so focus goes to the list's
  // heading once the page has redrawn without the board.
  const deleted = useRef(false);
  useEffect(
    () => () => {
      if (deleted.current) document.getElementById("board-list-heading")?.focus();
    },
    [],
  );

  const remove = () => {
    startTransition(async () => {
      const result = await deleteBoard(boardId);
      if (result.ok) {
        deleted.current = true;
        router.refresh();
      } else {
        setConfirming(false);
        setError(result.error);
        requestAnimationFrame(() => triggerRef.current?.focus());
      }
    });
  };

  if (!confirming) {
    return (
      <div className="flex flex-col items-end gap-1">
        <button
          ref={triggerRef}
          type="button"
          onClick={() => {
            setError(null);
            setConfirming(true);
          }}
          aria-label={`Delete board ${boardName}`}
          aria-describedby={error ? statusId : undefined}
          className="ss-btn ss-btn-outline ss-btn-sm !min-w-11 !px-0"
        >
          <Trash2 aria-hidden="true" className="h-4 w-4" />
        </button>
        {error && (
          <p
            id={statusId}
            role="alert"
            className="max-w-[12rem] text-right text-sm text-signal-danger"
          >
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={remove}
        disabled={pending}
        aria-label={`Confirm deleting board ${boardName}`}
        className="ss-btn ss-btn-flare ss-btn-sm"
      >
        {pending ? "Deleting..." : "Confirm delete"}
      </button>
      <button
        type="button"
        onClick={() => {
          setConfirming(false);
          // This button leaves the page, so focus goes back to the trash icon.
          requestAnimationFrame(() => triggerRef.current?.focus());
        }}
        disabled={pending}
        className="ss-btn ss-btn-outline ss-btn-sm"
      >
        Cancel
      </button>
    </div>
  );
}
