"use client";

/**
 * The one-field entry to a Manager Pulse report.
 *
 * Validates the handle shape CLIENT-SIDE before navigating, so a bad handle
 * (spaces, punctuation, an empty field) never costs a round trip to
 * `/tools/manager-pulse/[handle]`, which re-validates and resolves against
 * Sleeper server-side regardless (isValidSleeperHandle is the same function
 * either place runs it, from lib/manager-pulse/discover.ts).
 *
 * Lowercased before validating and before it goes in the URL: Sleeper handles
 * are case-insensitive to the person typing them, but the grammar this checks
 * against (HANDLE_PATTERN) is lowercase-only by design (see the comment on
 * isValidSleeperHandle), so this is the one place that has to be forgiving
 * about case.
 */

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { isValidSleeperHandle } from "@/lib/manager-pulse/handle";
import { trackEvent } from "@/lib/analytics";

export function ManagerSearchForm({ defaultHandle = "" }: { defaultHandle?: string }) {
  const router = useRouter();
  const [value, setValue] = useState(defaultHandle);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const errorId = useId();
  const helpId = useId();

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const handle = value.trim().toLowerCase();

    if (!handle) {
      setError("Enter a Sleeper handle.");
      return;
    }
    if (!isValidSleeperHandle(handle)) {
      setError(
        "That doesn't look like a Sleeper handle. Use letters, numbers, and underscores only, up to 32 characters.",
      );
      return;
    }

    setError(null);
    trackEvent("tool_use", { tool: "manager_pulse" });
    startTransition(() => {
      router.push(`/tools/manager-pulse/${encodeURIComponent(handle)}`);
    });
  };

  return (
    <form
      onSubmit={submit}
      noValidate
      className="ss-form-box"
    >
      <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
        <div>
          <label htmlFor="manager-handle" className="ss-field-label">
            Sleeper handle
          </label>
          <input
            id="manager-handle"
            name="handle"
            autoComplete="off"
            required
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              if (error) setError(null);
            }}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${errorId} ${helpId}` : helpId}
            placeholder="their-sleeper-handle"
            className="ss-field"
          />
        </div>
        <div className="sm:self-end">
          <button
            type="submit"
            disabled={pending}
            className="ss-btn ss-btn-violet w-full sm:w-auto"
          >
            <Search aria-hidden="true" className="h-3.5 w-3.5" />
            {pending ? "Looking up..." : "Look up manager"}
          </button>
        </div>
      </div>

      {error && (
        <p id={errorId} role="alert" className="mt-3 text-sm font-medium text-flare-ink">
          {error}
        </p>
      )}
      <p id={helpId} className="mt-3 text-sm text-ink-muted">
        We read their public Sleeper history directly. Nothing changes on
        their account, and looking them up does not notify them.
      </p>
    </form>
  );
}
