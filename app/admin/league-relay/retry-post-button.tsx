"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { retryRelayPostAction } from "./actions";

/**
 * Allow a failed message to be sent again.
 *
 * Asks first, and says so plainly when the failed send may have reached the
 * channel: a retry then posts it twice.
 *
 * On success the button goes away, so focus moves to the result, which names
 * the message. A failure leaves the button and focus in place and is announced
 * by the status region. Each result is read once: only one of the two is used.
 */
export function RetryPostButton({
  postId,
  label,
  mayHaveArrived,
}: {
  postId: string;
  /** Which message this is, for the accessible name. */
  label: string;
  mayHaveArrived: boolean;
}) {
  const [busy, startBusy] = useTransition();
  const [done, setDone] = useState<string | null>(null);
  const [failure, setFailure] = useState("");
  const result = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (done !== null) result.current?.focus();
  }, [done]);

  const retry = () => {
    // aria-disabled, not disabled, so the button keeps focus while working.
    if (busy) return;
    const question = mayHaveArrived
      ? "This message may already be in the channel. Check Discord first. Allow retry anyway? It could post twice."
      : "Allow this message to be sent again? It is only sent while it is still inside its window.";
    if (!window.confirm(question)) return;
    setFailure("");
    startBusy(async () => {
      try {
        const answer = await retryRelayPostAction(postId);
        if (answer.ok) setDone(answer.message ?? "Retry allowed.");
        else setFailure(answer.error);
      } catch {
        setFailure("Could not allow a retry. Reload the page and try again.");
      }
    });
  };

  return (
    <div className="mt-2">
      {mayHaveArrived && done === null && (
        <p className="mb-2 text-signal-danger">
          This message may have reached Discord. Check the channel before retrying.
        </p>
      )}
      {done === null ? (
        <button
          type="button"
          onClick={retry}
          aria-disabled={busy}
          className="ss-btn ss-btn-outline ss-btn-sm"
        >
          {busy ? "Working" : "Allow retry"}
          <span className="sr-only">
            {busy ? " on " : " of "}
            {label}
          </span>
        </button>
      ) : (
        <p
          ref={result}
          tabIndex={-1}
          className="focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          {done}
          <span className="sr-only"> Message: {label}</span>
        </p>
      )}
      <p role="status" className="mt-1">
        {failure}
      </p>
    </div>
  );
}
