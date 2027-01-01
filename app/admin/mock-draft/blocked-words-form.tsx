"use client";

import { SaveResult, type SaveOutcome } from "./save-result";

export const BLOCKED_WORDS_ID = "mock-setting-blockedWords";
export const BLOCKED_WORDS_HEADING_ID = "mock-blocked-words-heading";

export function BlockedWordsForm({
  text,
  onChange,
  onSave,
  pending,
  error,
  outcome,
}: {
  text: string;
  onChange: (text: string) => void;
  onSave: () => void;
  pending: boolean;
  error?: string;
  outcome: SaveOutcome | null;
}) {
  return (
    <form
      className="border-t border-line pt-6"
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
    >
      <h2
        id={BLOCKED_WORDS_HEADING_ID}
        tabIndex={-1}
        className="ss-display scroll-mt-20 text-[28px] sm:text-[32px] xl:float-left xl:w-56"
      >
        Blocked words
      </h2>
      <div className="xl:ml-64">
        <label htmlFor={BLOCKED_WORDS_ID} className="mt-4 block xl:mt-0 text-sm font-medium text-ink">
          Blocked words
        </label>
        <textarea
          id={BLOCKED_WORDS_ID}
          rows={12}
          value={text}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={
            error ? `${BLOCKED_WORDS_ID}-error ${BLOCKED_WORDS_ID}-help` : `${BLOCKED_WORDS_ID}-help`
          }
          className="ss-field mt-1 w-full max-w-2xl"
        />
        {error && (
          <p id={`${BLOCKED_WORDS_ID}-error`} className="mt-1 text-sm font-bold text-flare-ink">
            {error}
          </p>
        )}
        <p id={`${BLOCKED_WORDS_ID}-help`} className="mt-1 text-xs text-ink-subtle">
          One word or phrase per line. Capital letters do not matter. A word is also blocked inside a
          longer word, so a short one can stop ordinary words.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="submit" aria-disabled={pending} className="ss-btn ss-btn-sm min-h-11">
            Save words
          </button>
          <SaveResult outcome={outcome} />
        </div>
      </div>
    </form>
  );
}
