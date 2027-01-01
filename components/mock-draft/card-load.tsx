"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { useRoomAnnouncer } from "./room-announcer";

/**
 * The loading and failed states of the player and member cards (design spec 10).
 * A load that works says nothing: the reader is on the Close button and reads on.
 * Every failure is spoken. "Try again" stays in place while it loads again, so
 * focus is never lost, and the press is answered with the loading words.
 */

export type CardLoad<T> = { status: "loading" } | { status: "failed" } | { status: "ready"; data: T };

export function CardLoadBlock({
  status,
  loadingText,
  failedText,
  onRetry,
  headingRef,
}: {
  status: CardLoad<unknown>["status"];
  loadingText: string;
  failedText: string;
  onRetry: () => void;
  /** Takes focus when the card loads and "Try again" goes away under it. */
  headingRef: RefObject<HTMLElement | null>;
}) {
  const announcer = useRoomAnnouncer();
  const [retried, setRetried] = useState(false);
  const focused = useRef<Element | null>(null);

  useEffect(() => {
    if (status === "failed") announcer.polite(failedText);
  }, [status, announcer, failedText]);

  useEffect(() => {
    if (status !== "ready" || !focused.current) return;
    const now = document.activeElement;
    if (!now || now === document.body || now === focused.current) headingRef.current?.focus();
    focused.current = null;
  }, [status, headingRef]);

  if (status === "ready") return null;
  const loading = status === "loading";
  return (
    <div className="space-y-3">
      <p className="text-sm text-ink">{loading ? loadingText : failedText}</p>
      {(!loading || retried) && (
        <button
          type="button"
          className="ss-btn ss-btn-outline ss-btn-sm"
          aria-disabled={loading ? true : undefined}
          onFocus={(event) => {
            focused.current = event.currentTarget;
          }}
          onBlur={(event) => {
            // A switch to another window blurs with nowhere to go.
            if (event.relatedTarget) focused.current = null;
          }}
          onClick={() => {
            if (loading) return;
            setRetried(true);
            announcer.polite(loadingText);
            onRetry();
          }}
        >
          Try again
        </button>
      )}
    </div>
  );
}
