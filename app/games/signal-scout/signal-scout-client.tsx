"use client";

/**
 * Client root for the Signal Scout game (Phase 4 slice 1: state machine,
 * status bar, and start/resume flow only). Plain useState, no Zustand,
 * mirroring the On The Clock cockpit's per-operation loading/error pairs
 * (see app/tools/on-the-clock/on-the-clock-client.tsx).
 *
 * ANTI-CHEAT NOTE: this file never imports anything from
 * lib/signal-scout/round-engine as a value, only as types (erased at build).
 * The round state below is exactly what the server DTOs hand back; nothing
 * target-related exists here before a round completes.
 *
 * Hint purchase (SS-T026), guess submission, and skip (SS-T027) are wired.
 * The "active" phase below renders a minimal, real (not lorem) scouting
 * file from the DTO fields that already exist, with TODOs marking the
 * follow-up tasks that replace each remaining stub.
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { AlertTriangle, Crosshair, OctagonX, Radar } from "lucide-react";
import type {
  ActiveRoundDto,
  CompletedRoundDto,
  CompletedStatus,
  SignalScoutStreaks,
} from "@/lib/signal-scout/round-engine";
import type { SignalTierKey } from "@/lib/signal-scout/scoring";
import {
  startRound as requestStartRound,
  fetchRound,
  purchaseHint as requestPurchaseHint,
  submitGuess as requestSubmitGuess,
  skipRound as requestSkipRound,
  type ApiErrorCode,
  type SearchPlayerResult,
} from "@/lib/signal-scout/client";
import { needsResync, readActiveResync, RESYNC_FAILED, type RoundAction } from "@/lib/signal-scout/resync";
import { applyRoundOutcomeToStreaks, currentEasternGameDate } from "@/lib/signal-scout/streaks";
import { useStepScroll } from "@/lib/use-step-scroll";
import { trackEvent } from "@/lib/analytics";
import { SignalScoutStatusBar } from "./status-bar";
import { MysteryProfileCard } from "./mystery-profile-card";
import { MissionHeader } from "./mission-header";
import { ScoutSectionHead } from "./scout-section-head";
import { ClueGrid } from "./clue-grid";
import { HintControls } from "./hint-controls";
import { GuessCombobox } from "./guess-combobox";
import { BadReads } from "./bad-reads";
import { BurnConfirmDialog } from "./burn-confirm-dialog";
import { SkipConfirmDialog } from "./skip-confirm-dialog";
import { ScoreMeter } from "./score-meter";
import { BurnedBanner } from "./burned-banner";
import { ResultCard } from "./result-card";
import { RoundError } from "./round-error";

type GamePhase = "idle" | "active" | "completed" | "guest_limit" | "offline";

/**
 * The game area. A new phase opens at the top of the page, but focus has to
 * land on the game itself: the page top is the site header, and a screen
 * reader left there hears nothing about the round that just started.
 */
const STAGE_ID = "signal-scout-stage";

/** ClueGrid's heading: where focus goes when a refresh takes its own button away. */
const CLUES_HEADING_ID = "clue-grid-heading";

function badReadSentence(name: string, round: ActiveRoundDto): string {
  return `Bad Read. ${name} ruled out. ${round.wrongGuesses} of ${round.maxWrongGuesses} bad reads used. Score ${round.score}.`;
}

const EMPTY_STREAKS: SignalScoutStreaks = {
  currentSignalStreak: 0,
  bestSignalStreak: 0,
  currentDailyStreak: 0,
  bestDailyStreak: 0,
};

function isCompletedRound(round: ActiveRoundDto | CompletedRoundDto): round is CompletedRoundDto {
  return "status" in round;
}

// My Scout Record panel data (plan section 3), mirrored server-side from the
// camelCase shape /api/games/signal-scout/me/stats already returns, minus
// the fields the panel does not render (timestamps, hint/wrong-guess totals,
// hidden flag). Server-resolved once on page.tsx; never fetched client-side.
export interface MyScoutStats {
  totalPoints: number;
  roundsPlayed: number;
  roundsWon: number;
  roundsSolvedLate: number;
  roundsFailed: number;
  roundsSkipped: number;
  bestSignalStreak: number;
  bestDailyStreak: number;
}

export interface SignalScoutClientProps {
  /**
   * The page masthead, rendered by the server and handed in as a slot.
   *
   * It shows before a round and while the game is unavailable, and it goes
   * away the moment a round is live: mid-round, a headline explaining what
   * Signal Scout is sits between the player and a running clock. Same call
   * On The Clock makes with the draft room's hero.
   */
  masthead: ReactNode;
  initialRound: ActiveRoundDto | null;
  isAuthenticated: boolean;
  initialStreaks: SignalScoutStreaks | null;
  guestRoundsRemaining: number | null;
  guestPlayEnabled: boolean;
  guestDailyLimit: number;
  maxWrongGuesses: number;
  // The LIVE scoring.starting_score setting, used only to scale the score
  // meter's fill percentage. The round's own frozen snapshot governs actual
  // scoring server-side, so a mid-round admin change to this setting can
  // only make the meter's scale drift cosmetically, never the real score.
  startingScore: number;
  // The LIVE scoring.wrong_guess_penalty setting, used only in the guess
  // combobox help copy. Same cosmetic-drift caveat as startingScore: the
  // frozen snapshot governs the real penalty server-side.
  wrongGuessPenalty: number;
  // The LIVE reveal.show_player_images setting, passed straight to the
  // result card. Only affects the completed-round reveal, never anything
  // pre-completion, so it carries no anti-cheat weight.
  showPlayerImages: boolean;
}

export function SignalScoutClient({
  masthead,
  initialRound,
  isAuthenticated,
  initialStreaks,
  guestRoundsRemaining,
  guestPlayEnabled,
  guestDailyLimit,
  maxWrongGuesses,
  startingScore,
  wrongGuessPenalty,
  showPlayerImages,
}: SignalScoutClientProps) {
  const [round, setRound] = useState<ActiveRoundDto | CompletedRoundDto | null>(initialRound);
  const [phase, setPhase] = useState<GamePhase>(() => {
    if (initialRound) return "active";
    if (!isAuthenticated && guestRoundsRemaining === 0) return "guest_limit";
    return "idle";
  });
  const [startLoading, setStartLoading] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  // Mirrors guestRoundsRemaining but stays live across the session: the
  // server counts round STARTS, so this decrements on a fresh start (never
  // on an active_round_exists resume) and feeds the status bar / CTAs below.
  // The initial-phase useState initializer above already ran once off the
  // raw prop, which is fine since it only needs the value at first paint.
  const [guestRoundsLeft, setGuestRoundsLeft] = useState<number | null>(guestRoundsRemaining);

  // Session-scoped guest streaks (plan section 6: guests never persist
  // streaks server-side). Starts at zero every page load; advanced via
  // applyGuestStreakOutcome (below) whenever a guest round completes.
  // Logged-in streaks instead come from the round DTO (round.streaks) or
  // the server-resolved initialStreaks.
  const [guestStreaks, setGuestStreaks] = useState<SignalScoutStreaks>(EMPTY_STREAKS);
  const [guestLastPlayedDate, setGuestLastPlayedDate] = useState<string | null>(null);

  const [announcement, setAnnouncement] = useState("");
  const announce = useCallback((message: string) => setAnnouncement(message), []);

  // Set after a hint purchase so ClueGrid can mark the newest cell and move
  // focus to it (see handlePurchaseHint below).
  const [newestClueKey, setNewestClueKey] = useState<string | null>(null);

  const [hintPendingTier, setHintPendingTier] = useState<SignalTierKey | null>(null);
  const [hintError, setHintError] = useState<string | null>(null);
  // Non-null while the burn-confirmation dialog is open; identifies which
  // tier the confirmation is for.
  const [burnDialogTier, setBurnDialogTier] = useState<SignalTierKey | null>(null);

  const [guessPending, setGuessPending] = useState(false);
  const [guessError, setGuessError] = useState<string | null>(null);
  const [skipPending, setSkipPending] = useState(false);
  // Skipping is irreversible (no score, streak reset) and the server does not
  // ask twice, so the button opens this confirmation rather than skipping.
  const [skipDialogOpen, setSkipDialogOpen] = useState(false);
  // Which error offers to read the round again, or null.
  const [refreshFor, setRefreshFor] = useState<"hint" | "guess" | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // The round on screen now, for a refetch that started under an older one.
  const roundRef = useRef(round);
  useEffect(() => {
    roundRef.current = round;
  }, [round]);

  const handleStartRound = useCallback(async () => {
    setStartLoading(true);
    setStartError(null);
    setHintError(null);
    setGuessError(null);
    setRefreshFor(null);

    const result = await requestStartRound();
    if (result.ok) {
      trackEvent("tool_use", { tool: "signal_scout" });
      setRound(result.data.round);
      setPhase("active");
      setStartLoading(false);
      announce("New signal locked. Scouting file open.");
      // The server counts this as a round START, so decrement the guest
      // counter here. A resume (the active_round_exists branch below) never
      // reaches this line, since it did not start a new round.
      if (!isAuthenticated) {
        setGuestRoundsLeft((prev) => (prev === null ? prev : Math.max(0, prev - 1)));
      }
      return;
    }

    if (result.code === "active_round_exists" && result.roundId) {
      // A resume, never surfaced as an error: the caller already has a live
      // round (e.g. a second tab, or a reload that raced the round-start
      // response), so fetch it and drop straight into the game.
      const resumed = await fetchRound(result.roundId);
      if (resumed.ok) {
        setRound(resumed.data.round);
        setPhase(isCompletedRound(resumed.data.round) ? "completed" : "active");
        setStartLoading(false);
        return;
      }
      setStartError(resumed.message);
      setStartLoading(false);
      return;
    }

    if (result.code === "guest_limit_reached") {
      setPhase("guest_limit");
      setStartLoading(false);
      return;
    }

    if (result.code === "game_disabled" || result.code === "pool_empty") {
      setPhase("offline");
      setStartLoading(false);
      return;
    }

    // rate_limited and anything else: stay on the current phase with a
    // retryable error message.
    setStartError(result.message);
    setStartLoading(false);
  }, [announce, isAuthenticated]);

  const activeRound = round && !isCompletedRound(round) ? round : null;
  const completedRound = round && isCompletedRound(round) ? round : null;

  // Focus management (plan section 26): move focus to the result heading the
  // moment the phase transitions INTO "completed", not on every render while
  // it stays completed. The double rAF lets the completed-phase markup paint
  // first so the heading actually exists in the DOM when focus() runs.
  // Each phase replaces the whole screen, but the URL never changes, so nothing
  // moves the scroll position on its own. Starting the next round from the
  // button at the bottom of a result used to leave the reader down there,
  // staring at the middle of a round they had not seen the top of. A round is
  // a new place rather than an answer to a question, so it opens at the top.
  // "completed" opts out: the focus move below already puts them on the result
  // heading, and two scrolls in one frame is worse than one.
  useStepScroll(phase === "completed" ? null : phase, { focusId: STAGE_ID });

  const previousPhaseRef = useRef<GamePhase>(phase);
  useEffect(() => {
    if (phase === "completed" && previousPhaseRef.current !== "completed") {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          document.getElementById("signal-scout-result-heading")?.focus();
        });
      });
    }
    previousPhaseRef.current = phase;
  }, [phase]);

  const signalStreak = isAuthenticated
    ? (activeRound?.streaks?.currentSignalStreak ??
      completedRound?.streaks?.currentSignalStreak ??
      initialStreaks?.currentSignalStreak ??
      0)
    : guestStreaks.currentSignalStreak;
  const dailyStreak = isAuthenticated
    ? (activeRound?.streaks?.currentDailyStreak ??
      completedRound?.streaks?.currentDailyStreak ??
      initialStreaks?.currentDailyStreak ??
      0)
    : guestStreaks.currentDailyStreak;

  // Guest streaks never touch the DB (plan section 6); apply the same pure
  // math the server uses (lib/signal-scout/streaks.ts) to the session-scoped
  // guest state whenever a guest round completes. CompletedStatus and
  // streaks.ts's RoundOutcome are the same four-value union, so the status
  // passes straight through as the outcome.
  const applyGuestStreakOutcome = useCallback(
    (status: CompletedStatus) => {
      const gameDate = currentEasternGameDate();
      const next = applyRoundOutcomeToStreaks({
        outcome: status,
        gameDate,
        current: {
          currentSignalStreak: guestStreaks.currentSignalStreak,
          bestSignalStreak: guestStreaks.bestSignalStreak,
          currentDailyStreak: guestStreaks.currentDailyStreak,
          bestDailyStreak: guestStreaks.bestDailyStreak,
          lastPlayedDate: guestLastPlayedDate,
        },
      });
      setGuestStreaks({
        currentSignalStreak: next.currentSignalStreak,
        bestSignalStreak: next.bestSignalStreak,
        currentDailyStreak: next.currentDailyStreak,
        bestDailyStreak: next.bestDailyStreak,
      });
      setGuestLastPlayedDate(next.lastPlayedDate);
    },
    [guestStreaks, guestLastPlayedDate],
  );

  const focusClue = useCallback((clueKey: string) => {
    // Deferred so this runs after SlideUpDialog's own focus-restore
    // effect: closing the dialog flips its `open` prop false, and
    // SlideUpDialog returns focus to the element that was focused before it
    // opened as part of that same update. A short timeout lets that restore
    // land first before we move focus again; harmless when the dialog was
    // never open.
    setTimeout(() => {
      document.getElementById(`clue-cell-${clueKey}`)?.focus();
    }, 120);
  }, []);

  /**
   * Reads the round again and shows whatever the server has, finished or not.
   * Returns the newest copy when it is still being played. Null means there
   * is nothing more to say: the round is over, or the screen has already moved
   * on from it.
   */
  const refetchRound = useCallback(
    async (before: ActiveRoundDto) => {
      const refetched = await fetchRound(before.roundId);
      const current = roundRef.current;
      if (!current || current.roundId !== before.roundId || isCompletedRound(current)) return null;
      if (!refetched.ok) return { ok: false as const, code: refetched.code, message: refetched.message };

      const next = refetched.data.round;
      if (isCompletedRound(next)) {
        setRound(next);
        setHintError(null);
        setGuessError(null);
        setRefreshFor(null);
        setPhase("completed");
        if (!isAuthenticated) applyGuestStreakOutcome(next.status);
        return null;
      }
      // A score only falls and clues and strikes only add up, so a copy that says
      // otherwise was read before something the screen already shows.
      const older =
        next.score > current.score ||
        next.wrongGuesses < current.wrongGuesses ||
        next.revealedClues.length < current.revealedClues.length;
      if (!older) setRound(next);
      return { ok: true as const, after: older ? current : next };
    },
    [isAuthenticated, applyGuestStreakOutcome],
  );

  /** After a hint, guess or skip that failed in a way the server may know more about. */
  const resyncAfterFailure = useCallback(
    async (
      action: RoundAction,
      failure: { code: ApiErrorCode; message: string },
      before: ActiveRoundDto,
      guessedPlayer?: SearchPlayerResult,
    ) => {
      const slot = action === "hint" ? "hint" : "guess";
      const showError = slot === "hint" ? setHintError : setGuessError;
      const refetched = await refetchRound(before);
      if (!refetched) return;
      if (!refetched.ok) {
        const missing = refetched.code === "not_found";
        showError(missing ? refetched.message : RESYNC_FAILED[action]);
        setRefreshFor(missing ? null : slot);
        return;
      }

      const { after } = refetched;
      const reading = readActiveResync({
        action,
        ...failure,
        before,
        after,
        guessedPlayerId: guessedPlayer?.id,
      });
      if (reading.newClueKey) setNewestClueKey(reading.newClueKey);
      if (reading.message) {
        showError(reading.message);
        setRefreshFor(reading.offerRefresh ? slot : null);
      }
      if (action === "guess" && guessedPlayer && !reading.message) {
        announce(badReadSentence(guessedPlayer.name, after));
      } else if (after.score !== before.score && !after.burned) {
        // As on an ordinary purchase, the banner speaks for a burned signal.
        announce(`Score ${after.score} of ${startingScore}.`);
      }
      if (action === "hint" && reading.newClueKey) focusClue(reading.newClueKey);
    },
    [refetchRound, announce, focusClue, startingScore],
  );

  const focusCluesHeading = useCallback(() => {
    const heading = document.getElementById(CLUES_HEADING_ID);
    heading?.setAttribute("tabindex", "-1");
    heading?.focus();
  }, []);

  const handleRefreshRound = useCallback(async () => {
    if (!activeRound || refreshing || hintPendingTier || guessPending || skipPending) return;
    setRefreshing(true);
    const showError = refreshFor === "hint" ? setHintError : setGuessError;
    // Emptied so that the same failure twice is spoken twice. The button stays.
    showError("");
    // Emptied so that the same score twice is spoken twice.
    announce("");
    const refetched = await refetchRound(activeRound);
    setRefreshing(false);
    if (!refetched) return;
    if (!refetched.ok) {
      // The alert speaks this, so it is not announced a second time.
      showError(refetched.message);
      if (refetched.code === "not_found") {
        setRefreshFor(null);
        // The button that was pressed is gone.
        focusCluesHeading();
      }
      return;
    }

    const { after } = refetched;
    setHintError(null);
    setGuessError(null);
    setRefreshFor(null);
    announce(
      `Round refreshed. Score ${after.score} of ${startingScore}. ${after.wrongGuesses} of ${after.maxWrongGuesses} bad reads used.`,
    );
    // The button that was pressed is gone, so focus goes to the clue that
    // opened, or to the clue heading.
    const known = new Set(activeRound.revealedClues.map((clue) => clue.clueKey));
    const opened = after.revealedClues.find((clue) => !known.has(clue.clueKey));
    if (opened) {
      setNewestClueKey(opened.clueKey);
      focusClue(opened.clueKey);
    } else {
      focusCluesHeading();
    }
  }, [
    activeRound,
    refreshFor,
    refreshing,
    hintPendingTier,
    guessPending,
    skipPending,
    refetchRound,
    announce,
    startingScore,
    focusClue,
    focusCluesHeading,
  ]);

  const handlePurchaseHint = useCallback(
    async (tier: SignalTierKey, confirmBurn: boolean) => {
      if (!activeRound) return;
      // Defense in depth: HintControls already disables every tier button
      // while one purchase is pending, but guard here too in case a stale
      // click event slips through.
      if (hintPendingTier || refreshing) return;

      setHintPendingTier(tier);
      setHintError(null);
      setRefreshFor(null);

      const result = await requestPurchaseHint(activeRound.roundId, tier, confirmBurn);

      if (result.ok) {
        const { clue, scoreAvailable, burned, tierPurchasesRemaining, lockedCounts } = result.data;
        setRound((prev) => {
          if (!prev || isCompletedRound(prev)) return prev;
          return {
            ...prev,
            revealedClues: [...prev.revealedClues, clue],
            score: scoreAvailable,
            burned,
            lockedCounts,
            purchasesRemaining: tierPurchasesRemaining,
          };
        });
        setNewestClueKey(clue.clueKey);
        // The clue content is announced by the focus move to the cell below,
        // and the burned case is announced by BurnedBanner's role="alert", so
        // the polite region only ever carries the score (or nothing when
        // burned) to avoid double speech.
        if (!burned) {
          announce(`Score ${scoreAvailable} of ${startingScore}.`);
        }
        setBurnDialogTier(null);
        setHintPendingTier(null);
        focusClue(clue.clueKey);
        return;
      }

      if (result.code === "burn_confirmation_required") {
        setHintPendingTier(null);
        // The server caught a stale client (score changed between render and
        // click). Not an error: open the same confirmation dialog the
        // client-side check would have opened.
        setBurnDialogTier(tier);
        return;
      }

      // Every other failure closes the burn dialog if it was open: leaving it
      // up with a stale (or, post-completion, zeroed) cost/score pairing over
      // an error banner or the result card is worse than closing it.
      setBurnDialogTier(null);

      // The buttons stay off until the round has been read again, so a second
      // clue cannot be bought on top of one the player has not seen.
      if (needsResync(result.code)) await resyncAfterFailure("hint", result, activeRound);
      else setHintError(result.message);
      setHintPendingTier(null);
    },
    [activeRound, hintPendingTier, refreshing, announce, startingScore, focusClue, resyncAfterFailure],
  );

  const handleBuyClick = useCallback(
    (tier: SignalTierKey) => {
      if (!activeRound) return;
      if (activeRound.tierCosts[tier] >= activeRound.score) {
        setBurnDialogTier(tier);
        return;
      }
      void handlePurchaseHint(tier, false);
    },
    [activeRound, handlePurchaseHint],
  );

  const handleConfirmBurn = useCallback(() => {
    if (!burnDialogTier) return;
    void handlePurchaseHint(burnDialogTier, true);
  }, [burnDialogTier, handlePurchaseHint]);

  const handleSubmitGuess = useCallback(
    async (player: SearchPlayerResult) => {
      if (!activeRound || guessPending || skipPending || refreshing) return;

      setGuessPending(true);
      setGuessError(null);
      setRefreshFor(null);

      const result = await requestSubmitGuess(activeRound.roundId, player.id);

      if (result.ok) {
        const nextRound = result.data.round;
        setRound(nextRound);
        setGuessPending(false);

        if (isCompletedRound(nextRound)) {
          setPhase("completed");
          if (!isAuthenticated) applyGuestStreakOutcome(nextRound.status);
          // No polite announce here: the ResultCard mounts an sr-only
          // role="alert" node carrying the outcome (plan section 26 wants
          // result states on the assertive channel), and announcing here too
          // would double-read it.
        } else {
          announce(badReadSentence(player.name, nextRound));
        }
        return;
      }

      if (needsResync(result.code)) await resyncAfterFailure("guess", result, activeRound, player);
      else setGuessError(result.message);
      setGuessPending(false);
    },
    [
      activeRound,
      guessPending,
      skipPending,
      refreshing,
      isAuthenticated,
      applyGuestStreakOutcome,
      announce,
      resyncAfterFailure,
    ],
  );

  const handleSkipRound = useCallback(async () => {
    if (!activeRound || guessPending || skipPending || refreshing) return;

    setSkipPending(true);
    setGuessError(null);
    setRefreshFor(null);

    const result = await requestSkipRound(activeRound.roundId);

    // The dialog is rendered outside the phase branches, so it would sit open
    // over the result card once the skip lands. Closed on every outcome, not
    // just success: a failure surfaces in the answer panel's error slot, which
    // is behind the dialog.
    setSkipDialogOpen(false);

    if (result.ok) {
      const nextRound = result.data.round;
      setRound(nextRound);
      setPhase("completed");
      setSkipPending(false);
      if (!isAuthenticated) applyGuestStreakOutcome(nextRound.status);
      // No polite announce: ResultCard's sr-only role="alert" node carries
      // the outcome on the assertive channel (see handleSubmitGuess).
      return;
    }

    if (needsResync(result.code)) await resyncAfterFailure("skip", result, activeRound);
    else setGuessError(result.message);
    setSkipPending(false);
  }, [
    activeRound,
    guessPending,
    skipPending,
    refreshing,
    isAuthenticated,
    applyGuestStreakOutcome,
    resyncAfterFailure,
  ]);

  // Before a round, and when there is no round to be had. Once one is live the
  // masthead steps aside, and it stays aside through the reveal so the result
  // is what fills the screen.
  const showMasthead =
    phase === "idle" || phase === "guest_limit" || phase === "offline";

  return (
    <div id={STAGE_ID} className="space-y-6 scroll-mt-24">
      <div aria-live="polite" role="status" className="sr-only">
        {announcement}
      </div>

      {showMasthead && masthead}
      {/* The masthead carries the page h1 before a round. Once it steps aside
          the mission header takes both its place and its h1, so the page always
          has exactly one, and the heading below names the game itself at both
          times, which is what keeps the round's own headings from skipping a
          level. */}
      {!showMasthead && (
        <MissionHeader variant={phase === "completed" ? "complete" : "active"} />
      )}
      <h2 className="sr-only">Play Signal Scout</h2>

      <SignalScoutStatusBar
        score={round ? round.score : null}
        signalStreak={signalStreak}
        dailyStreak={dailyStreak}
        wrongGuesses={round?.wrongGuesses ?? 0}
        maxWrongGuesses={round?.maxWrongGuesses ?? maxWrongGuesses}
        burned={round?.burned ?? false}
        isAuthenticated={isAuthenticated}
        guestRoundsRemaining={isAuthenticated ? null : guestRoundsLeft}
      />

      {startError && (
        <div
          role="alert"
          className="flex items-start gap-2 border border-signal-danger px-4 py-3 text-sm text-signal-danger"
        >
          <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{startError}</span>
        </div>
      )}

      {phase === "idle" && (
        <div className="space-y-6">
          <div>
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="flex h-11 w-11 shrink-0 items-center justify-center text-accent"
              >
                <Radar className="h-6 w-6" />
              </span>
              <div className="min-w-0">
                <p className="ss-kicker">
                  Ready when you are
                </p>
                <h3 className="ss-display mt-2 text-[22px] text-ink sm:text-[24px]">
                  Lock onto a signal
                </h3>
              </div>
            </div>
            <p className="mt-4 text-base leading-relaxed text-ink-muted">
              Every round hides one player behind a handful of starter clues. Buy hints
              to reveal more, then name the player before the signal burns out.
            </p>

            <div className="mt-6">
              {!isAuthenticated && !guestPlayEnabled ? (
                <>
                  <p className="text-sm text-ink-muted">Guest play is off right now. Sign in to scout.</p>
                  <Link
                    href="/login"
                    className="mt-3 ss-btn ss-btn-violet"
                  >
                    Sign in
                  </Link>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleStartRound()}
                  disabled={startLoading}
                  aria-busy={startLoading}
                  className="ss-btn ss-btn-lamp w-full min-h-14 sm:w-auto"
                >
                  {startLoading ? "Locking onto a signal..." : "Start scouting"}
                </button>
              )}
            </div>
          </div>

        </div>
      )}

      {/* No panel around the round any more. Every section inside it now
          carries its own rule and header, and wrapping the set in a box
          would put a box inside a box. It also means the guess combobox's listbox can no longer
          be clipped by an ancestor's overflow-hidden. */}
      {phase === "active" && activeRound && (
        <div>
          <h3 className="sr-only">Active round</h3>

          <MysteryProfileCard />

          <ClueGrid clues={activeRound.revealedClues} newestClueKey={newestClueKey} highlight />

          {hintError !== null && (
            <RoundError
              message={hintError}
              onRefresh={refreshFor === "hint" ? () => void handleRefreshRound() : undefined}
              refreshing={refreshing}
            />
          )}

          <HintControls
            score={activeRound.score}
            burned={activeRound.burned}
            lockedCounts={activeRound.lockedCounts}
            purchasesRemaining={activeRound.purchasesRemaining}
            tierCosts={activeRound.tierCosts}
            pendingTier={hintPendingTier}
            disabled={refreshing}
            onBuy={handleBuyClick}
          />

          {activeRound.burned && <BurnedBanner />}

          {/* The answer panel: deliberately NOT styled like the clue panel it
              sits below. Clues are a ruled sheet you read; this
              is the ruled section you act on, with the lamp play button as the
              round's live call to action.

              NO overflow-hidden here, unlike the clue panel: the combobox's
              results listbox is absolutely positioned and would be clipped by
              it. */}
          <section
            aria-labelledby="signal-scout-answer-heading"
            className="relative mt-12"
          >
            <ScoutSectionHead
              icon={Crosshair}
              eyebrow="Name them"
              title="Make the call"
              id="signal-scout-answer-heading"
              tone="purple"
            />

            {guessError !== null && (
              <RoundError
                message={guessError}
                onRefresh={refreshFor === "guess" ? () => void handleRefreshRound() : undefined}
                refreshing={refreshing}
              />
            )}

            <div className="mt-3">
              <GuessCombobox
                disabled={guessPending || skipPending || refreshing}
                ruledOutIds={activeRound.badReads.map((b) => b.playerId)}
                wrongGuessPenalty={wrongGuessPenalty}
                onSelect={(player) => void handleSubmitGuess(player)}
              />
            </div>
          </section>

          <BadReads badReads={activeRound.badReads} />

          {/* The meter sits directly under the round's controls and above the
              skip action, so its docked home on mobile is the end of the game
              proper rather than the end of the card. Scrolling to it undocks
              it (see score-meter.tsx); everything below it is exit, not play. */}
          <ScoreMeter score={activeRound.score} startingScore={startingScore} burned={activeRound.burned} />

          {/* Skipping is the one irreversible thing on this screen, so it is
              styled as the destructive action it is (flare outline, never the
              lamp play button). It opens a confirmation instead of firing
              the skip on click. */}
          <div className="mt-12 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setSkipDialogOpen(true)}
              disabled={guessPending || skipPending || refreshing}
              aria-busy={skipPending}
              aria-haspopup="dialog"
              aria-expanded={skipDialogOpen}
              aria-describedby="signal-scout-skip-consequence"
              className="ss-btn ss-btn-outline border-signal-danger text-signal-danger"
            >
              <OctagonX aria-hidden="true" className="h-4 w-4 shrink-0" />
              {skipPending ? "Skipping..." : "Skip round"}
            </button>
            <span id="signal-scout-skip-consequence" className="text-xs text-ink-subtle">
              Ends the round with no score. Your Signal Streak resets.
            </span>
          </div>
        </div>
      )}

      {phase === "guest_limit" && (
        <div>
          <h3 className="ss-display text-[22px] text-ink sm:text-[24px]">
            You are out of signals for today
          </h3>
          <p className="mt-4 text-base leading-relaxed text-ink-muted">
            Guests get {guestDailyLimit} rounds per day (Eastern Time). An account is
            free and unlocks unlimited rounds, saved streaks, and leaderboards.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/login"
              className="ss-btn ss-btn-violet"
            >
              Create a free account
            </Link>
            <Link
              href="/login"
              className="ss-btn ss-btn-outline"
            >
              Sign in
            </Link>
          </div>
        </div>
      )}

      {phase === "offline" && (
        <div
          role="status"
          className="max-w-2xl py-12"
        >
          <p className="ss-kicker">Signal Scout</p>
          <h3 className="ss-display mt-2 text-[22px] text-ink sm:text-[24px]">Signal offline</h3>
          <p className="mt-4 text-base leading-relaxed text-ink-muted">
            Signal Scout is taking a breather. Check back soon.
          </p>
        </div>
      )}

      {phase === "completed" && completedRound && (
        <div className="space-y-6">
          <ResultCard
            round={completedRound}
            showPlayerImages={showPlayerImages}
            streaks={{ signalStreak, dailyStreak }}
          />

          {!isAuthenticated && guestRoundsLeft === 0 ? (
            <div>
              <h3 className="ss-display text-[22px] text-ink sm:text-[24px]">
                That is it for today, scout
              </h3>
              <p className="mt-4 text-base leading-relaxed text-ink-muted">
                Guests get {guestDailyLimit} rounds per day (Eastern Time). A free account
                unlocks unlimited rounds, saved streaks, and leaderboards.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  href="/login"
                  className="ss-btn ss-btn-violet"
                >
                  Create a free account
                </Link>
                <Link
                  href="/login"
                  className="ss-btn ss-btn-outline"
                >
                  Sign in
                </Link>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void handleStartRound()}
                disabled={startLoading}
                aria-busy={startLoading}
                className="ss-btn ss-btn-lamp w-full min-h-14 sm:w-auto"
              >
                {startLoading ? "Locking onto a signal..." : "Next round"}
              </button>
              {!isAuthenticated && guestRoundsLeft !== null && guestRoundsLeft > 0 && (
                <span className="text-xs text-ink-subtle">
                  {guestRoundsLeft} guest round{guestRoundsLeft === 1 ? "" : "s"} left today.
                </span>
              )}
            </div>
          )}
        </div>
      )}

      <BurnConfirmDialog
        open={burnDialogTier !== null}
        tier={burnDialogTier}
        cost={burnDialogTier && activeRound ? activeRound.tierCosts[burnDialogTier] : 0}
        score={activeRound?.score ?? 0}
        pending={hintPendingTier !== null && hintPendingTier === burnDialogTier}
        onConfirm={handleConfirmBurn}
        onClose={() => setBurnDialogTier(null)}
      />

      {/* Gated on activeRound as well as its own open flag: without that, a
          round that completes underneath the dialog (a guess landing in
          another tab) would leave a confirmation open for a round that can no
          longer be skipped. */}
      <SkipConfirmDialog
        open={skipDialogOpen && activeRound !== null}
        pending={skipPending}
        onConfirm={() => void handleSkipRound()}
        onClose={() => setSkipDialogOpen(false)}
      />
    </div>
  );
}
