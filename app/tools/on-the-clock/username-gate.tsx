"use client";

/**
 * Username entry for On The Clock: the white form box the page opens on.
 *
 * It only looks a username up. Saving an account is a separate form, which the
 * gate around this one shows.
 *
 * The username is validated here, so a typo costs no round trip. The message is
 * role="alert" and is named by the input through aria-describedby, which makes
 * it reachable from the field a reader is sitting in.
 */

import { useId, useState } from "react";
import { Search } from "lucide-react";
import {
  INVALID_HANDLE_MESSAGE,
  normalizeSleeperHandle,
} from "@/lib/sleeper-handle/validate";
import { ErrorCard } from "./states";

export function UsernameGate({
  defaultUsername = "",
  defaultSeason,
  onConnect,
  pending = false,
  error = null,
}: {
  defaultUsername?: string;
  defaultSeason: string;
  onConnect: (username: string, season: string) => void;
  pending?: boolean;
  /** Lookup error to surface above the help text (e.g. user not found, throttled). */
  error?: string | null;
}) {
  const [username, setUsername] = useState(defaultUsername);
  const [season, setSeason] = useState(defaultSeason);
  const [formError, setFormError] = useState<string | null>(null);

  const errorId = useId();

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;

    const normalized = normalizeSleeperHandle(username);
    if (!normalized) {
      setFormError(INVALID_HANDLE_MESSAGE);
      return;
    }
    setFormError(null);

    onConnect(normalized, season.trim() || defaultSeason);
  };

  return (
    <form
      onSubmit={submit}
      aria-describedby="otc-username-help"
      className="ss-form-box"
    >
      <div className="grid gap-4 md:grid-cols-[1fr_140px_auto]">
        <div>
          <label htmlFor="otc-username" className="ss-field-label">
            Sleeper username
          </label>
          <input
            id="otc-username"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="your-sleeper-handle"
            aria-describedby={formError ? errorId : undefined}
            aria-invalid={formError ? true : undefined}
            className="ss-field"
          />
        </div>
        <div>
          <label htmlFor="otc-season" className="ss-field-label">
            Season
          </label>
          <input
            id="otc-season"
            name="season"
            inputMode="numeric"
            pattern="[0-9]{4}"
            value={season}
            onChange={(e) => setSeason(e.target.value)}
            className="ss-field ss-fig"
          />
        </div>
        <div className="md:self-end">
          <button
            type="submit"
            // Not natively disabled while finding, which would drop focus.
            // The submit handler ignores the press.
            disabled={!pending && !username.trim()}
            aria-disabled={pending || undefined}
            className="ss-btn w-full md:w-auto"
          >
            <Search aria-hidden="true" className="h-3.5 w-3.5" />
            {pending ? "Finding..." : "Find my drafts"}
          </button>
        </div>
      </div>

      {formError && (
        <p id={errorId} role="alert" className="mt-4 text-sm text-signal-danger">
          {formError}
        </p>
      )}

      {error && (
        <div className="mt-4">
          <ErrorCard message={error} />
        </div>
      )}
      <p id="otc-username-help" className="mt-4 text-sm text-ink-subtle">
        We show every league with a draft, grouped by drafting now, pre-draft, and
        completed.
      </p>
    </form>
  );
}
