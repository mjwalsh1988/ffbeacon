"use client";

import { useId, useState, useTransition } from "react";
import { Mail } from "lucide-react";
import { updateEmail } from "./actions";
import { answerOr, LOST_EMAIL } from "@/lib/lost-connection";

type Status =
  | { kind: "idle" }
  | { kind: "error"; message: string }
  | { kind: "sent"; email: string };

/**
 * Email change form. Supabase doesn't perform the swap immediately,
 * it sends a confirmation link to BOTH the old and new addresses, and
 * the change only takes effect after the user clicks both links.
 * We reflect that in the success message so users aren't confused when
 * the displayed email doesn't change instantly. The write goes through the
 * `updateEmail` server action, which re-derives the caller from the
 * request-scoped session client.
 */
export function EmailForm({ currentEmail }: { currentEmail: string | null }) {
  const [email, setEmail] = useState(currentEmail ?? "");
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [pending, startTransition] = useTransition();

  const emailId = useId();
  const statusId = useId();

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleaned = email.trim().toLowerCase();
    if (!cleaned || cleaned === (currentEmail ?? "").toLowerCase()) return;
    setStatus({ kind: "idle" });

    startTransition(async () => {
      const result = await answerOr(() => updateEmail(cleaned), LOST_EMAIL);
      if (!result.ok) {
        setStatus({ kind: "error", message: result.error });
      } else {
        setStatus({ kind: "sent", email: cleaned });
      }
    });
  };

  const disabled =
    pending ||
    !email.trim() ||
    email.trim().toLowerCase() === (currentEmail ?? "").toLowerCase();

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <div>
        <label htmlFor={emailId} className="ss-field-label">
          Email address
        </label>
        <input
          id={emailId}
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-describedby={`${emailId}-hint ${statusId}`}
          className="ss-field"
        />
        <p id={`${emailId}-hint`} className="mt-1 text-xs text-ink-subtle">
          Changing your email sends a confirmation link to both the old and
          new addresses. The change only takes effect once both are confirmed.
        </p>
      </div>

      <button
        type="submit"
        disabled={disabled}
        className="ss-btn"
      >
        <Mail aria-hidden="true" className="h-4 w-4" />
        {pending ? "Sending confirmation..." : "Update email"}
      </button>

      <div
        id={statusId}
        aria-live="polite"
        role="status"
        className="min-h-[1.25rem] text-sm"
      >
        {status.kind === "error" && (
          <p
            role="alert"
            className="border-l-2 border-flare-ink pl-3 font-semibold text-signal-danger"
          >
            {status.message}
          </p>
        )}
        {status.kind === "sent" && (
          <p className="border-l-2 border-line pl-3 font-semibold text-ink">
            Confirmation sent to{" "}
            <span className="font-semibold break-all">{status.email}</span> and
            your current address. Click both links to finish the switch.
          </p>
        )}
      </div>
    </form>
  );
}
