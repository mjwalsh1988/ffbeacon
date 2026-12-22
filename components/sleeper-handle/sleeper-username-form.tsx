"use client";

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
  /** The season select, left out by a tool that has no season to choose. */
  season?: {
    value: string;
    options: string[];
    onChange: (value: string) => void;
  };
  /**
   * The "save this handle" checkbox. Signed-in readers only: a guest has
   * nowhere to save it, so pass null.
   */
  saveHandle: { checked: boolean; onChange: (checked: boolean) => void } | null;
};

/**
 * The Sleeper username form a tool hands to SleeperHandleGate. Controlled and
 * presentational: the caller owns the state and runs the lookup.
 */
export function SleeperUsernameForm({
  idPrefix,
  value,
  onChange,
  onSubmit,
  pending,
  busy = pending,
  error,
  season,
  saveHandle,
}: SleeperUsernameFormProps) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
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
        disabled={busy || value.trim().length === 0}
        className="ss-btn ss-btn-violet"
      >
        {pending && (
          <Loader2
            aria-hidden="true"
            className="h-4 w-4 animate-spin motion-reduce:animate-none"
          />
        )}
        {pending ? "Finding" : "Find my leagues"}
      </button>

      {/* Signed-in readers only: there is nowhere to save it otherwise, and the
          guest notice under this form asks them to make an account instead. */}
      {saveHandle && (
        <div className="flex min-h-11 items-center gap-2 sm:col-span-3">
          <input
            id={`${idPrefix}-save-handle`}
            type="checkbox"
            checked={saveHandle.checked}
            onChange={(e) => saveHandle.onChange(e.target.checked)}
            className="h-5 w-5 accent-violet"
          />
          <label
            htmlFor={`${idPrefix}-save-handle`}
            className="flex min-h-11 cursor-pointer items-center text-base text-ink-muted"
          >
            Save this as my Sleeper username
          </label>
        </div>
      )}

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
