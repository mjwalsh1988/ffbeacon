"use client";

import { useEffect, useRef } from "react";
import { Loader2 } from "lucide-react";

export type SleeperUsernameFormProps = {
  /** Prefix for every id in the form, unique on the page (a useId value). */
  idPrefix: string;
  value: string;
  onChange: (value: string) => void;
  /** Called on submit. The browser's own submit is already cancelled. */
  onSubmit: () => void;
  /** This form's lookup is running: the button shows a spinner and "Finding". */
  pending: boolean;
  /** Anything else running that should hold the button. */
  busy?: boolean;
  error: string | null;
  submitLabel?: string;
  /** The season select, left out by a tool that has no season to choose. */
  season?: {
    value: string;
    options: string[];
    onChange: (value: string) => void;
  };
};

/**
 * The username lookup form a tool hands to SleeperHandleGate. It never saves.
 * Controlled and presentational: the caller owns the state and runs the lookup.
 */
export function SleeperUsernameForm({
  idPrefix,
  value,
  onChange,
  onSubmit,
  pending,
  busy = pending,
  error,
  submitLabel = "Find my leagues",
  season,
}: SleeperUsernameFormProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const submitted = useRef(false);

  // A failed lookup leaves the reader on the box to correct, unless they have
  // moved on while it ran. Only an error their own submit caused does this.
  useEffect(() => {
    if (!error || !submitted.current) return;
    submitted.current = false;
    const focused = document.activeElement;
    if (focused && focused !== document.body && !formRef.current?.contains(focused)) return;
    document.getElementById(`${idPrefix}-username`)?.focus();
  }, [error, idPrefix]);

  return (
    <form
      ref={formRef}
      onSubmit={(event) => {
        event.preventDefault();
        if (busy) return;
        submitted.current = true;
        onSubmit();
      }}
      className={
        season
          ? "grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end"
          : "grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end"
      }
    >
      <div>
        <label htmlFor={`${idPrefix}-username`} className="ss-field-label">
          Sleeper username
        </label>
        <input
          id={`${idPrefix}-username`}
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={error ? `${idPrefix}-connect-error` : undefined}
          aria-invalid={error ? true : undefined}
          className="ss-field"
        />
      </div>
      {/* The season lives with the form wherever the form is: inline for a
          reader who is typing a handle, and inside the card's disclosure for
          one who is not, because the auto-run has already answered for the
          current season. */}
      {season && (
        <div>
          <label htmlFor={`${idPrefix}-season`} className="ss-field-label">
            Season
          </label>
          <select
            id={`${idPrefix}-season`}
            value={season.value}
            onChange={(e) => season.onChange(e.target.value)}
            className="ss-field sm:w-28"
          >
            {season.options.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      )}
      <button
        type="submit"
        // aria-disabled while busy: a disabled button drops focus to the page.
        disabled={!busy && value.trim().length === 0}
        aria-disabled={busy || undefined}
        className="ss-btn ss-btn-violet"
      >
        {pending && (
          <Loader2
            aria-hidden="true"
            className="h-4 w-4 animate-spin motion-reduce:animate-none"
          />
        )}
        {pending ? "Finding" : submitLabel}
      </button>

      {error && (
        <p
          id={`${idPrefix}-connect-error`}
          role="alert"
          className="text-sm text-signal-danger sm:col-span-3"
        >
          {error}
        </p>
      )}
    </form>
  );
}
