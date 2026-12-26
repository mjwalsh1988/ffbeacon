"use client";

/**
 * Three small surfaces that finish the room.
 *
 * PassedOnPanel   what each of your picks cost you against the board.
 * RecapBox        a plain-text summary sized for the league chat.
 * RoomSummary     a keyboard-triggered spoken summary of the current state.
 *
 * The last one is the one that matters most here. A drafter looking at the board
 * gets "who is up, how long do I have, what should I take" in one glance. Read
 * aloud, that is four panels and a lot of tabbing, at the exact moment there is
 * least time to spare. This puts the same answer one key away.
 */

import { useEffect, useRef, useState } from "react";
import { Check, ClipboardCopy, Volume2 } from "lucide-react";
import type { PassedOn } from "@/lib/on-the-clock/draft-recap";

/** Why the list may be empty. Only "ready" means every pick was compared. */
export type PassedOnStatus = "loading" | "no-values" | "no-picks" | "unpriced" | "ready";

const PASSED_ON_WAITING: Record<Exclude<PassedOnStatus, "ready">, string> = {
  loading: "Loading FF Beacon values.",
  "no-values": "FF Beacon values are not loaded, so your picks cannot be compared.",
  "no-picks": "You have not made a pick yet, so there is nothing to compare.",
  unpriced: "None of your picks has an FF Beacon value, so there is nothing to compare.",
};

export function PassedOnPanel({
  entries,
  status,
}: {
  entries: PassedOn[];
  status: PassedOnStatus;
}) {
  if (status !== "ready" || entries.length === 0) {
    return (
      <p className="border-t border-line py-3 text-base text-ink-muted">
        {status === "ready"
          ? "At every one of your picks with an FF Beacon value, you took the most valuable player on the board."
          : PASSED_ON_WAITING[status]}
      </p>
    );
  }
  return (
    <div
      tabIndex={0}
      role="region"
      aria-label="What your picks cost you, scrollable"
      className="ss-scroll overflow-x-auto"
    >
      <table className="ss-table w-max min-w-full sm:w-full">
        <caption className="sr-only">
          Your picks where a more valuable player was still available, largest gap first.
        </caption>
        <thead>
          <tr>
            <th scope="col">
              Pick
            </th>
            <th scope="col">
              You took
            </th>
            <th scope="col">
              Best on the board
            </th>
            <th scope="col" className="text-right">
              Gap
            </th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => (
            <tr key={e.pickNo}>
              <th scope="row" className="ss-fig font-normal text-ink-muted">
                #{e.pickNo}
              </th>
              <td className="text-ink">
                {e.tookName}
                <span className="ss-fig ml-1.5 text-xs text-ink-subtle">
                  {e.tookValue.toLocaleString()}
                </span>
              </td>
              <td className="text-ink">
                {e.bestName}
                <span className="ss-fig ml-1.5 text-xs text-ink-subtle">
                  {e.bestValue.toLocaleString()}
                </span>
              </td>
              <td className="ss-fig text-right text-ink">
                {e.gap.toLocaleString()}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function RecapBox({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      // Clipboard access can be refused. The textarea below is the fallback,
      // and it is always there, so there is nothing to recover from.
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void copy()}
          className="ss-btn ss-btn-outline ss-btn-sm"
        >
          {copied ? (
            <Check aria-hidden="true" className="h-4 w-4 text-ink" />
          ) : (
            <ClipboardCopy aria-hidden="true" className="h-4 w-4" />
          )}
          Copy recap
        </button>
        <p role="status" aria-live="polite" className="text-sm text-ink-muted">
          {copied ? "Recap copied to your clipboard." : ""}
        </p>
      </div>
      <label htmlFor="otc-recap-text" className="sr-only">
        Draft recap text
      </label>
      <textarea
        id="otc-recap-text"
        readOnly
        value={text}
        rows={Math.min(16, text.split("\n").length + 1)}
        className="ss-field ss-fig py-3 text-sm"
      />
    </div>
  );
}

/**
 * Read the room.
 *
 * Shift plus R fills a polite live region with the state of the draft right now.
 * The shortcut is scoped to the document but ignores every text field, so typing
 * an R into the player search never fires it, and the button beside it does the
 * same thing for anyone who would rather not learn a shortcut.
 */
export function RoomSummary({ build }: { build: () => string }) {
  const [text, setText] = useState("");
  const buildRef = useRef(build);
  buildRef.current = build;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.shiftKey || e.key.toLowerCase() !== "r") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) {
        return;
      }
      e.preventDefault();
      // Clearing first guarantees the region re-announces even when the text is
      // identical to last time, which it often is two picks in a row.
      setText("");
      window.setTimeout(() => setText(buildRef.current()), 60);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => {
          setText("");
          window.setTimeout(() => setText(buildRef.current()), 60);
        }}
        className="ss-btn ss-btn-outline ss-btn-sm"
      >
        <Volume2 aria-hidden="true" className="h-3.5 w-3.5" />
        Read the room
      </button>
      <span className="text-sm text-ink-subtle">or press Shift and R</span>
      <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {text}
      </p>
    </div>
  );
}
