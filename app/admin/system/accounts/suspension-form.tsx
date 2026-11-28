"use client";

/**
 * Suspend one account from league pages, or lift the suspension.
 *
 * One small form per account row. The reason input has a real label that
 * names the account, so a screen reader moving between forms hears which
 * account each one acts on. The result is announced through a polite live
 * region. Every control is at least 44 px tall with a visible focus ring.
 */

import { useId, useRef, useState, useTransition } from "react";
import { setLeagueAccessSuspensionAction } from "./actions";

const inputCls =
  "mt-1 min-h-11 w-full min-w-40 rounded-card border border-line bg-base px-3 text-sm text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-cyan";
const buttonCls =
  "inline-flex min-h-11 items-center rounded-card border border-line px-4 text-sm font-semibold text-ink transition-colors hover:border-brand-cyan hover:text-brand-cyan focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-cyan disabled:opacity-60";

export function SuspensionForm({
  userId,
  accountName,
  suspended,
  reasonMaxChars,
}: {
  userId: string;
  /** The email address, or the account id when there is no address. */
  accountName: string;
  suspended: boolean;
  reasonMaxChars: number;
}) {
  const [reason, setReason] = useState("");
  const [status, setStatus] = useState("");
  const [pending, startTransition] = useTransition();
  const reasonId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);

  const submit = () => {
    if (pending) return;
    setStatus("");
    startTransition(async () => {
      try {
        const result = await setLeagueAccessSuspensionAction({
          userId,
          suspend: !suspended,
          reason,
        });
        if (!result.ok) {
          setStatus(`Could not save. ${result.error}`);
          return;
        }
        setReason("");
        // The reason field unmounts once the row reads as suspended. Without
        // this a keyboard or screen reader user who pressed Enter in it is
        // dropped at the top of the document.
        buttonRef.current?.focus();
        setStatus(
          suspended
            ? `Suspension lifted for ${accountName}. League pages open again within a minute.`
            : `${accountName} is suspended from league pages. It takes effect within a minute.`,
        );
      } catch {
        setStatus("Could not save. Try again.");
      }
    });
  };

  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {!suspended && (
        <div>
          <label htmlFor={reasonId} className="block text-xs font-medium text-ink-muted">
            Reason for suspending <span className="break-all">{accountName}</span>
          </label>
          <input
            id={reasonId}
            type="text"
            autoComplete="off"
            maxLength={reasonMaxChars}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className={inputCls}
          />
        </div>
      )}
      <button
        ref={buttonRef}
        type="submit"
        // aria-disabled, not disabled: a disabled button that holds focus
        // loses it in some browsers. submit() ignores a press while pending.
        aria-disabled={pending}
        className={buttonCls}
      >
        {pending ? (
          "Saving..."
        ) : suspended ? (
          <>
            Lift suspension<span className="sr-only"> for {accountName}</span>
          </>
        ) : (
          <>
            Suspend<span className="sr-only"> {accountName} from league pages</span>
          </>
        )}
      </button>
      <p role="status" aria-live="polite" className="text-xs text-ink-muted">
        {status}
      </p>
    </form>
  );
}
