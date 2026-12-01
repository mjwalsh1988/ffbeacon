"use client";

import { useId, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { KeyRound } from "lucide-react";
import { PasswordField } from "@/components/password-field";
import { PasswordRules } from "@/components/password-rules";
import { PASSWORD_MIN_LENGTH, PASSWORD_RULES } from "@/lib/password-rules";
import { changePassword } from "./actions";

type Status =
  | { kind: "idle" }
  | { kind: "error"; message: string }
  | { kind: "success"; message: string };

/**
 * Two-mode password form:
 *  - `hasPassword=true` , confirm-then-update flow with a current-password
 *                          check (the server action verifies it, and
 *                          Supabase Auth checks it again on the update).
 *  - `hasPassword=false`, single new-password field for users who only
 *                          have OAuth identities and want to add a password
 *                          fallback.
 *
 * Each input has a visibility toggle, and the new-password field shows a
 * live checklist of strength rules. Submission is gated on all rules
 * passing and both new-password fields matching.
 */
export function PasswordForm({ hasPassword }: { hasPassword: boolean }) {
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [pending, startTransition] = useTransition();

  const currentId = useId();
  const newId = useId();
  const confirmId = useId();
  const statusId = useId();
  const rulesId = useId();

  // Recompute rule results on every keystroke. Cheap (5 regex tests) so no
  // memo is strictly needed, but the useMemo keeps the reference stable
  // for downstream effects/comparisons.
  const ruleResults = useMemo(
    () =>
      PASSWORD_RULES.map((rule) => ({
        ...rule,
        passed: rule.test(newPassword),
      })),
    [newPassword],
  );
  const allRulesPassed = ruleResults.every((r) => r.passed);
  const passwordsMatch =
    confirmPassword.length > 0 && newPassword === confirmPassword;
  // Submit is blocked until the new password is strong AND the confirm
  // field matches AND (when applicable) the current password is provided.
  const canSubmit =
    !pending &&
    allRulesPassed &&
    passwordsMatch &&
    (!hasPassword || currentPassword.length > 0);

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setStatus({ kind: "idle" });

    if (!allRulesPassed) {
      setStatus({
        kind: "error",
        message: "Password doesn't meet all the requirements below.",
      });
      return;
    }
    if (!passwordsMatch) {
      setStatus({
        kind: "error",
        message: "The two new password fields don't match.",
      });
      return;
    }

    startTransition(async () => {
      // The `changePassword` server action re-verifies the current password
      // itself (re-deriving hasPassword server-side rather than trusting this
      // form's prop), so a live session cookie alone can never hijack the
      // account permanently.
      const result = await changePassword({ currentPassword, newPassword });
      if (!result.ok) {
        setStatus({ kind: "error", message: result.error });
        return;
      }

      setStatus({
        kind: "success",
        message: hasPassword
          ? "Password updated."
          : "Password set. You can now sign in with email + password.",
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setShowCurrent(false);
      setShowNew(false);
      setShowConfirm(false);
      router.refresh();
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {hasPassword && (
        <PasswordField
          id={currentId}
          label="Current password"
          value={currentPassword}
          onChange={setCurrentPassword}
          autoComplete="current-password"
          visible={showCurrent}
          onToggleVisible={() => setShowCurrent((v) => !v)}
          describedBy={statusId}
        />
      )}

      <div>
        <PasswordField
          id={newId}
          label={hasPassword ? "New password" : "Set a password"}
          value={newPassword}
          onChange={setNewPassword}
          autoComplete="new-password"
          visible={showNew}
          onToggleVisible={() => setShowNew((v) => !v)}
          describedBy={`${rulesId} ${statusId}`}
          minLength={PASSWORD_MIN_LENGTH}
        />
        <PasswordRules id={rulesId} rules={ruleResults} />
      </div>

      <PasswordField
        id={confirmId}
        label="Confirm new password"
        value={confirmPassword}
        onChange={setConfirmPassword}
        autoComplete="new-password"
        visible={showConfirm}
        onToggleVisible={() => setShowConfirm((v) => !v)}
        describedBy={`${confirmId}-match ${statusId}`}
        minLength={PASSWORD_MIN_LENGTH}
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
        disabled={!canSubmit}
        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-card bg-beacon px-5 text-sm font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-cyan"
      >
        <KeyRound aria-hidden="true" className="h-4 w-4" />
        {pending
          ? hasPassword
            ? "Updating..."
            : "Saving..."
          : hasPassword
            ? "Update password"
            : "Set password"}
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
            className="rounded-card border border-signal-danger/40 bg-signal-danger/10 px-3 py-2 text-signal-danger"
          >
            {status.message}
          </p>
        )}
        {status.kind === "success" && (
          <p className="rounded-card border border-signal-success/40 bg-signal-success/10 px-3 py-2 text-signal-success">
            {status.message}
          </p>
        )}
      </div>
    </form>
  );
}
