"use client";

import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { clearSleeperHandle } from "@/app/actions/sleeper-handle";
import { ConfirmDialog } from "@/components/confirm-dialog";
import type { SleeperSaveLimit } from "@/lib/sleeper-handle/types";
import { SaveHandleForm } from "./save-handle-form";
import { disconnectCopy } from "./save-rules-copy";
import { markFocusForCard } from "./saved-focus";

/** useLayoutEffect warns when it is rendered on the server. */
const useClientLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * The reader's own Sleeper account, on the two pages that manage it: save it,
 * change it, or disconnect it.
 *
 * Disconnecting does not give a change back, and the words say so before it is
 * done. The rule is kept in the database (migration 0404).
 */
export function SleeperAccountManager({
  username,
  limit,
}: {
  /** The username saved now, or null when nothing is saved. */
  username: string | null;
  limit: SleeperSaveLimit | null;
}) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);
  const [pending, startTransition] = useTransition();
  // Counts disconnects. Each one gives an empty form, which takes focus because
  // the button the reader pressed is about to go.
  const [cleared, setCleared] = useState(0);

  // On My Sleeper Leagues the refresh swaps the card for the connect section,
  // so the form there takes focus over.
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const clearedRef = useRef(false);
  useClientLayoutEffect(() => {
    const wrapper = wrapperRef.current;
    return () => {
      if (clearedRef.current && wrapper?.contains(document.activeElement)) markFocusForCard();
    };
  }, []);

  function disconnect() {
    setAsking(false);
    startTransition(async () => {
      let result: Awaited<ReturnType<typeof clearSleeperHandle>>;
      try {
        result = await clearSleeperHandle();
      } catch {
        result = { ok: false };
      }
      if (!result.ok) {
        setMessage({
          text: result.error ?? "We could not disconnect that just now. Try again in a moment.",
          failed: true,
        });
        return;
      }
      clearedRef.current = true;
      setMessage({ text: "Disconnected. No Sleeper account is saved now.", failed: false });
      setCleared((count) => count + 1);
      router.refresh();
    });
  }

  const copy = username ? disconnectCopy(username, limit) : null;

  return (
    <div ref={wrapperRef}>
      <SaveHandleForm
        key={cleared}
        defaultUsername={cleared > 0 ? "" : (username ?? "")}
        currentUsername={username}
        limit={limit}
        // Only after a disconnect: the button that was pressed is about to go.
        // eslint-disable-next-line jsx-a11y/no-autofocus
        autoFocus={cleared > 0}
        onSaved={() => {
          clearedRef.current = false;
          setMessage(null);
        }}
      />

      {copy && (
        <div className="mt-6 max-w-xl border-t border-line pt-4">
          <button
            type="button"
            // aria-disabled, not disabled: a disabled button drops focus.
            aria-disabled={pending || undefined}
            onClick={() => {
              if (pending) return;
              setMessage(null);
              setAsking(true);
            }}
            className="ss-btn ss-btn-outline w-full sm:w-auto"
          >
            {pending ? "Disconnecting..." : copy.button}
          </button>
        </div>
      )}

      <p
        role="status"
        className={`mt-3 text-sm empty:mt-0 ${
          message?.failed ? "text-signal-danger" : "text-signal-success"
        }`}
      >
        {message?.text}
      </p>

      {asking && copy && (
        <ConfirmDialog
          title={copy.title}
          description={copy.body}
          confirmLabel="Disconnect"
          cancelLabel={`Keep @${username}`}
          onConfirm={disconnect}
          onCancel={() => setAsking(false)}
        />
      )}
    </div>
  );
}
