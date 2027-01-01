"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Save } from "lucide-react";
import { saveProfile } from "./actions";
import { answerOr, LOST_SAVE } from "@/lib/lost-connection";

const MAX_NAME = 80;
const MAX_BIO = 2000;

/**
 * Edit-profile form. Display name is written to the auth user (user_metadata),
 * the name and bio to the owner's user_preferences row, both gated by the
 * owner-only RLS policies on that table.
 *
 * The Sleeper account is not here. It has its own section on this page, because
 * saving one has rules of its own (components/sleeper-handle/account-manager.tsx).
 */
export function ProfileForm({
  initialFirstName,
  initialLastName,
  initialDisplayName,
  initialBio,
  mockDrafts = false,
}: {
  initialFirstName: string;
  initialLastName: string;
  initialDisplayName: string;
  initialBio: string;
  /** The mock draft switch. A room shows the bio to the people in it. */
  mockDrafts?: boolean;
}) {
  const router = useRouter();
  const [firstName, setFirstName] = useState(initialFirstName);
  const [lastName, setLastName] = useState(initialLastName);
  const [displayName, setDisplayName] = useState(initialDisplayName);
  const [bio, setBio] = useState(initialBio);
  const [status, setStatus] = useState<
    | { kind: "idle" | "saved" }
    | { kind: "error"; message: string }
  >({ kind: "idle" });
  const [pending, startTransition] = useTransition();

  const firstId = useId();
  const lastId = useId();
  const displayId = useId();
  const bioId = useId();
  const statusId = useId();

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setStatus({ kind: "idle" });
    startTransition(async () => {
      const profileResult = await answerOr(
        () => saveProfile({ firstName, lastName, displayName, bio }),
        LOST_SAVE,
      );
      if (!profileResult.ok) {
        setStatus({ kind: "error", message: profileResult.error });
        return;
      }

      setStatus({ kind: "saved" });
      router.refresh();
    });
  };

  return (
    <form
      onSubmit={submit}
      className="ss-section space-y-6"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id={firstId}
          label="First name"
          value={firstName}
          onChange={setFirstName}
          maxLength={MAX_NAME}
          autoComplete="given-name"
          hint="Shown on game leaderboards if you have no display name."
        />
        <Field
          id={lastId}
          label="Last name"
          value={lastName}
          onChange={setLastName}
          maxLength={MAX_NAME}
          autoComplete="family-name"
          hint="Only its first letter is shown, after your first name, on game leaderboards if you have no display name."
        />
      </div>

      <Field
        id={displayId}
        label="Display name"
        value={displayName}
        onChange={setDisplayName}
        maxLength={MAX_NAME}
        autoComplete="nickname"
        hint="Shown publicly, including on game leaderboards. This updates the display name on your account."
      />

      <div>
        <label htmlFor={bioId} className="ss-field-label">
          Bio
        </label>
        <textarea
          id={bioId}
          value={bio}
          onChange={(event) => setBio(event.target.value)}
          maxLength={MAX_BIO}
          rows={4}
          placeholder="A sentence or two about you and how you play."
          aria-describedby={mockDrafts ? `${bioId}-hint` : undefined}
          className="ss-field resize-y"
        />
        {mockDrafts && (
          <p id={`${bioId}-hint`} className="mt-1 text-sm text-ink-subtle">
            People in a mock draft room with you can see your bio.
          </p>
        )}
        <p className="mt-1 text-sm text-ink-subtle">
          {bio.trim().length}/{MAX_BIO} characters.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={pending}
          className="ss-btn"
        >
          <Save aria-hidden="true" className="h-4 w-4" />
          {pending ? "Saving..." : "Save profile"}
        </button>
        <div
          id={statusId}
          aria-live="polite"
          role="status"
          className="min-h-[1.25rem] text-sm"
        >
          {status.kind === "saved" && (
            <p className="text-signal-success">Profile saved.</p>
          )}
          {status.kind === "error" && (
            <p role="alert" className="text-signal-danger">
              {status.message}
            </p>
          )}
        </div>
      </div>
    </form>
  );
}

function Field({
  id,
  label,
  value,
  onChange,
  maxLength,
  autoComplete,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  autoComplete: string;
  hint?: string;
}) {
  const hintId = `${id}-hint`;
  return (
    <div>
      <label htmlFor={id} className="ss-field-label">
        {label}
      </label>
      <input
        id={id}
        value={value}
        maxLength={maxLength}
        autoComplete={autoComplete}
        aria-describedby={hint ? hintId : undefined}
        onChange={(event) => onChange(event.target.value)}
        className="ss-field"
      />
      {hint && (
        <p id={hintId} className="mt-1 text-sm text-ink-subtle">
          {hint}
        </p>
      )}
    </div>
  );
}
