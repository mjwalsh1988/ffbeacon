"use client";

/**
 * The league connector.
 *
 * Two steps and no account needed: name a Sleeper handle, pick a league.
 * Picking one navigates to a URL carrying the league and the reader's roster,
 * so the whole comparison is recomputed server-side against their actual team
 * and the resulting link is shareable with a leaguemate.
 *
 * A reader who saved a handle in My Beacon does not see step one at all. The
 * collapsed "Connect a league" block is replaced by the identity card, the
 * lookup runs itself once on mount through the saved handle (D8: the league
 * list is the better answer and it should be waiting), and the form still
 * exists behind Look up a username for the visit where they want a leaguemate's leagues
 * instead. That auto-run is ONE call, through the same server action and the
 * same rate-limit bucket a typed lookup uses (D7). Nothing bypasses anything.
 *
 * Leagues nobody has opened before have no stored rosters, so picking one syncs
 * it from Sleeper first and then applies it. That wait is said out loud on the
 * row being synced rather than left to look like a stuck button. A league the
 * reader turns out not to have a team in is still refused afterwards, with that
 * reason said out loud too: "we did not look" and "you are not in it" must not
 * look the same.
 *
 * WHY THE LIST IS A SELECTION AND NOT A ROW OF LINKS. `LeagueChoiceList` is a
 * real radiogroup, so arrow keys move between rows AND change the selection,
 * which is what makes it a better control than the `<select>` it replaces
 * elsewhere. Navigating on selection would therefore navigate on every arrow
 * press, and a keyboard reader could never reach the third league. So the row
 * is the choice and "Use this league" is the action. The FAAB and Signal Check
 * pickers were brought to the same shape for the same reason, so all three
 * read alike and none of them fires network work on an arrow press.
 * `applyLeague` itself is unchanged.
 */

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { loadLeagueView } from "@/components/league-shell/load-league-view";
import { LeagueViewStatus } from "@/components/league-shell/league-view-status";
import { useFullPageLoad } from "@/components/use-full-page-load";
import { Loader2, Users, X } from "lucide-react";
import {
  LeagueChoiceList,
  type LeagueChoice,
} from "@/components/league-choice-list";
import { LeagueLogo } from "@/components/league-logo";
import {
  SleeperHandleGate,
  gateRenderPlan,
} from "@/components/sleeper-handle/handle-gate";
import type { IdentityCardStatus } from "@/components/sleeper-handle/identity-card";
import { gateHandle, type HandleGateState } from "@/lib/sleeper-handle/types";
import {
  connectBreakdownLeagues,
  syncBreakdownLeague,
  type BreakdownLeague,
} from "./actions";

export type ActiveLeague = {
  sleeperLeagueId: string;
  name: string;
  teamName: string;
  record: string;
  season: number;
  scoringDescription: string;
  /** Sleeper's league image id. Null for the many leagues that never set one. */
  avatar: string | null;
};

export function LeaguePanel({
  active,
  handleGate,
  defaultSeason,
  applyHrefBase,
  clearHref,
}: {
  /** Set when a league is already applied to this comparison. */
  active: ActiveLeague | null;
  /** Who this connector is acting for, resolved server-side. */
  handleGate: HandleGateState;
  defaultSeason: string;
  /**
   * The current URL with league and roster stripped. Picking a league appends
   * them. Passed as a string rather than a builder function because functions
   * cannot cross the server-to-client boundary.
   */
  applyHrefBase: string;
  /** The URL with league mode removed. */
  clearHref: string;
}) {
  const baseId = useId();
  const plan = gateRenderPlan(handleGate);
  /** True for the two states that carry a saved handle: card, no visible form. */
  const savedMode = plan.card;

  const [open, setOpen] = useState(false);
  const [username, setUsername] = useState("");
  const [season, setSeason] = useState(defaultSeason);
  const [leagues, setLeagues] = useState<BreakdownLeague[] | null>(null);
  /** Whose leagues those are and which season they were read for. */
  const [listFor, setListFor] = useState<{ username: string; season: string } | null>(null);
  const [sleeperUserId, setSleeperUserId] = useState<string | null>(null);
  const [picked, setPicked] = useState<string>("");
  /** The league currently being pulled from Sleeper, so only its row spins. */
  const [syncingLeagueId, setSyncingLeagueId] = useState<string | null>(null);
  /**
   * Whether that league is one we already hold. Its refresh is usually a cache
   * hit that finishes in one query, so it is not announced as a Sleeper read.
   */
  const [syncingHeld, setSyncingHeld] = useState(false);
  /** The saved lookup failed. This is what opens the form. */
  const [connectError, setConnectError] = useState<string | null>(null);
  /** A username the reader typed failed. Said beside the box it was typed in. */
  const [typedError, setTypedError] = useState<string | null>(null);
  /**
   * True when the last failure is one that trying again can fix: the rate
   * limit, or a saved-handle lookup Sleeper did not answer.
   *
   * D7: a 429 on an AUTO-RUN is a Retry on the card, never a reason to drop
   * the reader into a username form and ask them to retype a handle that is
   * perfectly good. Without a reason to branch on, every failure looked the
   * same and the card force-opened the form for all of them.
   */
  const [connectRetryable, setConnectRetryable] = useState(false);
  /** Applying a league failed. Never a reason to reopen the username form. */
  const [pickError, setPickError] = useState<string | null>(null);
  // Applying or clearing a league changes only the query, so it is a full
  // page load. The card that replaces this one takes focus by its id.
  const [pending, setPending] = useFullPageLoad();
  const [connecting, setConnecting] = useState(false);
  /** The lookup that is out is a username the reader typed, not the saved one. */
  const [loadingTyped, setLoadingTyped] = useState(false);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const usernameRef = useRef<HTMLInputElement | null>(null);
  /**
   * True only when the reader pressed something to get this list.
   *
   * The auto-run happens on page load, and moving focus into a list nobody
   * asked for takes a reader out of whatever they were reading and drops them
   * halfway down the page. The card's status region says the leagues arrived
   * instead, which is an announcement rather than a relocation.
   */
  const shiftFocusRef = useRef(false);

  const savedName = gateHandle(handleGate)?.username ?? null;
  // A lookup never changes the saved account, so "your" is only said of a list
  // that belongs to it. Everybody else's is named.
  const theirName =
    listFor && listFor.username.toLowerCase() !== savedName?.toLowerCase()
      ? listFor.username
      : null;

  // Move focus to the list's heading once it arrives, so a screen reader hears
  // whose leagues these are rather than staying on the submit button.
  useEffect(() => {
    if (!shiftFocusRef.current) return;
    if (leagues && leagues.length > 0) {
      shiftFocusRef.current = false;
      headingRef.current?.focus();
    }
  }, [leagues]);

  const connectRun = useRef(0);
  const runConnect = useCallback(
    async (
      input: { username: string } | { saved: true },
      forSeason: string,
    ) => {
      // The list on screen stays, still named for whoever it belongs to, until
      // another one arrives. A misspelled name then costs the reader nothing.
      const typed = !("saved" in input);
      // Saving an account can start its lookup while a typed one is still out.
      // Only the newest answer is used.
      const run = ++connectRun.current;
      setLoadingTyped(typed);
      setTypedError(null);
      if (!typed) {
        setConnectError(null);
        setConnectRetryable(false);
      }
      setPickError(null);
      setConnecting(true);
      try {
        const result = await connectBreakdownLeagues(
          "saved" in input
            ? { saved: true, season: forSeason }
            : { username: input.username, season: forSeason },
        );
        if (run !== connectRun.current) return;
        if (!result.ok) {
          shiftFocusRef.current = false;
          // Retry re-runs the SAVED lookup, so a typed one that failed stays on
          // the form it was typed into.
          if (typed) {
            setTypedError(result.error);
            return;
          }
          setConnectError(result.error);
          setConnectRetryable(
            result.reason === "rate-limited" ||
              result.reason === "lookup-failed",
          );
          return;
        }
        setConnectError(null);
        setConnectRetryable(false);
        setSleeperUserId(result.sleeperUserId);
        setPicked("");
        setListFor({
          username: "saved" in input ? (savedName ?? "") : input.username,
          season: forSeason,
        });
        setLeagues(result.leagues);
      } catch {
        if (run !== connectRun.current) return;
        shiftFocusRef.current = false;
        (typed ? setTypedError : setConnectError)(
          "Something went wrong reaching Sleeper. Try again in a moment.",
        );
        if (!typed) setConnectRetryable(true);
      } finally {
        if (run === connectRun.current) setConnecting(false);
      }
    },
    [savedName],
  );

  // A failed lookup leaves the reader on the box to correct, unless they have
  // moved on while it ran.
  useEffect(() => {
    if (!typedError) return;
    const focused = document.activeElement;
    if (
      focused &&
      focused !== document.body &&
      !formRef.current?.contains(focused)
    )
      return;
    usernameRef.current?.focus();
  }, [typedError]);

  // The auto-run. Once per saved account, which the ref is what guarantees: React
  // mounts an effect twice in development strict mode, and two runs would spend
  // two of the reader's ten lookups a minute to learn the same thing.
  const autoRanForRef = useRef<string | null>(null);
  useEffect(() => {
    // `active` means a league is already applied and the early return below
    // renders that instead, so the list this would build is never shown. It
    // was spending a Sleeper call and a rate-limit slot per page load for it.
    if (!savedMode || active || autoRanForRef.current === savedName) return;
    autoRanForRef.current = savedName;
    void runConnect({ saved: true }, season);
  }, [savedMode, savedName, active, season, runConnect]);

  const busy = connecting || pending || syncingLeagueId !== null;

  async function onConnect(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    shiftFocusRef.current = true;
    await runConnect({ username: username.trim() }, season);
  }

  const retry = useCallback(() => {
    shiftFocusRef.current = true;
    void runConnect({ saved: true }, season);
  }, [runConnect, season]);

  function navigateTo(league: BreakdownLeague, rosterId: number) {
    const join = applyHrefBase.includes("?") ? "&" : "?";
    const href = `${applyHrefBase}${join}league=${encodeURIComponent(
      league.sleeperLeagueId,
    )}&roster=${rosterId}`;
    setPending(true);
    loadLeagueView(href, "start-sit-league");
  }

  /**
   * Apply the picked league. One that has never been read is pulled from
   * Sleeper first, which is the same work opening it in League Pulse would have
   * done, and then applied without the reader having to press it again.
   */
  async function applyLeague(league: BreakdownLeague) {
    setPickError(null);

    // A league we already hold still goes through the sync. Skipping it meant a
    // league read once was compared off those rosters forever; the server
    // answers one synced inside the last hour without asking Sleeper, the same
    // 60-minute rule League Pulse runs on.
    const heldRosterId = league.rosterId;

    if (!sleeperUserId) {
      if (heldRosterId != null) {
        navigateTo(league, heldRosterId);
        return;
      }
      setPickError("Find the leagues again, then pick this one.");
      return;
    }

    setSyncingHeld(heldRosterId != null);
    setSyncingLeagueId(league.sleeperLeagueId);
    try {
      const result = await syncBreakdownLeague({
        sleeperLeagueId: league.sleeperLeagueId,
        sleeperUserId,
      });
      if (!result.ok) {
        // A league we hold keeps working off the stored rosters rather than
        // failing over a five-second cooldown. Only a league never read has
        // nothing to fall back on.
        if (heldRosterId != null) {
          navigateTo(league, heldRosterId);
          return;
        }
        setPickError(result.error);
        return;
      }
      // Write the answer back either way, so a second press does not spend
      // another sync slot to learn the same thing.
      setLeagues((prev) =>
        (prev ?? []).map((l) =>
          l.sleeperLeagueId === league.sleeperLeagueId
            ? { ...l, rosterId: result.rosterId, synced: result.synced }
            : l,
        ),
      );
      if (!result.synced) {
        setPickError(
          `Sleeper gave us no rosters for ${league.name}, so there is nothing to compare against.`,
        );
        return;
      }
      if (result.rosterId == null) {
        setPickError(
          theirName
            ? `We read ${league.name} but could not find a team of @${theirName} in it.`
            : `We read ${league.name} but could not find your team in it.`,
        );
        return;
      }
      navigateTo(league, result.rosterId);
    } catch {
      setPickError(
        "Something went wrong reaching Sleeper. Try again in a moment.",
      );
    } finally {
      setSyncingLeagueId(null);
    }
  }

  if (active) {
    return (
      <section
        aria-label="Connected league"
        id="start-sit-league"
        tabIndex={-1}
        className="border-t border-line pt-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <LeagueLogo avatarId={active.avatar} name={active.name} size={40} />
            <div className="min-w-0">
              <p className="ss-kicker flex items-center gap-1.5">
                <Users aria-hidden="true" className="h-3.5 w-3.5" />
                Comparing for this team
              </p>
              <p className="mt-1 text-sm font-semibold text-ink">
                {active.teamName}
                <span className="font-normal text-ink-muted">
                  {" "}
                  ({active.record})
                </span>
              </p>
              <p className="mt-0.5 text-xs text-ink-muted">
                {active.name}, {active.season}. Scored as{" "}
                {active.scoringDescription}.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-disabled={pending || undefined}
            onClick={() => {
              if (pending) return;
              setPending(true);
              loadLeagueView(clearHref, "start-sit-league");
            }}
            className="ss-btn ss-btn-outline ss-btn-sm"
          >
            {pending ? (
              <Loader2
                aria-hidden="true"
                className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
              />
            ) : (
              <X aria-hidden="true" className="h-3.5 w-3.5" />
            )}
            Use the general comparison
          </button>
        </div>
        <LeagueViewStatus sentence={pending ? "Loading the general comparison" : null} />
      </section>
    );
  }

  const pickedLeague =
    leagues?.find((l) => l.sleeperLeagueId === picked) ?? null;

  const choices: LeagueChoice[] = (leagues ?? []).map((league) => {
    const noTeam = league.synced && league.rosterId == null;
    const syncing = syncingLeagueId === league.sleeperLeagueId;
    const size = league.teams ? `${league.teams} teams` : "Sleeper league";
    return {
      sleeperLeagueId: league.sleeperLeagueId,
      name: league.name,
      avatar: league.avatar,
      meta: league.synced ? size : `${size}, we read this one when you pick it`,
      // Only a league we read and found no team in is a dead end. One nobody
      // has read yet is not: picking it reads it.
      disabledReason: noTeam
        ? theirName
          ? `We could not find a team of @${theirName} in it`
          : "We could not find your team in it"
        : null,
      busyLabel: syncing
        ? syncingHeld
          ? "Checking it for roster changes"
          : "Reading it from Sleeper now"
        : null,
      categoryKey: league.categoryKey,
    };
  });

  // In saved mode the card is a status line and the leagues are the page, so
  // the gaps around it close right up. The guest disclosure keeps its own
  // breathing room: there the form IS what the reader came to use.
  const resultsGap = savedMode ? "mt-2" : "mt-4";

  const connectForm = (
    <form ref={formRef} onSubmit={onConnect} className="flex flex-wrap items-end gap-3">
      <div className="min-w-[12rem] flex-1">
        <label
          htmlFor={`${baseId}-username`}
          className="ss-field-label"
        >
          Sleeper username
        </label>
        <input
          ref={usernameRef}
          id={`${baseId}-username`}
          name="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoComplete="username"
          required
          aria-describedby={typedError ? `${baseId}-connect-error` : undefined}
          aria-invalid={typedError ? true : undefined}
          className="ss-field"
          placeholder={savedMode ? "a Sleeper username" : "your Sleeper handle"}
        />
      </div>
      <div className="w-28">
        <label
          htmlFor={`${baseId}-season`}
          className="ss-field-label"
        >
          Season
        </label>
        <input
          id={`${baseId}-season`}
          name="season"
          value={season}
          onChange={(e) => setSeason(e.target.value)}
          inputMode="numeric"
          pattern="\d{4}"
          required
          className="ss-field"
        />
      </div>
      <button
        type="submit"
        // aria-disabled, not disabled: a disabled button drops focus.
        aria-disabled={busy || undefined}
        className="ss-btn"
      >
        {connecting && (
          <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
        )}
        {connecting
          ? "Finding leagues"
          : savedMode
            ? "Find their leagues"
            : "Find my leagues"}
      </button>
      {typedError && (
        <p
          id={`${baseId}-connect-error`}
          role="alert"
          className="w-full text-sm font-medium text-ink"
        >
          {typedError}
        </p>
      )}
    </form>
  );

  // The season the list was read for, not the one now typed in the form.
  const listLabel = theirName
    ? `${listFor?.season ?? season} leagues for @${theirName}`
    : `Your ${listFor?.season ?? season} leagues`;
  const foundCount = leagues
    ? `${leagues.length} ${leagues.length === 1 ? "league" : "leagues"}${theirName ? ` for @${theirName}` : ""}.`
    : "";

  const results = (
    <>
      <LeagueViewStatus sentence={pending ? `Loading the comparison for ${theirName ? `the team of @${theirName}` : "your team"}` : null} />
      {pickError && (
        <p
          role="alert"
          className={`${resultsGap} border-t border-line-soft pt-3 text-sm font-medium text-ink`}
        >
          {pickError}
        </p>
      )}

      {leagues && leagues.length > 0 && (
        <div className={resultsGap}>
          <h4
            ref={headingRef}
            tabIndex={-1}
            className="ss-label font-semibold text-ink-subtle"
          >
            {listLabel}
          </h4>
          <LeagueChoiceList
            label={listLabel}
            choices={choices}
            value={picked}
            onChange={setPicked}
            logoSize={40}
            className="mt-2"
          />
          <button
            type="button"
            // aria-disabled, so focus stays here while the league is applied.
            aria-disabled={!pickedLeague || busy || undefined}
            onClick={() => {
              if (pickedLeague && !busy) void applyLeague(pickedLeague);
            }}
            className="ss-btn ss-btn-violet mt-3"
          >
            {syncingLeagueId !== null && (
              <Loader2
                aria-hidden="true"
                className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
              />
            )}
            {pickedLeague && !pickedLeague.synced
              ? "Sync and use this league"
              : "Use this league"}
          </button>
        </div>
      )}
    </>
  );

  if (savedMode) {
    // The card IS the collapsed block here, so there is no dashed "Connect a
    // league" box around it and no second heading above it.
    let status: IdentityCardStatus = "idle";
    let statusMessage: string | null = null;
    if (syncingLeagueId !== null) {
      statusMessage = syncingHeld
        ? "Checking that league for roster changes."
        : "Reading that league from Sleeper. This takes a few seconds.";
    } else if (connecting) {
      status = "loading";
      statusMessage = loadingTyped ? "Looking that username up." : "Loading your leagues.";
    } else if (connectError && connectRetryable) {
      // A failure that is not about the reader's handle. The card stays, the
      // form stays closed, and Retry re-runs the same lookup.
      status = "throttled";
      statusMessage = connectError;
    } else if (connectError) {
      // "failed" opens the form on its own, which is the right move for every
      // OTHER way this call can fail: a handle Sleeper no longer knows, a
      // season with nothing in it, and a reader who wants a leaguemate's
      // leagues instead all end at the same box.
      status = "failed";
      statusMessage = connectError;
    } else if (leagues && !pending && !typedError) {
      // Quiet while the page loads and beside a typed name's own error, so the
      // same count is not announced a second time.
      statusMessage = `Loaded ${foundCount}`;
    }

    return (
      <section
        aria-label="Connected league"
        id="start-sit-league"
        tabIndex={-1}
        className="space-y-2"
      >
        <SleeperHandleGate
          state={handleGate}
          toolName="the Beacon Breakdown"
          nextPath={applyHrefBase}
          headingLevel={3}
          status={status}
          statusMessage={statusMessage}
          onRetry={retry}
          showing={theirName ? { username: theirName, what: "leagues" } : null}
          actions={
            theirName ? (
              <button
                type="button"
                onClick={() => {
                  if (!busy) retry();
                }}
                aria-disabled={busy || undefined}
                className="ss-btn ss-btn-outline ss-btn-sm"
              >
                Show my own leagues
              </button>
            ) : null
          }
          compact
          renderForm={() => connectForm}
        />
        {results}
      </section>
    );
  }

  return (
    <section
      aria-labelledby={`${baseId}-heading`}
      id="start-sit-league"
      tabIndex={-1}
      className="border-t border-line pt-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3
            id={`${baseId}-heading`}
            className="flex items-center gap-1.5 text-base font-bold text-ink"
          >
            <Users aria-hidden="true" className="h-4 w-4" />
            Answer this for your actual team
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-ink-muted">
            Connect a Sleeper league and we will score every player under
            your league&apos;s own rules, then work out how many points each
            one really adds to your starting lineup.
          </p>
        </div>
        {!open && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-expanded={false}
            aria-controls={`${baseId}-form`}
            className="ss-btn ss-btn-outline"
          >
            Connect a league
          </button>
        )}
      </div>

      <div id={`${baseId}-form`}>
        {open && (
          <>
            {/* The gate renders the lookup form and, under it, the sign-in link
                for a guest or the separate save form for a signed-in reader
                who has saved nothing. */}
            <SleeperHandleGate
              state={handleGate}
              toolName="the Beacon Breakdown"
              nextPath={applyHrefBase}
              headingLevel={3}
              renderForm={() => connectForm}
              className="mt-4"
            />

            <p aria-live="polite" className="sr-only">
              {connecting ? "Looking that username up." : ""}
              {leagues && !connecting && !pending && !typedError ? `Found ${foundCount}` : ""}
              {syncingLeagueId
                ? syncingHeld
                  ? " Checking that league for roster changes."
                  : " Reading that league from Sleeper. This takes a few seconds."
                : ""}
            </p>

            {results}
          </>
        )}
      </div>
    </section>
  );
}
