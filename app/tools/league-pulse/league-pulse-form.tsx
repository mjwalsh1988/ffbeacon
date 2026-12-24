"use client";

import { useId, useState } from "react";
import { Search } from "lucide-react";
import { currentNflSeason } from "@/lib/nfl-season";
import {
  INVALID_HANDLE_MESSAGE,
  normalizeSleeperHandle,
} from "@/lib/sleeper-handle/validate";
import { trackEvent } from "@/lib/analytics";
import { useFullPageLoad } from "@/components/use-full-page-load";

/**
 * The League Pulse lookup form.
 *
 * It still owns its own submit semantics: a search is a navigation to
 * `?username=`, so the result is a real page a reader can share, bookmark and
 * come back to. It is a full page load: a client navigation to this same path
 * with other search params was fetched and never shown.
 *
 * It only looks up. Saving an account is a separate form, which the gate shows.
 */

export function LeaguePulseForm({
  defaultUsername,
  defaultSeason,
}: {
  defaultUsername: string;
  defaultSeason: string;
}) {
  const errorId = useId();
  const [username, setUsername] = useState(defaultUsername);
  const [season, setSeason] = useState(defaultSeason || currentNflSeason());
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useFullPageLoad();

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (working) return;

    // The same gate the server action runs, so a typo costs no round trip and
    // no Sleeper request.
    const normalized = normalizeSleeperHandle(username);
    if (!normalized) {
      setError(INVALID_HANDLE_MESSAGE);
      return;
    }
    setError(null);
    trackEvent("tool_use", { tool: "league_pulse" });

    const params = new URLSearchParams({ username: normalized, season });
    setWorking(true);
    // ScrollToResults on the loaded page takes the reader to their leagues.
    window.location.assign(`/tools/league-pulse?${params.toString()}`);
  };

  return (
    <form
      onSubmit={submit}
      aria-describedby="league-pulse-help"
    >
      <div className="grid gap-6 md:grid-cols-[1fr_140px_auto]">
        <div>
          <label htmlFor="sleeper-username" className="ss-field-label">
            Sleeper username
          </label>
          <input
            id="sleeper-username"
            name="username"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="your-sleeper-handle"
            aria-describedby={error ? errorId : undefined}
            aria-invalid={error ? true : undefined}
            className="ss-field"
          />
        </div>
        <div>
          <label htmlFor="season" className="ss-field-label">
            Season
          </label>
          <input
            id="season"
            name="season"
            inputMode="numeric"
            pattern="[0-9]{4}"
            value={season}
            onChange={(event) => setSeason(event.target.value)}
            className="ss-field ss-fig"
          />
        </div>
        <div className="md:self-end">
          <button
            type="submit"
            disabled={!working && !username.trim()}
            aria-disabled={working || undefined}
            className="ss-btn ss-btn-violet w-full md:w-auto"
          >
            <Search aria-hidden="true" className="h-3.5 w-3.5" />
            {working ? "Searching..." : "Find leagues"}
          </button>
        </div>
      </div>

      {error && (
        <p id={errorId} role="alert" className="mt-3 text-sm text-signal-danger">
          {error}
        </p>
      )}

      <p id="league-pulse-help" className="mt-4 text-sm text-ink-muted">
        Looking up a username never saves it. All requests hit the Sleeper API
        directly.
      </p>
    </form>
  );
}
