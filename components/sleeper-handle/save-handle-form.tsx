"use client";

import Link from "next/link";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import { saveSleeperHandle } from "@/app/actions/sleeper-handle";
import {
  INVALID_HANDLE_MESSAGE,
  normalizeSleeperHandle,
} from "@/lib/sleeper-handle/validate";
import type {
  SavedSleeperHandle,
  SleeperSaveLimit,
} from "@/lib/sleeper-handle/types";
import {
  ChangeAccountDialog,
  type PendingChange,
} from "./change-account-dialog";
import {
  LOOKUP_STAYS_OPEN,
  OWN_ACCOUNT_RULE,
  limitSentence,
  savedMessage,
} from "./save-rules-copy";
import { markFocusForCard, takeFocusForCard } from "./saved-focus";

/** useLayoutEffect warns when a form is rendered on the server. */
const useClientLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * "Save this as my Sleeper account", the one form that does it.
 *
 * Every tool's own username form only looks a username up. This form is always
 * separate from it, and it says before the button what a save means: it must be
 * the reader's own account, Beacon Plus is locked to it, and how many changes
 * they have. A save that would use the one change opens a confirm step first.
 *
 * While no change is allowed the date is given above the field. The field stays,
 * because saving the same account again is not a change: that is how somebody
 * who renamed themselves on Sleeper gets the new name in.
 */
export function SaveHandleForm({
  defaultUsername = "",
  currentUsername = null,
  limit = null,
  autoFocus = false,
  onSaved,
  submitLabel = "Save as my Sleeper account",
  label = "Your own Sleeper username",
}: {
  defaultUsername?: string;
  /** The username saved on the account now, when there is one. */
  currentUsername?: string | null;
  /** Null when it could not be read: the rules are then given without a state. */
  limit?: SleeperSaveLimit | null;
  /** True only when a disclosure just revealed this form. */
  autoFocus?: boolean;
  onSaved?: (handle: SavedSleeperHandle) => void;
  submitLabel?: string;
  label?: string;
}) {
  const router = useRouter();
  const inputId = useId();
  const errorId = useId();
  const ownRuleId = useId();
  const limitRuleId = useId();

  const [username, setUsername] = useState(defaultUsername);
  const [error, setError] = useState<{
    message: string;
    contact: boolean;
  } | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [change, setChange] = useState<PendingChange | null>(null);
  const [pending, startTransition] = useTransition();
  // What the last save answered, until the refreshed page sends the new state.
  const [answered, setAnswered] = useState<SleeperSaveLimit | null>(null);
  useEffect(() => setAnswered(null), [limit]);
  const known = answered ?? limit;
  // With an account saved, the first save is behind them, whatever the limit
  // record says: the database counts a different account as a change.
  const standing = known?.firstSave && currentUsername ? { ...known, firstSave: false } : known;

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const savedRef = useRef(false);
  useClientLayoutEffect(() => {
    const wrapper = wrapperRef.current;
    return () => {
      if (savedRef.current && wrapper?.contains(document.activeElement))
        markFocusForCard();
    };
  }, []);

  // This form just replaced the one the reader disconnected their account in.
  const inputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (takeFocusForCard()) inputRef.current?.focus();
  }, []);

  function save(name: string, confirmSleeperUserId?: string) {
    setSaved(null);
    setError(null);
    startTransition(async () => {
      let result: Awaited<ReturnType<typeof saveSleeperHandle>>;
      try {
        result = await saveSleeperHandle(
          confirmSleeperUserId
            ? { username: name, confirmSleeperUserId }
            : { username: name },
        );
      } catch {
        setError({
          message: "We could not save that just now. Try again in a moment.",
          contact: false,
        });
        return;
      }
      if (!result.ok) {
        if (result.reason === "confirm") {
          setChange({
            username: result.username,
            sleeperUserId: result.sleeperUserId,
            nextChangeAt: result.nextChangeAt,
          });
          return;
        }
        setError({
          message: result.error,
          contact: result.reason === "locked" || result.reason === "taken",
        });
        return;
      }
      savedRef.current = true;
      setSaved(
        savedMessage({
          username: result.handle.username,
          nextChangeAt: result.nextChangeAt,
        }),
      );
      setAnswered({ firstSave: false, nextChangeAt: result.nextChangeAt });
      onSaved?.(result.handle);
      // Every surface that renders an identity reads it during its render.
      router.refresh();
    });
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // aria-disabled, not disabled, so the button keeps focus for the dialog to
    // give back.
    if (pending) return;
    // The same gate the server action runs. Catching it here means a typo
    // costs no round trip and no rate-limit slot.
    const normalized = normalizeSleeperHandle(username);
    if (!normalized) {
      setSaved(null);
      setError({ message: INVALID_HANDLE_MESSAGE, contact: false });
      return;
    }
    save(normalized);
  }

  return (
    <div ref={wrapperRef} className="max-w-xl">
      <div className="space-y-2 text-base leading-relaxed text-ink">
        <p id={ownRuleId}>{OWN_ACCOUNT_RULE}</p>
        <p>
          <span id={limitRuleId}>{limitSentence(standing)}</span>
          {standing?.nextChangeAt && (
            <>
              {" "}
              Saved the wrong account by mistake?{" "}
              <Link href="/contact" className="ss-link">
                Contact us
              </Link>
              .
            </>
          )}
        </p>
        <p>{LOOKUP_STAYS_OPEN}</p>
      </div>

      <form onSubmit={submit} className="mt-4 grid gap-3">
        <div>
          <label htmlFor={inputId} className="ss-field-label">
            {label}
          </label>
          <input
            ref={inputRef}
            id={inputId}
            name="sleeper_username"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            // autoFocus is only ever true when the reader just pressed the
            // control that revealed this field.
            // eslint-disable-next-line jsx-a11y/no-autofocus
            autoFocus={autoFocus}
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            aria-describedby={`${error ? `${errorId} ` : ""}${ownRuleId} ${limitRuleId}`}
            aria-invalid={error ? true : undefined}
            className="ss-field"
          />
        </div>
        <div>
          <button
            type="submit"
            aria-disabled={pending || undefined}
            className="ss-btn w-full sm:w-auto"
          >
            {pending ? "Saving..." : submitLabel}
          </button>
        </div>
      </form>

      <div role="status" className="text-sm text-signal-success">
        {saved && <p className="mt-3">{saved}</p>}
      </div>

      {error && (
        <p
          id={errorId}
          role="alert"
          className="mt-3 text-sm text-signal-danger"
        >
          {error.message}
          {error.contact && (
            <>
              {" "}
              <Link href="/contact" className="ss-link">
                Contact us
              </Link>
            </>
          )}
        </p>
      )}

      <ChangeAccountDialog
        change={change}
        currentUsername={currentUsername}
        onCancel={() => setChange(null)}
        onConfirm={(confirmed) => {
          setChange(null);
          save(confirmed.username, confirmed.sleeperUserId);
        }}
      />
    </div>
  );
}
