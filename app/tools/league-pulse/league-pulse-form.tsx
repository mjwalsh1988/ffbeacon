"use client";

import { useEffect, useId, useState } from "react";
import { Search } from "lucide-react";
import { currentNflSeason } from "@/lib/nfl-season";
import { saveSleeperHandle } from "@/app/actions/sleeper-handle";
import {
  INVALID_HANDLE_MESSAGE,
  normalizeSleeperHandle,
} from "@/lib/sleeper-handle/validate";
import { trackEvent } from "@/lib/analytics";
import { useFullPageLoad } from "@/components/use-full-page-load";

/** Carries the failed-save alert across the page load that follows it. */
export const SAVE_ERROR_STORAGE_KEY = "ffb-league-pulse-save-error";

/**
 * The League Pulse lookup form.
 *
 * It still owns its own submit semantics: a search is a navigation to
 * `?username=`, so the result is a real page a reader can share, bookmark and
 * come back to. It is a full page load: a client navigation to this same path
 * with other search params was fetched and never shown. What the saved-handle work adds is the D5 checkbox, and one
 * ordering rule that matters.
 *
 * THE SAVE RUNS BEFORE THE NAVIGATION. If the URL changed first, the page
 * would re-render against the OLD saved handle and the card would name a
 * different reader than the results underneath it, for one paint, on the one
 * screen where that gap is the whole point of the feature.
 *
 * A FAILED SAVE STILL SEARCHES. The lookup does not depend on the save, and
 * refusing to show a reader their leagues because a rate limit fired would be
 * punishing them for a decision the checkbox made. The alert says the search
 * ran and the handle was not saved, rather than leaving them to guess which
 * half happened. The page load would drop that alert, so it is held in
 * sessionStorage and shown once by the form on the page that loads.
 */

export function LeaguePulseForm({
  defaultUsername,
  defaultSeason,
  saveByDefault = false,
  showSaveOption = false,
}: {
  defaultUsername: string;
  defaultSeason: string;
  /** The checkbox's initial state, decided by the gate (D5). */
  saveByDefault?: boolean;
  /** False for a signed-out reader: there is no account to save into. */
  showSaveOption?: boolean;
}) {
  const errorId = useId();
  const checkboxId = useId();
  const [username, setUsername] = useState(defaultUsername);
  const [season, setSeason] = useState(defaultSeason || currentNflSeason());
  const [save, setSave] = useState(saveByDefault);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [working, setWorking] = useFullPageLoad();

  useEffect(() => {
    try {
      const held = window.sessionStorage.getItem(SAVE_ERROR_STORAGE_KEY);
      if (!held) return;
      window.sessionStorage.removeItem(SAVE_ERROR_STORAGE_KEY);
      setSaveError(held);
    } catch {
      // Storage can be blocked. There is then no held alert to show.
    }
  }, []);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (working) return;

    // The same gate the server action runs, so a typo costs no round trip and
    // no rate-limit slot. Normalizing also means the URL and the saved handle
    // are the same string.
    const normalized = normalizeSleeperHandle(username);
    if (!normalized) {
      setError(INVALID_HANDLE_MESSAGE);
      return;
    }
    setError(null);
    setSaveError(null);
    trackEvent("tool_use", { tool: "league_pulse" });

    const params = new URLSearchParams({ username: normalized, season });
    setWorking(true);
    if (showSaveOption && save) {
      // A save that throws must not leave the button working with no search.
      const result = await saveSleeperHandle({ username: normalized }).catch(() => ({
        ok: false as const,
        error: "Your username could not be saved.",
      }));
      if (!result.ok) {
        const message = `${result.error} We loaded the leagues for ${normalized} anyway, but the handle was not saved.`;
        setSaveError(message);
        try {
          window.sessionStorage.setItem(SAVE_ERROR_STORAGE_KEY, message);
        } catch {
          // Storage can be blocked. The search still runs.
        }
      }
    }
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

      {showSaveOption && (
        // The row is 44 px tall and the label is part of the target, so the
        // checkbox itself never has to be hit at 16 px.
        <div className="mt-6 flex min-h-11 items-center gap-3">
          <input
            id={checkboxId}
            type="checkbox"
            checked={save}
            onChange={(event) => setSave(event.target.checked)}
            className="h-5 w-5 shrink-0 accent-violet"
          />
          <label
            htmlFor={checkboxId}
            className="flex min-h-11 items-center text-[15px] text-ink"
          >
            Save this as my Sleeper username
          </label>
        </div>
      )}

      {error && (
        <p id={errorId} role="alert" className="mt-3 text-sm text-signal-danger">
          {error}
        </p>
      )}

      {saveError && (
        <p role="alert" className="mt-3 text-sm text-signal-danger">
          {saveError}
        </p>
      )}

      <p id="league-pulse-help" className="mt-4 text-sm text-ink-muted">
        Your username is never stored unless you save it. All requests hit the
        Sleeper API directly.
      </p>
    </form>
  );
}
