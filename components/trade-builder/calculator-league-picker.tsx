"use client";

import { useEffect, useId, useState, useTransition } from "react";
import {
  findCalculatorLeagues,
  syncCalculatorLeague,
  type CalculatorLeagueChoice,
} from "@/app/tools/trade-calculator/league-picker-actions";
import { LeagueChoiceList } from "@/components/league-choice-list";
import { SleeperUsernameForm } from "@/components/sleeper-handle/sleeper-username-form";
import { useStepScroll } from "@/lib/use-step-scroll";
import { requestFocusHandoff, takeFocusHandoff } from "./focus-handoff";

/** Said when the lookup never came back, so a dropped connection keeps the page. */
const UNREACHABLE =
  "We could not reach the server. Check your connection and try again.";

type Found = {
  /** Counts successful lookups, so each new list takes focus again. */
  lookup: number;
  sleeperUserId: string;
  username: string;
  leagues: CalculatorLeagueChoice[];
};

/**
 * The trade calculator's way into league mode for a reader with no saved
 * handle: username, league list, "Use this league". Nothing is saved.
 *
 * Picking a row only selects it (the list's rule); the button does the work.
 */
export function CalculatorLeaguePicker({
  initialUsername,
  notice,
  headingLevel = 2,
}: {
  initialUsername: string | null;
  /** A line above the form, such as why the address could not be opened. */
  notice: string | null;
  headingLevel?: 2 | 3;
}) {
  const ids = useId();
  const [username, setUsername] = useState(initialUsername ?? "");
  const [finding, startFinding] = useTransition();
  const [syncing, startSyncing] = useTransition();
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [found, setFound] = useState<Found | null>(null);
  const [selectedId, setSelectedId] = useState("");

  const Heading = `h${headingLevel}` as "h2" | "h3";
  const ListHeading = `h${headingLevel + 1}` as "h3" | "h4";
  const headingId = `${ids}-heading`;
  const listHeadingId = `${ids}-list-heading`;
  const selected = found?.leagues.find((l) => l.sleeperLeagueId === selectedId) ?? null;

  useStepScroll(found ? found.lookup : null, { id: listHeadingId });

  // The alert reads the error. Focus goes to the input it describes, so it is
  // not read a second time as the focused element.
  useEffect(() => {
    if (lookupError) document.getElementById(`${ids}-username`)?.focus();
  }, [ids, lookupError]);

  // "No league" brought the reader back here.
  useEffect(() => {
    if (takeFocusHandoff("picker")) document.getElementById(headingId)?.focus();
  }, [headingId]);

  function find() {
    const typed = username.trim();
    if (typed.length === 0 || finding) return;
    setLookupError(null);
    startFinding(async () => {
      const result = await findCalculatorLeagues({ username: typed }).catch(() => ({
        ok: false as const,
        error: UNREACHABLE,
      }));
      if (!result.ok) {
        setFound(null);
        setSelectedId("");
        setLookupError(result.error);
        return;
      }
      setFound((previous) => ({ ...result, lookup: (previous?.lookup ?? 0) + 1 }));
      setSelectedId(result.leagues[0]?.sleeperLeagueId ?? "");
    });
  }

  function open() {
    if (!found || !selected || syncing) return;
    startSyncing(async () => {
      // A failed sync does not stop the reader. The page shows the rosters
      // already stored and says they may be old, or says the league is not
      // loaded when there are none.
      try {
        await syncCalculatorLeague({
          sleeperLeagueId: selected.sleeperLeagueId,
          sleeperUserId: found.sleeperUserId,
        });
      } catch {
        // The same as a refused sync.
      }
      requestFocusHandoff("league");
      // A full load: only the query changes, and a client navigation for that
      // was fetched and not shown. The focus handoff is in session storage.
      window.location.assign(
        `/tools/trade-calculator?league=${encodeURIComponent(selected.sleeperLeagueId)}&username=${encodeURIComponent(found.username)}&user=${encodeURIComponent(found.sleeperUserId)}`,
      );
    });
  }

  return (
    <section aria-labelledby={headingId} className="space-y-4">
      <div>
        <Heading id={headingId} tabIndex={-1} className="ss-display text-[34px] text-ink">
          Trade inside your league
        </Heading>
        <p className="mt-2 text-base leading-normal text-ink-muted">
          Enter a Sleeper username to load a league&apos;s teams and rosters.
        </p>
      </div>

      {/* Live, because opening a league can land back here with a new line. */}
      <div aria-live="polite">{notice && <p className="text-base text-ink">{notice}</p>}</div>

      <div className="max-w-3xl">
        <SleeperUsernameForm
          idPrefix={ids}
          value={username}
          onChange={setUsername}
          onSubmit={find}
          pending={finding}
          busy={finding || syncing}
          error={lookupError}
        />
      </div>

      {found && (
        <div className="max-w-3xl border-t border-line pt-4">
          <ListHeading id={listHeadingId} className="ss-display scroll-mt-4 text-[28px] text-ink">
            Pick a league of @{found.username}
          </ListHeading>
          <LeagueChoiceList
            label={`Leagues for @${found.username}`}
            choices={found.leagues.map((l) => ({
              sleeperLeagueId: l.sleeperLeagueId,
              name: l.name,
              avatar: l.avatar,
              categoryKey: l.categoryKey,
              meta:
                l.totalRosters === null ? l.season : `${l.totalRosters} teams, ${l.season}`,
            }))}
            value={selectedId}
            onChange={setSelectedId}
            className="mt-3"
          />
          {/* aria-disabled while loading: a disabled button drops focus to the body. */}
          <button
            type="button"
            onClick={open}
            disabled={!selected}
            aria-disabled={syncing || undefined}
            className="ss-btn ss-btn-outline mt-3"
          >
            Use this league
          </button>
        </div>
      )}

      {/* Always in the page, so the line is announced when it arrives. */}
      <p role="status" className="text-base text-ink-muted">
        {syncing && selected ? `Loading ${selected.name}.` : ""}
      </p>
    </section>
  );
}
