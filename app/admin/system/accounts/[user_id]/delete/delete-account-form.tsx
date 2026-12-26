"use client";

/**
 * The confirmation step of an account deletion. The admin types the account's own
 * email address, and the server compares it with the account again. The result
 * takes the place of the form and receives focus, because the button that had
 * focus is gone.
 *
 * An open donation dispute nobody can be matched to is shown as a warning, and the
 * admin has to check a box to say it is not this member's. The server asks again.
 */

import Link from "next/link";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { deleteAccountAction } from "../../delete-actions";

export function DeleteAccountForm({
  userId,
  confirmation,
  confirmWith,
  finishing = false,
  disputes = [],
}: {
  userId: string;
  /** The exact text to type. */
  confirmation: string;
  confirmWith: "email address" | "account id";
  /** The account is already gone and only the last check is left to run. */
  finishing?: boolean;
  /** Open donation disputes that match no account, each with its amount and date. */
  disputes?: { id: string; text: string }[];
}) {
  const id = useId();
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [checked, setChecked] = useState(false);
  const [boxError, setBoxError] = useState("");
  const [done, setDone] = useState<{ failedStep: string | null } | null>(null);
  const [pending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLInputElement>(null);
  const doneRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (done) doneRef.current?.focus();
  }, [done]);

  const fail = (message: string) => {
    setError(message);
    inputRef.current?.focus();
  };

  const submit = () => {
    if (pending) return;
    setError("");
    setBoxError("");
    if (disputes.length > 0 && !checked) {
      setBoxError("Check this box first. Nothing was deleted.");
      boxRef.current?.focus();
      return;
    }
    if (typed.trim().toLowerCase() !== confirmation.toLowerCase()) {
      fail(`Type the ${confirmWith} exactly as it is shown.`);
      return;
    }
    startTransition(async () => {
      try {
        const result = await deleteAccountAction({
          userId,
          confirmation: typed,
          checkedDonations: checked ? disputes.map((dispute) => dispute.id) : [],
        });
        if (result.ok) setDone({ failedStep: result.failedStep });
        else fail(result.error);
      } catch {
        fail("The request did not finish. Reload this page to see whether the account is still here.");
      }
    });
  };

  if (done) {
    return (
      <div className="space-y-3">
        <p ref={doneRef} tabIndex={-1} className="text-base text-ink">
          {`The account ${confirmation} is deleted.`}
          {done.failedStep
            ? ` A last check for data written while it was being deleted did not finish. The step that failed: ${done.failedStep}. The account id is ${userId}. Reload this page to run the check again.`
            : ""}
        </p>
        <Link
          href="/admin/system/accounts"
          className="inline-flex min-h-11 items-center underline underline-offset-4"
        >
          Back to accounts
        </Link>
      </div>
    );
  }

  return (
    <form
      noValidate
      className="max-w-xl space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {disputes.length > 0 && (
        <div className="space-y-2 border-t border-line pt-4 text-sm">
          <div id={`${id}-disputes`} role="alert" className="space-y-2 text-ink">
            <p className="font-semibold text-signal-danger">
              {disputes.length === 1
                ? "Warning: an open donation dispute cannot be matched to any account."
                : `Warning: ${disputes.length} open donation disputes cannot be matched to any account.`}
            </p>
            <ul className="list-disc space-y-1 pl-5">
              {disputes.map((dispute) => (
                <li key={dispute.id}>{dispute.text}</li>
              ))}
            </ul>
            <p>
              Stripe has no email address to match, so this member may be the donor. Open the Stripe
              dashboard, look under Disputes, and check who made the donation.
            </p>
          </div>
          <label
            htmlFor={`${id}-box`}
            className="flex min-h-11 cursor-pointer items-center gap-2.5 font-semibold text-ink"
          >
            <input
              ref={boxRef}
              id={`${id}-box`}
              type="checkbox"
              checked={checked}
              onChange={(event) => setChecked(event.target.checked)}
              aria-describedby={boxError ? `${id}-disputes ${id}-box-error` : `${id}-disputes`}
              aria-invalid={boxError ? true : undefined}
              className="h-5 w-5 shrink-0 accent-violet"
            />
            {disputes.length === 1
              ? "I have checked this dispute, and it does not belong to this member"
              : "I have checked these disputes, and none of them belongs to this member"}
          </label>
          <p id={`${id}-box-error`} role="alert" className="min-h-[1.25rem] text-signal-danger">
            {boxError}
          </p>
        </div>
      )}
      <div>
        <label htmlFor={id} className="ss-field-label">
          {`Type the ${confirmWith} to confirm`}
        </label>
        <p id={`${id}-help`} className="mb-2 text-sm text-ink-muted">
          <span className="break-all font-mono">{confirmation}</span>
        </p>
        <input
          ref={inputRef}
          id={id}
          type="text"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          aria-describedby={error ? `${id}-help ${id}-error` : `${id}-help`}
          aria-invalid={error ? true : undefined}
          className="ss-field"
        />
        <p id={`${id}-error`} role="alert" className="mt-1 min-h-[1.25rem] text-sm text-signal-danger">
          {error}
        </p>
      </div>
      {/* aria-disabled, not disabled: a disabled button that holds focus loses it. */}
      <button type="submit" aria-disabled={pending} className="ss-btn ss-btn-flare">
        {pending
          ? finishing
            ? "Checking..."
            : "Deleting..."
          : finishing
            ? "Run the last check again"
            : "Delete this account for good"}
      </button>
      <p role="status" className="sr-only">
        {pending ? (finishing ? "Running the last check." : "Deleting the account.") : ""}
      </p>
    </form>
  );
}
