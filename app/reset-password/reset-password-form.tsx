"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { KeyRound } from "lucide-react";
import { PasswordField } from "@/components/password-field";
import { PasswordRules } from "@/components/password-rules";
import { RESET_LINK_EXPIRED_MESSAGE } from "@/lib/password-reset";
import {
  PASSWORD_MIN_LENGTH,
  PASSWORD_RULES,
  passwordStrengthError,
} from "@/lib/password-rules";
import { resetPassword } from "./actions";

type Status =
  | { kind: "idle" }
  | { kind: "error"; message: string; field: "new" | "confirm" | null }
  | { kind: "expired"; message: string }
  | { kind: "done"; email: string | null; othersSignedOut: boolean };

const LINK_CLASS =
  "mt-4 inline-flex min-h-11 items-center justify-center rounded-card bg-beacon px-5 text-sm font-semibold text-black transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-cyan";

/**
 * The new password form on /reset-password. It sends only the new password:
 * which account it is for is decided on the server from the emailed token
 * (app/reset-password/actions.ts).
 *
 * `canReset` is read once, when the form first appears. Saving clears the
 * cookies the page derives it from and re-renders the page, so a later false
 * must not replace the result the reader is looking at.
 */
export function ResetPasswordForm({ canReset }: { canReset: boolean }) {
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [status, setStatus] = useState<Status>(() =>
    canReset
      ? { kind: "idle" }
      : { kind: "expired", message: RESET_LINK_EXPIRED_MESSAGE },
  );
  const [pending, startTransition] = useTransition();

  const newId = useId();
  const confirmId = useId();
  const statusId = useId();
  const rulesId = useId();
  const newRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);

  // When the form is replaced by its result, focus goes to the result's
  // heading, so a keyboard or screen reader user hears what happened and is
  // not left on a button that is gone. Not on first load: a page that opens
  // on the expired message is read from the top like any other.
  const resultHeadingRef = useRef<HTMLHeadingElement>(null);
  const submittedRef = useRef(false);
  const finished = status.kind === "done" || status.kind === "expired";
  useEffect(() => {
    if (finished && submittedRef.current) resultHeadingRef.current?.focus();
  }, [finished]);

  const ruleResults = PASSWORD_RULES.map((rule) => ({
    ...rule,
    passed: rule.test(newPassword),
  }));
  const passwordsMatch =
    confirmPassword.length > 0 && newPassword === confirmPassword;

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const strengthError = passwordStrengthError(newPassword);
    if (strengthError) {
      setStatus({ kind: "error", message: strengthError, field: "new" });
      newRef.current?.focus();
      return;
    }
    if (!passwordsMatch) {
      setStatus({
        kind: "error",
        message: "The two password fields do not match.",
        field: "confirm",
      });
      confirmRef.current?.focus();
      return;
    }
    setStatus({ kind: "idle" });
    startTransition(async () => {
      let result: Awaited<ReturnType<typeof resetPassword>>;
      try {
        result = await resetPassword({ newPassword });
      } catch {
        setStatus({
          kind: "error",
          message: "We could not save your new password. Please try again.",
          field: null,
        });
        return;
      }
      submittedRef.current = true;
      if (result.ok) {
        setNewPassword("");
        setConfirmPassword("");
        setStatus({
          kind: "done",
          email: result.email,
          othersSignedOut: result.othersSignedOut,
        });
      } else if (result.expired) {
        setStatus({ kind: "expired", message: result.error });
      } else {
        // The server turned the password itself down.
        setStatus({ kind: "error", message: result.error, field: "new" });
        newRef.current?.focus();
      }
    });
  };

  if (status.kind === "expired") {
    return (
      <div>
        <h2
          ref={resultHeadingRef}
          tabIndex={-1}
          className="text-base font-semibold text-ink focus:outline-none"
        >
          This link cannot be used
        </h2>
        <p className="mt-2 text-sm text-ink">{status.message}</p>
        <p className="mt-2 text-sm text-ink-muted">
          On the sign-in page, choose &quot;Use a password instead&quot;, then
          &quot;Forgot your password?&quot;.
        </p>
        <Link href="/login" className={LINK_CLASS}>
          Go to the sign-in page
        </Link>
      </div>
    );
  }

  if (status.kind === "done") {
    return (
      <div>
        <h2
          ref={resultHeadingRef}
          tabIndex={-1}
          className="text-base font-semibold text-ink focus:outline-none"
        >
          Your password is changed
        </h2>
        <p className="mt-2 text-sm text-ink">
          {status.email ? (
            <>
              The new password is saved for{" "}
              <span className="font-semibold">{status.email}</span>, and you are
              signed in to that account.
            </>
          ) : (
            "The new password is saved, and you are signed in."
          )}
        </p>
        <p className="mt-2 text-sm text-ink-muted">
          {status.othersSignedOut
            ? "Any other device that was signed in to this account has been signed out."
            : "Other devices may still be signed in. You can sign them out from your account page."}
        </p>
        <p className="mt-2 text-sm text-ink-muted">
          If that is not your email address, sign out now and do not use this
          account.
        </p>
        {/* A full page load, not a client transition: the site header was
            rendered before this browser was signed in and has to be fetched
            again to show the account. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/my-beacon" className={LINK_CLASS}>
          Continue to My Beacon
        </a>
      </div>
    );
  }

  const errorField = status.kind === "error" ? status.field : null;
  const clearError = () => {
    if (status.kind === "error") setStatus({ kind: "idle" });
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <p className="text-sm text-ink-muted">
        Choose a new password for your account. Saving it also signs you in.
      </p>

      <div>
        <PasswordField
          id={newId}
          inputRef={newRef}
          label="New password"
          value={newPassword}
          onChange={(next) => {
            setNewPassword(next);
            clearError();
          }}
          autoComplete="new-password"
          visible={showNew}
          onToggleVisible={() => setShowNew((v) => !v)}
          describedBy={`${rulesId} ${statusId}`}
          minLength={PASSWORD_MIN_LENGTH}
          invalid={errorField === "new"}
        />
        <PasswordRules id={rulesId} rules={ruleResults} />
      </div>

      <PasswordField
        id={confirmId}
        inputRef={confirmRef}
        label="Confirm new password"
        value={confirmPassword}
        onChange={(next) => {
          setConfirmPassword(next);
          clearError();
        }}
        autoComplete="new-password"
        visible={showConfirm}
        onToggleVisible={() => setShowConfirm((v) => !v)}
        describedBy={`${confirmId}-match ${statusId}`}
        minLength={PASSWORD_MIN_LENGTH}
        invalid={errorField === "confirm"}
        trailingHint={
          confirmPassword.length > 0 ? (
            <p
              id={`${confirmId}-match`}
              className={`mt-1 text-xs ${
                passwordsMatch ? "text-signal-success" : "text-signal-danger"
              }`}
              aria-live="polite"
            >
              {passwordsMatch
                ? "Matches the new password."
                : "Doesn't match the new password yet."}
            </p>
          ) : null
        }
      />

      <button
        type="submit"
        aria-disabled={pending ? true : undefined}
        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-card bg-beacon px-5 text-sm font-semibold text-black transition-opacity hover:opacity-90 aria-disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-cyan"
      >
        <KeyRound aria-hidden="true" className="h-4 w-4" />
        {pending ? "Saving..." : "Save new password"}
      </button>

      <div id={statusId} aria-live="polite" className="min-h-[1.25rem] text-sm">
        {status.kind === "error" && (
          <p
            role="alert"
            className="rounded-card border border-signal-danger/40 bg-signal-danger/10 px-3 py-2 text-signal-danger"
          >
            {status.message}
          </p>
        )}
      </div>
    </form>
  );
}
