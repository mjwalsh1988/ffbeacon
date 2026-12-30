"use client";

import { useEffect, useId, useRef, useState } from "react";
import { LeagueOpenLink } from "@/components/league-open-link";
import Link from "next/link";
import {
  CircleCheck,
  CircleSlash,
  Info,
  Search,
  UserRound,
  X,
} from "lucide-react";
import { SidePanel } from "@/components/side-panel";
import { LeagueLogo } from "@/components/league-logo";
import { PositionChip } from "@/components/position-chip";
import { searchFreeAgent } from "@/app/my-beacon/sleeper-leagues/free-agent-actions";
import {
  ROSTER_SLOT_LABEL,
  type FreeAgentLeague,
  type FreeAgentReport,
} from "@/lib/free-agent-finder";
import type { SearchablePlayer } from "@/lib/ranking-boards";
import { freeAgentLeagueHref } from "@/lib/free-agent-league-href";
import { NO_ACTIVE_OPTION, nextComboboxIndex } from "@/lib/keyboard-navigation";
import { suspendedSentence } from "@/lib/account-tracking/suspended-sentence";
import {
  DEFENDER_SEARCH_FAILED,
  PLAYER_SEARCH_FAILED,
} from "@/lib/player-search-messages";

/**
 * Is this player available in any of my leagues?
 *
 * Pick a player, get one answer per league. The leagues where the answer is yes
 * come first, because they are the only rows anybody opened this for; the rest
 * are underneath so the reader can see the question WAS asked of them, which is
 * the difference between "he is taken there" and "we did not look".
 *
 * SEARCHES SYNCED LEAGUES ONLY. The search refreshes stored leagues past the
 * 60-minute cache first (searchFreeAgent), but never pulls in a league we hold
 * nothing for. Availability is decided by
 * the absence of a player from a league's stored rosters, so a league we hold no
 * rosters for cannot be answered at all: with nothing to be absent from,
 * everyone would read as free. Those leagues are counted and named as
 * unanswered, never folded in with the real yeses. The notice above the form
 * says how many are in that state before a search is run, not after.
 */
type FinderProps = {
  /** Every league Sleeper reports for this reader, synced or not. */
  sleeperLeagueIds: string[];
  /** The reader's own Sleeper id, so their own roster reads as theirs. */
  sleeperUserId: string | null;
  /** Of those leagues, how many we hold rosters for. */
  syncedLeagueCount: number;
  /**
   * Set only when these are the leagues of a username the reader looked up. It
   * goes on the league links, and names that person's team and leagues in place
   * of "your".
   */
  sleeperUsername: string | null;
};

/**
 * Where the finder is mounted changes one thing: where the reader goes to sync
 * a league. In My Beacon the Sync all button is on the page behind the panel;
 * on the tool page it is one link away.
 */
type FinderPlacement = "panel" | "page";

export function FreeAgentFinderPanel({
  open,
  onClose,
  ...props
}: FinderProps & { open: boolean; onClose: () => void }) {
  const { syncedLeagueCount } = props;
  return (
    <SidePanel
      open={open}
      onClose={onClose}
      size="lg"
      title="Free Agent Finder"
      subtitle={
        syncedLeagueCount > 0
          ? `Searching ${syncedLeagueCount} synced ${syncedLeagueCount === 1 ? "league" : "leagues"}`
          : "No synced leagues yet"
      }
    >
      <FreeAgentFinder {...props} placement="panel" />
      <p className="mt-6 text-xs text-ink-subtle">
        <Link
          href="/tools/free-agent-finder"
          className="font-medium text-accent underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          Open the Free Agent Finder on its own page
        </Link>
      </p>
    </SidePanel>
  );
}

/**
 * The working finder, without a container. The tool page renders this inline so
 * a signed-in reader can search the moment the page loads; My Beacon wraps it in
 * the side panel above.
 */
export function FreeAgentFinder({
  sleeperLeagueIds,
  sleeperUserId,
  syncedLeagueCount,
  sleeperUsername,
  placement = "page",
}: FinderProps & { placement?: FinderPlacement }) {
  const [player, setPlayer] = useState<SearchablePlayer | null>(null);
  const [report, setReport] = useState<FreeAgentReport | null>(null);
  const [reserveNotice, setReserveNotice] = useState<string | null>(null);
  const [staleNotice, setStaleNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totalLeagues = sleeperLeagueIds.length;

  // Raised by every new pick and by Clear, so a late answer for an earlier
  // player is dropped rather than shown under the current name.
  const runRef = useRef(0);

  async function runSearch(next: SearchablePlayer) {
    const run = ++runRef.current;
    setPending(false);
    setPlayer(next);
    setReport(null);
    setReserveNotice(null);
    setStaleNotice(null);
    setError(null);

    // Without a Sleeper id there is nothing to match against a roster, and
    // guessing by name would put a wrong answer under a confident heading.
    if (!next.sleeperId) {
      setError(
        `We do not have a Sleeper id for ${next.name}, so we cannot check him against any roster.`,
      );
      return;
    }

    setPending(true);
    try {
      const result = await searchFreeAgent({
        sleeperPlayerId: next.sleeperId,
        sleeperLeagueIds,
        sleeperUserId,
      });
      if (run !== runRef.current) return;
      if (result.ok) {
        setReport(result.report);
        setReserveNotice(result.reserveNotice);
        setStaleNotice(result.staleNotice);
      } else setError(result.error);
    } catch {
      if (run !== runRef.current) return;
      setError("The search did not go through. Try that again.");
    } finally {
      if (run === runRef.current) setPending(false);
    }
  }

  function clearPlayer() {
    runRef.current += 1;
    setPending(false);
    setPlayer(null);
    setReport(null);
    setReserveNotice(null);
    setStaleNotice(null);
    setError(null);
  }

  return (
    <div>
      <SyncNotice
        synced={syncedLeagueCount}
        total={totalLeagues}
        placement={placement}
        sleeperUsername={sleeperUsername}
      />

      {syncedLeagueCount === 0 ? (
        <EmptyState placement={placement} sleeperUsername={sleeperUsername} />
      ) : (
        <>
          <PlayerCombobox onSelect={runSearch} />

          {player && <SelectedPlayer player={player} onClear={clearPlayer} />}

          {/* The live region holds the ONE-LINE answer and nothing else. An
              earlier pass wrapped the whole result area, which meant selecting a
              player announced all twenty-eight league rows in one breath before
              the reader could get a word in. The summary is the answer; the list
              below it is where you go to act on it. */}
          <div
            role="status"
            aria-live="polite"
            className="mt-4"
          >
            {pending ? (
              <p className="border-t border-line px-4 py-3 text-sm text-ink-muted">
                Checking every synced league for {player?.name}...
              </p>
            ) : error ? (
              <p className="border-t border-line px-4 py-3 text-sm text-signal-danger">
                {error}
              </p>
            ) : report && player ? (
              <>
                <SearchAnswer
                  report={report}
                  playerName={player.name}
                  reserveNotice={reserveNotice}
                  sleeperUsername={sleeperUsername}
                />
                {staleNotice && (
                  <p className="px-4 py-3 text-sm text-ink-muted">{staleNotice}</p>
                )}
              </>
            ) : null}
          </div>

          {!pending && !error && report && player && (
            <ReportList
              report={report}
              playerName={player.name}
              sleeperUsername={sleeperUsername}
            />
          )}
        </>
      )}
    </div>
  );
}

/**
 * Where to send a reader who needs to sync a league, by placement. Sync all
 * reads the reader's own saved account only, so a looked-up username gets a way
 * to open that person's leagues in its place.
 */
function SyncHint({
  placement,
  sleeperUsername,
}: {
  placement: FinderPlacement;
  sleeperUsername: string | null;
}) {
  if (sleeperUsername) {
    return (
      <>
        <Link
          href={`/tools/league-pulse?username=${encodeURIComponent(sleeperUsername)}`}
          className="font-medium text-accent underline underline-offset-2 hover:text-accent/80 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          Find the leagues of @{sleeperUsername} in League Pulse
        </Link>
        , and each one you open there joins the next search.
      </>
    );
  }
  if (placement === "panel") {
    return <>Press Sync all, or open a league, and it joins the next search.</>;
  }
  return (
    <>
      <Link
        href="/my-beacon/sleeper-leagues"
        className="font-medium text-accent underline underline-offset-2 hover:text-accent/80 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        Press Sync all in My Beacon
      </Link>
      , or open a league, and it joins the next search.
    </>
  );
}

/* ---------- notice ---------- */

/**
 * What this search can and cannot see, before it is run.
 *
 * Above the form on purpose. A caveat under an answer is an excuse; the same
 * sentence above the question is a scope, and it is the only thing standing
 * between a reader and the assumption that "no results" means "nobody has him".
 */
function SyncNotice({
  synced,
  total,
  placement,
  sleeperUsername,
}: {
  synced: number;
  total: number;
  placement: FinderPlacement;
  sleeperUsername: string | null;
}) {
  const missing = Math.max(0, total - synced);
  const share = total > 0 ? Math.min(100, Math.round((synced / total) * 100)) : 0;
  return (
    <div
      role="note"
      className="mb-6 flex items-start gap-3 border-t border-line px-4 py-4"
    >
      <span
        aria-hidden="true"
        className="flex h-8 w-8 shrink-0 items-center justify-center border-t border-line text-accent"
      >
        <Info className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-ink">
          {sleeperUsername
            ? `This searches the synced leagues of @${sleeperUsername} only.`
            : "This searches your synced leagues only."}
        </p>
        {/* The bar repeats the "N of M" sentence beside it, so it is decorative. */}
        <div
          aria-hidden="true"
          className="mt-2 h-1.5 w-full overflow-hidden bg-line"
        >
          <div
            className="h-full bg-violet"
            style={{ width: `${share}%` }}
          />
        </div>
        <p className="mt-2 text-xs leading-relaxed text-ink-muted">
          <span className="font-mono font-semibold tabular-nums text-accent">
            {synced} of {total}
          </span>{" "}
          {total === 1 ? "league is" : "leagues are"} synced right now.
          {missing > 0 ? (
            <>
              {" "}
              The other {missing} {missing === 1 ? "one has" : "ones have"} no
              rosters stored, so this cannot say who is on them.{" "}
              <SyncHint
                placement={placement}
                sleeperUsername={sleeperUsername}
              />
            </>
          ) : sleeperUsername ? (
            ` Every league @${sleeperUsername} is in can be answered.`
          ) : (
            " Every league you are in can be answered."
          )}
        </p>
      </div>
    </div>
  );
}

/* ---------- combobox ---------- */

const FETCH_HEADERS = { "x-requested-with": "ff-beacon" } as const;
const MIN_QUERY = 2;

/**
 * Player search, same ARIA combobox pattern the rest of the site uses.
 *
 * Backed by /api/players/search, which is signed-in only and already filters to
 * currently-ranked fantasy players. That filter matters here: a search that
 * offered every one of Sleeper's eight thousand active names would keep
 * returning long-retired players who are, technically and uselessly, free
 * agents in all twelve of your leagues.
 */
function PlayerCombobox({
  onSelect,
}: {
  onSelect: (player: SearchablePlayer) => void;
}) {
  const inputId = useId();
  const listboxId = useId();
  const helpId = useId();
  const statusId = useId();

  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<SearchablePlayer[]>([]);
  const [loading, setLoading] = useState(false);
  // The server's sentence when the search itself is refused.
  const [refusal, setRefusal] = useState<string | null>(null);
  // Set when the search, or the defender part of it, did not answer.
  const [failure, setFailure] = useState<string | null>(null);
  // No option is active until the reader presses Down (lib/keyboard-navigation).
  const [activeIdx, setActiveIdx] = useState(NO_ACTIVE_OPTION);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const trimmed = query.trim();
  const longEnough = trimmed.length >= MIN_QUERY;

  useEffect(() => {
    if (!longEnough) {
      setResults([]);
      setLoading(false);
      return;
    }
    let canceled = false;
    setLoading(true);
    setFailure(null);
    const timer = setTimeout(async () => {
      try {
        // Defenders can be free agents too, so this search opts into the
        // IDP pool (plan R-15). My Rankings, on the same route, does not.
        const params = new URLSearchParams({
          q: trimmed,
          limit: "20",
          pool: "ranked+idp",
        });
        const res = await fetch(`/api/players/search?${params.toString()}`, {
          headers: FETCH_HEADERS,
        });
        const refused = await suspendedSentence(res);
        if (!refused && !res.ok) throw new Error(`search answered ${res.status}`);
        const data: { players?: SearchablePlayer[]; partial?: boolean } = refused
          ? {}
          : await res.json();
        if (!canceled) {
          setRefusal(refused);
          setFailure(data.partial ? DEFENDER_SEARCH_FAILED : null);
          setResults(data.players ?? []);
          setActiveIdx(NO_ACTIVE_OPTION);
        }
      } catch {
        if (!canceled) {
          setRefusal(null);
          setFailure(PLAYER_SEARCH_FAILED);
          setResults([]);
        }
      } finally {
        if (!canceled) setLoading(false);
      }
    }, 250);
    return () => {
      canceled = true;
      clearTimeout(timer);
    };
  }, [trimmed, longEnough]);

  useEffect(() => {
    function onDocClick(event: MouseEvent) {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  function commit(result: SearchablePlayer) {
    onSelect(result);
    setQuery("");
    setResults([]);
    setOpen(false);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const key = event.key;
      setOpen(true);
      setActiveIdx((i) => nextComboboxIndex(i, key, results.length));
    } else if (event.key === "Enter") {
      if (open && activeIdx >= 0 && results[activeIdx]) {
        event.preventDefault();
        commit(results[activeIdx]);
      }
    } else if (event.key === "Escape") {
      // Only when the list is open, so Escape still closes the panel itself
      // once there is nothing here to close.
      if (open) {
        event.stopPropagation();
        event.preventDefault();
        setOpen(false);
        setActiveIdx(NO_ACTIVE_OPTION);
      }
    }
  }

  const showPanel = open && longEnough;
  // The listbox exists only when it has options. "Searching" and "No matches"
  // are status text, and inside a listbox they read as options.
  const showList = showPanel && !loading && results.length > 0;
  const statusText = !longEnough
    ? ""
    : loading
      ? "Searching"
      : refusal
        ? refusal
        : results.length === 0
          ? (failure ?? `No matches for ${trimmed}`)
          : [`${results.length} ${results.length === 1 ? "player" : "players"}`, failure]
              .filter(Boolean)
              .join(". ");

  return (
    <div ref={wrapperRef} className="relative">
      <label htmlFor={inputId} className="block text-sm font-semibold text-ink">
        Search for a player
      </label>
      <div className="relative mt-2">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle"
        />
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showList}
          aria-controls={showList ? listboxId : undefined}
          aria-activedescendant={
            showList && activeIdx >= 0 && results[activeIdx]
              ? `${listboxId}-opt-${activeIdx}`
              : undefined
          }
          aria-describedby={`${helpId} ${statusId}`}
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder="Start typing a player name..."
          className="min-h-11 w-full border-t border-line py-2 pl-9 pr-3 text-base text-ink caret-violet-ink placeholder:text-ink-subtle focus:border-violet-ink focus:outline-none focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus sm:text-sm"
        />
      </div>
      <p id={helpId} className="mt-2 text-xs text-ink-subtle">
        Type at least {MIN_QUERY} characters, then pick a player from the list
        to check him against every synced league.
      </p>
      <p id={statusId} aria-live="polite" className="sr-only">
        {statusText}
      </p>

      {showPanel && !showList && (
        // Sighted twin of the live status line above; plain text, no listbox.
        <div className="absolute left-0 right-0 z-30 mt-1 border-t border-line px-3 py-3 text-sm text-ink-subtle">
          {loading ? "Searching..." : (refusal ?? failure ?? <>No matches for &quot;{trimmed}&quot;.</>)}
        </div>
      )}

      {showList && failure && <p className="mt-2 text-sm text-signal-danger">{failure}</p>}

      {showList && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label="Player search results"
          className="absolute left-0 right-0 z-30 mt-1 max-h-72 overflow-y-auto border border-line bg-ground"
        >
          {results.map((p, i) => {
              const isActive = i === activeIdx;
              return (
                <li
                  key={p.playerId}
                  id={`${listboxId}-opt-${i}`}
                  role="option"
                  aria-selected={isActive}
                  onMouseEnter={() => setActiveIdx(i)}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    commit(p);
                  }}
                  className={`flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-sm transition-colors ${
                    isActive ? "ss-option-active" : "text-ink-muted"
                  }`}
                >
                  <span className="min-w-0 flex-1 truncate">
                    <span className="text-ink">{p.name}</span>
                    <span className="ml-2 inline-flex items-center gap-1.5 text-xs text-ink-subtle">
                      <PositionChip position={p.position} />
                      {p.position && p.team ? <span className="sr-only">, </span> : null}
                      {p.team}
                    </span>
                  </span>
                </li>
              );
            })}
        </ul>
      )}
    </div>
  );
}

/* ---------- selected player ---------- */

function SelectedPlayer({
  player,
  onClear,
}: {
  player: SearchablePlayer;
  onClear: () => void;
}) {
  return (
    <div className="mt-3 flex items-center gap-3 border-t border-line px-3 py-3">
      <span
        aria-hidden="true"
        className="flex h-9 w-9 shrink-0 items-center justify-center bg-violet text-on-violet"
      >
        <UserRound className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        <Link
          href={`/players/${player.slug}`}
          className="block truncate text-sm font-bold text-ink hover:text-accent focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          {player.name}
        </Link>
        <span className="block truncate text-xs text-ink-subtle">
          {[player.position, player.team].filter(Boolean).join(", ") ||
            "Position unknown"}
        </span>
      </span>
      <button
        type="button"
        onClick={onClear}
        aria-label={`Clear ${player.name} and search for someone else`}
        className="flex h-11 w-11 shrink-0 items-center justify-center text-ink-muted transition-colors hover:text-ink focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <X aria-hidden="true" className="h-4 w-4" />
      </button>
    </div>
  );
}

/* ---------- report ---------- */

/**
 * What the live region announces: the reserve sentence, when there is one, and
 * then the answer.
 */
export function SearchAnswer({
  report,
  playerName,
  reserveNotice,
  sleeperUsername = null,
}: {
  report: FreeAgentReport;
  playerName: string;
  reserveNotice: string | null;
  sleeperUsername?: string | null;
}) {
  return (
    <>
      {reserveNotice && (
        <p className="border-t border-line px-4 py-3 text-sm font-semibold text-ink">
          {reserveNotice}
        </p>
      )}
      <ReportSummary
        report={report}
        playerName={playerName}
        sleeperUsername={sleeperUsername}
      />
    </>
  );
}

/** The answer in one sentence. */
function ReportSummary({
  report,
  playerName,
  sleeperUsername,
}: {
  report: FreeAgentReport;
  playerName: string;
  sleeperUsername: string | null;
}) {
  const { leagues, freeCount, rosteredCount } = report;

  if (leagues.length === 0) {
    return (
      <p className="border border-dashed border-line bg-ground/40 px-4 py-4 text-sm leading-relaxed text-ink-muted">
        We could not read {sleeperUsername ? "those" : "your"} rosters just now,
        so there is no answer to give.
        Close this and open it again, and if it keeps happening the leagues
        probably need a sync.
      </p>
    );
  }

  return (
    <AvailabilityMeter
      playerName={playerName}
      freeCount={freeCount}
      rosteredCount={rosteredCount}
      total={leagues.length}
      sleeperUsername={sleeperUsername}
    />
  );
}

/**
 * The answer as one sentence and one bar. Exported so the tool page's sample
 * demo draws exactly the card a real search draws.
 *
 * The sentence is the meaning; the segmented bar under it says the same thing
 * with one cell per league and is aria-hidden. Free cells are filled and
 * rostered cells are outlined, so the split reads without color.
 */
export function AvailabilityMeter({
  playerName,
  freeCount,
  rosteredCount,
  total,
  sleeperUsername = null,
}: {
  playerName: string;
  freeCount: number;
  rosteredCount: number;
  total: number;
  /** Whose leagues were searched, when they are not the reader's own. */
  sleeperUsername?: string | null;
}) {
  const cells = Math.min(total, 40);
  // Rounded to the cell count, but never so far that a real free league draws
  // no filled cell, or a real rostered one draws no outlined cell.
  let freeCells = total > 0 ? Math.round((freeCount / total) * cells) : 0;
  if (freeCount > 0) freeCells = Math.max(1, freeCells);
  if (rosteredCount > 0) freeCells = Math.min(cells - 1, freeCells);
  return (
    <div className="border-t border-line p-4">
      <p className="text-sm leading-relaxed text-ink">
        <span className="font-bold">{playerName}</span> is a free agent in{" "}
        <span className="font-mono text-lg font-bold tabular-nums text-signal-success">
          {freeCount}
        </span>{" "}
        of {sleeperUsername ? "the" : "your"} {total} searched{" "}
        {total === 1 ? "league" : "leagues"}
        {sleeperUsername ? ` of @${sleeperUsername}` : ""}, and rostered in{" "}
        <span className="font-mono font-bold tabular-nums text-ink">
          {rosteredCount}
        </span>
        .
      </p>
      {cells > 0 && (
        <div aria-hidden="true" className="mt-3 flex gap-1">
          {Array.from({ length: cells }, (_, i) => (
            <span
              key={i}
              className={`h-2.5 min-w-0 flex-1 ${
                i < freeCells
                  ? "bg-signal-success"
                  : "border border-line bg-transparent"
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** Every searched league, free agents first, plus what could not be searched. */
function ReportList({
  report,
  playerName,
  sleeperUsername,
}: {
  report: FreeAgentReport;
  playerName: string;
  sleeperUsername: string | null;
}) {
  const { leagues, unsyncedCount } = report;
  if (leagues.length === 0) return null;

  return (
    <>
      <ul
        role="list"
        aria-label={`${sleeperUsername ? `The leagues of @${sleeperUsername}` : "Your leagues"}, and whether ${playerName} is a free agent in each. Free agents first.`}
        className="mt-3 space-y-2"
      >
        {leagues.map((league) => (
          <LeagueRow
            key={league.sleeperLeagueId}
            league={league}
            playerName={playerName}
            sleeperUsername={sleeperUsername}
          />
        ))}
      </ul>

      {unsyncedCount > 0 && (
        <p className="mt-4 border-t border-line px-3 py-2 text-xs leading-relaxed text-ink-muted">
          {unsyncedCount} more {unsyncedCount === 1 ? "league" : "leagues"}{" "}
          could not be searched, because we hold no rosters for{" "}
          {unsyncedCount === 1 ? "it" : "them"} yet. {playerName} may or may not
          be available there.
        </p>
      )}
    </>
  );
}

/**
 * One league's answer.
 *
 * Shape, then fill, then color, so the state never rests on hue alone: a free
 * agent is a filled check in a green well, a rostered player is a barred circle
 * in a plain one, and both carry the words. The words are what a screen reader
 * gets; the icons are aria-hidden because they say the same thing twice.
 *
 * The league logo leads the row and says nothing: it is decorative, the league
 * name is right beside it, and the link's aria-label is unchanged. It renders
 * at every width; the gap tightens on a phone rather than the logo dropping.
 */
function LeagueRow({
  league,
  playerName,
  sleeperUsername,
}: {
  league: FreeAgentLeague;
  playerName: string;
  sleeperUsername: string | null;
}) {
  const href = freeAgentLeagueHref(
    league.sleeperLeagueId,
    league.leagueName,
    sleeperUsername,
  );

  const holder = league.isYours
    ? sleeperUsername
      ? `on @${sleeperUsername}'s team`
      : "on your team"
    : league.rosteredBy
      ? `on ${league.rosteredBy}'s team`
      : "on another team";
  const detail = league.isFreeAgent
    ? "Free agent"
    : `Rostered, ${holder}${league.slot ? `, ${ROSTER_SLOT_LABEL[league.slot].toLowerCase()}` : ""}`;

  return (
    <li>
      <LeagueOpenLink
        href={href}
        ariaLabel={`${league.leagueName}. ${playerName} is ${league.isFreeAgent ? "a free agent here" : detail.toLowerCase()}. Open this league.`}
        className={`flex items-center gap-3 border px-3 py-3 transition-colors focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus sm:gap-3 ${
          league.isFreeAgent
            ? "border-line bg-wash hover:border-line"
            : "border-line bg-ground hover:bg-wash"
        }`}
      >
        <LeagueLogo
          avatarId={league.avatar}
          name={league.leagueName}
          size={32}
        />
        <span
          aria-hidden="true"
          className={`flex h-9 w-9 shrink-0 items-center justify-center border ${
            league.isFreeAgent
              ? "border-line bg-wash text-signal-success"
              : "border-line bg-ground text-ink-subtle"
          }`}
        >
          {league.isFreeAgent ? (
            <CircleCheck className="h-4 w-4" />
          ) : (
            <CircleSlash className="h-4 w-4" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-ink">
            {league.leagueName}
          </span>
          <span
            className={`mt-1 block text-xs sm:truncate ${
              league.isFreeAgent
                ? "font-semibold text-signal-success"
                : "text-ink-subtle"
            }`}
          >
            {detail}
          </span>
        </span>
      </LeagueOpenLink>
    </li>
  );
}

function EmptyState({
  placement,
  sleeperUsername,
}: {
  placement: FinderPlacement;
  sleeperUsername: string | null;
}) {
  return (
    <div className="border border-dashed border-line bg-ground/40 p-5">
      <p className="text-sm font-semibold text-ink">Nothing to search yet.</p>
      <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
        Availability is worked out from the rosters we have already stored, so a
        league has to be synced before it can be searched.{" "}
        <SyncHint placement={placement} sleeperUsername={sleeperUsername} />
      </p>
    </div>
  );
}
