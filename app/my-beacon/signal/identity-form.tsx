"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Save } from "lucide-react";
import { saveIdentity } from "./actions";
import { DISPLAY_NAME_MAX, HEADLINE_MAX, BIO_MAX } from "@/lib/signal";

/**
 * Identity editor for a Signal: public display name, headline, and bio. Writes
 * through the saveIdentity server action (owner-only RLS). Status is announced
 * for screen readers via a polite live region, errors via role="alert".
 */
export function IdentityForm({
  initialDisplayName,
  initialHeadline,
  initialBio,
}: {
  initialDisplayName: string;
  initialHeadline: string;
  initialBio: string;
}) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState(initialDisplayName);
  const [headline, setHeadline] = useState(initialHeadline);
  const [bio, setBio] = useState(initialBio);
  const [status, setStatus] = useState<
    { kind: "idle" | "saved" } | { kind: "error"; message: string }
  >({ kind: "idle" });
  const [pending, startTransition] = useTransition();

  const nameId = useId();
  const headlineId = useId();
  const bioId = useId();
  const bioHintId = useId();

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setStatus({ kind: "idle" });
    startTransition(async () => {
      const res = await saveIdentity({ displayName, headline, bio });
      if (res.ok) {
        setStatus({ kind: "saved" });
        router.refresh();
      } else {
        setStatus({ kind: "error", message: res.error });
      }
    });
  };

  return (
    <form onSubmit={submit} className="space-y-6 border-t-[3px] border-line pt-5">
      <div>
        <label htmlFor={nameId} className="ss-field-label">
          Display name
        </label>
        <input
          id={nameId}
          value={displayName}
          maxLength={DISPLAY_NAME_MAX}
          autoComplete="nickname"
          onChange={(e) => setDisplayName(e.target.value)}
          className="ss-field"
        />
      </div>

      <div>
        <label htmlFor={headlineId} className="ss-field-label">
          Headline
        </label>
        <input
          id={headlineId}
          value={headline}
          maxLength={HEADLINE_MAX}
          onChange={(e) => setHeadline(e.target.value)}
          placeholder="Dynasty rebuilder. Best ball degenerate. Stats first."
          className="ss-field"
        />
      </div>

      <div>
        <label htmlFor={bioId} className="ss-field-label">
          Bio
        </label>
        <textarea
          id={bioId}
          value={bio}
          maxLength={BIO_MAX}
          rows={4}
          aria-describedby={bioHintId}
          onChange={(e) => setBio(e.target.value)}
          placeholder="A few sentences about you and how you play."
          className="ss-field resize-y"
        />
        <p id={bioHintId} className="ss-fig mt-1 text-sm text-ink-subtle">
          {bio.trim().length}/{BIO_MAX} characters.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={pending}
          className="ss-btn"
        >
          <Save aria-hidden="true" className="h-4 w-4" />
          {pending ? "Saving..." : "Save details"}
        </button>
        <div aria-live="polite" role="status" className="min-h-[1.25rem] text-sm">
          {status.kind === "saved" && <p className="text-ink font-semibold">Details saved.</p>}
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
