"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  ArrowLeftRight,
  ChevronRight,
  Loader2,
  LogIn,
} from "lucide-react";
import Link from "next/link";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useStepScroll } from "@/lib/use-step-scroll";
import type { PublicOffer } from "@/lib/commerce/public-offer";
import { TradeReviewOffer } from "@/components/commerce/trade-review-offer";
import { tradeReviewHref } from "@/components/commerce/review-href";
import { SleeperHandleGate } from "@/components/sleeper-handle/handle-gate";
import { pickGateSlot } from "@/components/sleeper-handle/gate-slot";
import { SleeperUsernameForm } from "@/components/sleeper-handle/sleeper-username-form";
import {
  INVALID_HANDLE_MESSAGE,
  normalizeSleeperHandle,
} from "@/lib/sleeper-handle/validate";
import { LeagueChoiceList } from "@/components/league-choice-list";
import type { SavedSleeperHandle } from "@/lib/sleeper-handle/types";
import type { BuilderView } from "@/lib/signal-check/builder-view";
import { NO_VERDICT_REASON } from "@/lib/trade-grading/partial";
import { currentSection, trackEvent } from "@/lib/analytics";
import { TradeResult, type ResultAssetMetaBySide } from "./trade-result";
import {
  listImportLeagues,
  listLeagueTrades,
  importAndAnalyze,
  type ImportLeague,
  type ImportTrade,
  type ImportTradeTeam,
} from "./import-actions";
import { importGateState } from "./import-gate-state";
import { useLinkLeave } from "@/components/trade-builder/use-link-leave";

/** The trade list, named so choosing a league can land the reader on it. */
const TRADE_LIST_ID = "sc-import-trades";

/** Said when a request never came back, so a dropped connection keeps the panel. */
const UNREACHABLE =
  "We could not reach the server. Check your connection and try again.";
const NO_LINK = "We could not create a share link right now. Try again.";

function teamAssetsText(t: ImportTradeTeam): string {
  const parts: string[] = [];
  if (t.playerCount > 0)
    parts.push(`${t.playerCount} player${t.playerCount === 1 ? "" : "s"}`);
  if (t.pickCount > 0)
    parts.push(`${t.pickCount} pick${t.pickCount === 1 ? "" : "s"}`);
  return parts.join(", ") || "nothing";
}

/**
 * Inline Sleeper import for the Signal Check page. Adapts to auth state:
 *  - signed out: the sign-in button and the guest notice
 *  - signed in, no saved handle: look up a username, or save your own
 *  - signed in with a handle: the identity card, then pick a league and a
 *    trade card, which imports and analyzes it right here (no separate page).
 *
 * The identity piece of all three states renders through the shared
 * `SleeperHandleGate`, built from the panel's own handle state.
 *
 * Looking up a username lists that person's leagues here and saves nothing.
 * Without a lookup `listImportLeagues` reads the SAVED handle on the server.
 *
 * The panel is shown or hidden by the workspace around it, which swaps it in
 * for the trade builder. Every state therefore carries the same way back:
 * `onBack` returns the reader to the builder with the trade they were part way
 * through still intact.
 */
export function SleeperImportPanel({
  signedIn,
  initialUsername,
  onBack,
  reviewOffer = null,
  shareLinksEnabled = true,
}: {
  signedIn: boolean;
  initialUsername: string | null;
  onBack: () => void;
  /** The Trade Review, offered above an imported result; null when not for sale here. */
  reviewOffer?: PublicOffer | null;
  /** False when share links are switched off in admin: no share button. */
  shareLinksEnabled?: boolean;
}) {
  // The server render knows the handle; the panel starts with the name alone
  // and takes the rest (display name, avatar, Sleeper user id) off the first
  // league list, which resolves the same identity server-side anyway.
  const [handle, setHandle] = useState<SavedSleeperHandle | null>(
    initialUsername
      ? {
          username: initialUsername,
          sleeperUserId: null,
          displayName: null,
          avatar: null,
          verifiedAt: null,
        }
      : null,
  );

  const [leagues, setLeagues] = useState<ImportLeague[]>([]);
  const [leaguesLoaded, setLeaguesLoaded] = useState(false);
  const [leaguesError, setLeaguesError] = useState<string | null>(null);
  const [loadingLeagues, startLeagues] = useTransition();
  /** True while a pressed "Try again" is out, so the button stays mounted. */
  const [retrying, setRetrying] = useState(false);
  /** The league picker, and whether a retry still owes it the focus. */
  const pickerRef = useRef<HTMLDivElement>(null);
  const focusPickerRef = useRef(false);

  /** The person whose leagues are listed after a lookup. Null: the reader's own. */
  const [lookup, setLookup] = useState<{
    username: string;
    userId: string;
  } | null>(null);
  const [lookupName, setLookupName] = useState("");
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookingUp, startLookup] = useTransition();
  const lookupFormId = useId();

  const [leagueId, setLeagueId] = useState("");
  /**
   * The league whose trades are on screen, which is NOT the highlighted one.
   *
   * Selection moves on every arrow key in a radiogroup. Keying the scroll and
   * the trade section on `leagueId` therefore pulled focus out of the group on
   * the first Down press (useStepScroll focuses as well as scrolls, so league
   * two was unreachable) and mounted an empty trade list that said "No
   * completed trades found in this league yet" about a league nothing had
   * looked at yet. Both belong to the league that was actually loaded.
   */
  const [loadedLeagueId, setLoadedLeagueId] = useState("");
  const [trades, setTrades] = useState<ImportTrade[]>([]);
  const [tradesError, setTradesError] = useState<string | null>(null);
  /** The league whose trades are on their way, or "". */
  const [loadingTradesId, setLoadingTradesId] = useState("");
  const loadingTrades = loadingTradesId !== "";

  const [selectedTradeId, setSelectedTradeId] = useState("");
  const [view, setView] = useState<BuilderView | null>(null);
  const [assetMeta, setAssetMeta] = useState<ResultAssetMetaBySide | null>(
    null,
  );
  const [evidence, setEvidence] = useState<string[]>([]);
  const [notices, setNotices] = useState<string[]>([]);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  /** Counts fresh runs, so the offer above the result remounts per trade. */
  const [runCount, setRunCount] = useState(0);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);

  // Each counts up when the reader moves on, so an answer to a question they
  // have left is dropped in place of landing under somebody else's list.
  const listRun = useRef(0);
  const tradesRun = useRef(0);
  const analyzeRun = useRef(0);

  const resultRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  // The saved row behind the result on screen, and WHICH trade it belongs to. A
  // share link made for trade 1 must not send trade 2 to the checkout, so the id
  // is honored only while the same trade is selected.
  const [saved, setSaved] = useState<{
    tradeId: string;
    shareId: string;
  } | null>(null);
  const [ordering, setOrdering] = useState(false);
  // Counts each time the reader leaves the panel, by Back or off the page. An
  // order answered after that keeps its saved copy and opens no checkout.
  const departures = useRef(0);
  useEffect(() => () => void (departures.current += 1), []);
  useLinkLeave(ordering, departures);
  function goBack() {
    departures.current += 1;
    onBack();
  }

  /**
   * The Trade Review orders on a saved result. A reader who already made a share
   * link for this trade goes straight to the checkout; otherwise the trade is
   * saved as a PRIVATE copy first (an imported trade carries the league's real
   * team names, so ordering must not publish them) and the checkout opens when
   * the save lands.
   */
  function orderReview() {
    if (saved && saved.tradeId === selectedTradeId) {
      router.push(tradeReviewHref(saved.shareId) as Route);
      return;
    }
    if (analyzing || !selectedTradeId) return;
    setOrdering(true);
    void pickTrade(selectedTradeId, "order");
  }

  // Choosing a league is a question being answered, so land on the trades it
  // found rather than leaving the reader on the select they have finished
  // with. Clearing the league back to none moves nobody.
  useStepScroll(loadedLeagueId || null, { id: TRADE_LIST_ID });

  function loadLeagues() {
    setLeaguesError(null);
    const run = listRun.current;
    startLeagues(async () => {
      const res = await listImportLeagues().catch(() => ({
        ok: false as const,
        error: UNREACHABLE,
        needsUsername: false,
      }));
      if (run !== listRun.current) return;
      setRetrying(false);
      if (res.ok) {
        // The server resolved the identity to make this call, so take the full
        // handle back rather than showing a card with no face on it.
        setHandle(res.handle);
        setLeagues(res.leagues);
        setLeaguesLoaded(true);
        // One league is not a choice, so it is selected AND loaded. No arrow
        // key was involved, so the hazard the two-step exists for cannot apply.
        if (res.leagues.length === 1) {
          selectLeague(res.leagues[0].sleeperLeagueId);
          void loadLeagueTrades(res.leagues[0].sleeperLeagueId, undefined);
        }
      } else {
        focusPickerRef.current = false;
        if (res.needsUsername) setHandle(null);
        setLeaguesError(res.error);
        setLeaguesLoaded(true);
      }
    });
  }

  /**
   * The same load again. The alert is cleared on the way, so a second failure
   * with the same sentence is announced again.
   */
  function retryLeagues() {
    if (retrying || loadingLeagues) return;
    setRetrying(true);
    focusPickerRef.current = true;
    loadLeagues();
  }

  // A retry that worked removes the button the reader was on, so focus goes to
  // what it loaded: the first league, or the heading when there are none.
  useEffect(() => {
    if (!focusPickerRef.current || retrying || loadingLeagues || lookingUp)
      return;
    focusPickerRef.current = false;
    const picker = pickerRef.current;
    (
      picker?.querySelector<HTMLElement>("input") ??
      picker?.querySelector<HTMLElement>("p")
    )?.focus();
  }, [retrying, loadingLeagues, lookingUp]);

  // The panel only mounts once the reader asks for it, so load the league list
  // as soon as we have a handle to load it with.
  useEffect(() => {
    if (handle && !leaguesLoaded) loadLeagues();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handle?.username, leaguesLoaded]);

  /** List somebody else's leagues. Nothing is saved. */
  function lookUp() {
    const name = normalizeSleeperHandle(lookupName);
    if (!name) {
      setLookupError(INVALID_HANDLE_MESSAGE);
      return;
    }
    setLookupError(null);
    const run = listRun.current;
    startLookup(async () => {
      const res = await listImportLeagues({ username: name }).catch(() => ({
        ok: false as const,
        error: UNREACHABLE,
      }));
      if (run !== listRun.current) return;
      if (!res.ok || !res.handle.sleeperUserId) {
        setLookupError(
          res.ok ? "We could not look up that username just now." : res.error,
        );
        return;
      }
      clearList();
      setLookup({ username: name, userId: res.handle.sleeperUserId });
      setLeagues(res.leagues);
      setLeaguesLoaded(true);
      focusPickerRef.current = true;
      if (res.leagues.length === 1) {
        selectLeague(res.leagues[0].sleeperLeagueId);
        void loadLeagueTrades(
          res.leagues[0].sleeperLeagueId,
          res.handle.sleeperUserId,
        );
      }
    });
  }

  /** Back to the reader's own leagues, through the same load the panel opens with. */
  function showOwnLeagues() {
    clearList();
    setLookup(null);
    focusPickerRef.current = true;
    // The pressed button goes away with the lookup, so focus waits on the
    // list's name and moves to the list when it arrives.
    requestAnimationFrame(() =>
      pickerRef.current?.querySelector<HTMLElement>("p")?.focus(),
    );
  }

  function clearList() {
    listRun.current += 1;
    setLeagues([]);
    setLeaguesError(null);
    setLeaguesLoaded(false);
    setRetrying(false);
    focusPickerRef.current = false;
    selectLeague("");
  }

  /**
   * A handle was just saved. It may belong to a different Sleeper account, so
   * the league list, the trade list and any result on screen are all about
   * somebody else now and are cleared rather than left to look current.
   */
  function onHandleSaved(saved: SavedSleeperHandle) {
    setHandle(saved);
    setLookup(null);
    clearList();
  }

  function resetResult() {
    analyzeRun.current += 1;
    setAnalyzing(false);
    setOrdering(false);
    setView(null);
    setAssetMeta(null);
    setShareUrl(null);
    setEvidence([]);
    setNotices([]);
    setAnalyzeError(null);
  }

  /**
   * Choosing a row, which is deliberately NOT loading it.
   *
   * `LeagueChoiceList` is a real radiogroup, so arrow keys move between rows
   * AND change the selection. Loading on change would therefore run
   * `listLeagueTrades` (a full `pulseLeague`) once per arrow press, and a
   * keyboard reader could not reach the fifth league without starting four
   * league syncs. The `<select>` this replaced never had that problem, because
   * a platform picker commits on Enter. So the row is the choice and
   * "Load this league" is the action, matching the Beacon Breakdown picker.
   */
  function selectLeague(id: string) {
    setLeagueId(id);
    clearTrades();
  }

  function clearTrades() {
    tradesRun.current += 1;
    setLoadingTradesId("");
    setLoadedLeagueId("");
    setTrades([]);
    setTradesError(null);
    setSelectedTradeId("");
    resetResult();
  }

  /** The action. Only ever runs when the reader asked for it. */
  async function loadLeagueTrades(id: string, lookupUserId: string | undefined) {
    if (!id) return;
    clearTrades();
    const run = tradesRun.current;
    setLoadingTradesId(id);
    const res = await listLeagueTrades(id, lookupUserId).catch(() => ({
      ok: false as const,
      error: UNREACHABLE,
    }));
    if (run !== tradesRun.current) return;
    setLoadingTradesId("");
    if (res.ok) {
      setTrades(res.trades);
      setLoadedLeagueId(id);
    } else setTradesError(res.error);
  }

  /**
   * "run" analyzes a trade; "share" re-runs it and publishes a share link;
   * "order" re-runs it, saves a private copy and opens the Trade Review checkout.
   * A fresh run drops the previous trade's link and saved id, so neither can be
   * shown or ordered against a different trade.
   */
  async function pickTrade(tradeId: string, mode: "run" | "share" | "order" = "run") {
    if (analyzing) return;
    setSelectedTradeId(tradeId);
    setAnalyzeError(null);
    if (mode === "run") {
      setShareUrl(null);
      setSaved(null);
      setRunCount((n) => n + 1);
    }
    setAnalyzing(true);
    const run = ++analyzeRun.current;
    const departed = departures.current;
    const res = await importAndAnalyze({
      // The league the list on screen came from, not the highlighted row.
      sleeperLeagueId: loadedLeagueId,
      sleeperTransactionId: tradeId,
      makePublic: mode === "share",
      savePrivate: mode === "order",
      lookupUserId: lookup?.userId,
    }).catch(() => ({ ok: false as const, error: UNREACHABLE }));
    if (run !== analyzeRun.current) return;
    setAnalyzing(false);
    setOrdering(false);
    if (res.ok) {
      // The share-link and order requests re-run the same trade; count the first run only.
      if (mode === "run") trackEvent("tool_use", { tool: "signal_check" });
      setView(res.view);
      setAssetMeta(res.assetMeta);
      setEvidence(res.evidence);
      setNotices(res.notices);
      if (res.shareId) setSaved({ tradeId, shareId: res.shareId });
      if (mode === "share") {
        setShareUrl(res.shareUrl);
        // TradeResult moves focus to the share input when the link appears.
        if (!res.shareUrl) setAnalyzeError(res.saveError ?? NO_LINK);
      } else if (mode === "order") {
        if (!res.shareId) {
          setAnalyzeError(
            res.saveError ?? "We could not save this trade for review right now.",
          );
        } else if (departed === departures.current) {
          router.push(tradeReviewHref(res.shareId) as Route);
        }
      } else {
        requestAnimationFrame(() => resultRef.current?.focus());
      }
    } else {
      // A link or an order that failed leaves the verdict it was for on screen.
      if (mode === "run") {
        setView(null);
        setNotices([]);
      }
      setAnalyzeError(res.error);
    }
  }

  async function copyShare() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      trackEvent("share", {
        method: "copy_link",
        content_type: currentSection(),
      });
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard unavailable; the input is selectable as a fallback */
    }
  }

  // ---- The identity piece, through the shared gate -----------------------
  // One piece per state. A guest gets the sign-in button and no username
  // form (saving needs a session). A reader with nothing saved gets the lookup
  // form and the separate save form. A saved reader gets the identity card, with
  // the lookup behind its button.
  const gateState = importGateState(signedIn, handle);
  const lookupForm = (
    <SleeperUsernameForm
      idPrefix={lookupFormId}
      value={lookupName}
      onChange={setLookupName}
      onSubmit={lookUp}
      pending={lookingUp}
      error={lookupError}
      submitLabel="Find their leagues"
    />
  );
  const identity = (
    <>
      {signedIn && !handle && (
        <div className="mb-6">
          <PanelHeader
            title="Whose leagues?"
            description="Look up any Sleeper username to import one of their completed trades, or save your own. We never post anything to Sleeper, and your league details stay private."
          />
        </div>
      )}
      <SleeperHandleGate
        state={gateState}
        toolName="the Sleeper import"
        nextPath="/tools/trade-calculator"
        headingLevel={handle ? 2 : 3}
        compact
        showing={lookup ? { username: lookup.username, what: "leagues" } : null}
        actions={
          lookup ? (
            <button
              type="button"
              onClick={showOwnLeagues}
              className="ss-btn ss-btn-outline ss-btn-sm"
            >
              Show my own leagues
            </button>
          ) : null
        }
        onAccountSaved={onHandleSaved}
        renderForm={() =>
          pickGateSlot<ReactNode>(gateState, {
            guest: (
              <>
                <PanelHeader
                  title="Import a trade from Sleeper"
                  description="Sign in and save your Sleeper username to pull completed trades straight into Signal Check, with your league format detected automatically."
                />
                <div className="mt-4">
                  <Link
                    href="/login?next=/tools/trade-calculator"
                    className="ss-btn ss-btn-violet"
                  >
                    <LogIn aria-hidden="true" className="h-4 w-4" />
                    Sign in to import trades
                  </Link>
                </div>
              </>
            ),
            unsaved: lookupForm,
            saved: lookupForm,
          })
        }
      />
    </>
  );

  // ---- Signed out, or nobody's leagues to list yet ----------------------
  if (!signedIn || (!handle && !lookup)) {
    return (
      <PanelShell>
        <BackBar onBack={goBack} />
        {identity}
      </PanelShell>
    );
  }

  // ---- Signed in with a handle: league + trade picker -------------------
  return (
    <PanelShell>
      <BackBar onBack={goBack} />

      {identity}

      <div className="mt-3 space-y-4">
        <p className="text-sm leading-relaxed text-ink-muted">
          Choose a league, then tap the trade you want to analyze. We detect the
          league format automatically.
        </p>

        {/* League picker. A list rather than a select, because a select cannot
            show a league its own logo. */}
        <div ref={pickerRef}>
          <p tabIndex={-1} className="ss-label text-ink">
            {lookup ? `Leagues for @${lookup.username}` : "Your Sleeper league"}
          </p>

          {loadingLeagues ? (
            <div
              role="status"
              className="mt-2 flex items-center gap-2 py-4 text-sm text-ink-muted"
            >
              <Loader2
                aria-hidden="true"
                className="h-4 w-4 animate-spin motion-reduce:animate-none text-accent"
              />
              Loading your leagues...
            </div>
          ) : leagues.length > 0 ? (
            <>
              <LeagueChoiceList
                label={
                  lookup
                    ? `Leagues for @${lookup.username}`
                    : "Your Sleeper league"
                }
                choices={leagues.map((l) => ({
                  sleeperLeagueId: l.sleeperLeagueId,
                  name: l.name,
                  avatar: l.avatar,
                  meta: l.season,
                  categoryKey: l.categoryKey,
                }))}
                value={leagueId}
                onChange={selectLeague}
                logoSize={40}
                className="mt-2 max-w-md"
              />
              <button
                type="button"
                onClick={() => {
                  if (!loadingTrades)
                    void loadLeagueTrades(leagueId, lookup?.userId);
                }}
                // aria-disabled while the work is in flight: a browser blurs a
                // focused element the moment it is disabled, and a button that
                // disables itself in the same commit as its own click drops the
                // reader at <body>.
                disabled={!leagueId}
                aria-disabled={loadingTrades || undefined}
                className="ss-btn ss-btn-outline ss-btn-sm mt-3"
              >
                {loadingTrades ? "Loading trades..." : "Load this league"}
              </button>
            </>
          ) : null}

          {leaguesError && (
            <p role="alert" className="mt-2 text-sm text-signal-danger">
              {leaguesError}
            </p>
          )}
          {(leaguesError || retrying) && (
            <button
              type="button"
              onClick={retryLeagues}
              // aria-disabled, not disabled: a disabled button drops focus.
              aria-disabled={retrying || undefined}
              className="ss-btn ss-btn-outline ss-btn-sm mt-2"
            >
              Try again
            </button>
          )}
          {!loadingLeagues &&
            leaguesLoaded &&
            !leaguesError &&
            leagues.length === 0 && (
              <p role="status" className="mt-2 text-sm text-ink-muted">
                {lookup
                  ? `No active leagues found for @${lookup.username} this season.`
                  : "No active leagues found for your Sleeper account this season."}
              </p>
            )}
        </div>

        {/* Outside the trade list on purpose: that block exists only once a
            league has loaded, and these two are what is said until then. */}
        {loadingTrades && (
          <div
            role="status"
            className="flex items-center gap-2 py-4 text-sm text-ink-muted"
          >
            <Loader2
              aria-hidden="true"
              className="h-4 w-4 animate-spin motion-reduce:animate-none text-accent"
            />
            Loading trades from this league...
          </div>
        )}
        {tradesError && (
          <p
            role="alert"
            className="border-t border-flare py-3 text-sm font-semibold text-signal-danger"
          >
            {tradesError}
          </p>
        )}

        {/* Trade cards */}
        {loadedLeagueId && (
          <div id={TRADE_LIST_ID} className="scroll-mt-24">
            <div className="flex items-center justify-between">
              <p className="ss-label text-ink">Pick a trade to analyze</p>
              {trades.length > 0 && (
                <span className="ss-fig text-xs text-ink-subtle">
                  {trades.length} completed{" "}
                  {trades.length === 1 ? "trade" : "trades"}
                </span>
              )}
            </div>

            {trades.length === 0 ? (
              <p role="status" className="mt-2 py-4 text-sm text-ink-muted">
                No completed trades found in this league yet.
              </p>
            ) : (
              <div
                role="group"
                aria-label="Completed trades"
                className="ss-scroll mt-2 max-h-80 overflow-y-auto"
              >
                {trades.map((t) => {
                  const selected = t.sleeperTransactionId === selectedTradeId;
                  const busy = selected && analyzing;
                  const weekText = t.week != null ? `Week ${t.week}. ` : "";
                  const cardLabel =
                    t.teams.length === 2
                      ? `Analyze trade. ${weekText}${t.teams[0].teamName} gets ${teamAssetsText(t.teams[0])}. ${t.teams[1].teamName} gets ${teamAssetsText(t.teams[1])}.`
                      : `Analyze trade: ${t.label}`;
                  return (
                    <button
                      key={t.sleeperTransactionId}
                      type="button"
                      aria-pressed={selected}
                      aria-label={cardLabel}
                      onClick={() => void pickTrade(t.sleeperTransactionId)}
                      aria-disabled={analyzing || undefined}
                      className={`min-h-11 w-full border-b border-line-soft px-1 py-4 text-left aria-disabled:cursor-not-allowed ${
                        selected ? "bg-wash" : "hover:bg-wash"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`ss-tag ${selected ? "ss-tag-ink" : ""}`}
                        >
                          {t.week != null ? `Week ${t.week}` : "Trade"}
                        </span>
                        {busy ? (
                          <Loader2
                            aria-hidden="true"
                            className="h-4 w-4 animate-spin motion-reduce:animate-none text-accent"
                          />
                        ) : (
                          <ChevronRight
                            aria-hidden="true"
                            className="h-4 w-4 text-ink-subtle"
                          />
                        )}
                      </div>

                      {t.teams.length === 2 ? (
                        <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-ink">
                              {t.teams[0].teamName}
                            </p>
                            <p className="truncate text-xs text-ink-subtle">
                              gets {teamAssetsText(t.teams[0])}
                            </p>
                          </div>
                          <ArrowLeftRight
                            aria-hidden="true"
                            className="h-4 w-4 text-accent"
                          />
                          <div className="min-w-0 text-right">
                            <p className="truncate text-sm font-medium text-ink">
                              {t.teams[1].teamName}
                            </p>
                            <p className="truncate text-xs text-ink-subtle">
                              gets {teamAssetsText(t.teams[1])}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <p className="mt-2 truncate text-sm text-ink">
                          {t.label}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {analyzeError && (
          <p
            role="alert"
            className="border-t border-flare py-3 text-sm font-semibold text-signal-danger"
          >
            {analyzeError}
          </p>
        )}

        {notices.length > 0 && (
          <ul role="list" className="space-y-1 text-sm text-ink-muted">
            {notices.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        )}

        {/* Concise announcement; the full result subtree below is not a live region. */}
        <p aria-live="polite" className="sr-only">
          {analyzing
            ? "Analyzing the imported trade."
            : view
              ? view.graded === false
                ? `Result ready. ${view.verdictLabel}. ${NO_VERDICT_REASON}`
                : `Result ready. ${view.verdictLabel} Value ${view.isNeutral ? "spread" : "margin"} ${view.marginPct} percent.`
              : ""}
        </p>

        <div
          ref={resultRef}
          tabIndex={-1}
          role="region"
          aria-label="Imported trade result"
          className="scroll-mt-24 outline-none"
        >
          {view && (
            <div className="space-y-4">
              {/* Keyed on the run, so a second trade in the same panel counts its own view. */}
              {reviewOffer && (
                <TradeReviewOffer
                  key={runCount}
                  offer={reviewOffer}
                  onOrder={orderReview}
                  pending={ordering}
                />
              )}
              <TradeResult
                view={view}
                shareUrl={shareUrl}
                copied={copied}
                onCopy={copyShare}
                assetMeta={assetMeta ?? undefined}
              />

              {!shareUrl && shareLinksEnabled && (
                <button
                  type="button"
                  onClick={() => void pickTrade(selectedTradeId, "share")}
                  aria-disabled={analyzing || undefined}
                  className="ss-btn ss-btn-outline ss-btn-sm"
                >
                  Create share link
                </button>
              )}

              {evidence.length > 0 && (
                <details className="border-t border-line pt-3">
                  <summary className="min-h-11 cursor-pointer py-2 text-sm font-bold text-ink">
                    How we detected your league format
                  </summary>
                  <ul
                    role="list"
                    className="mt-2 space-y-1 text-sm text-ink-muted"
                  >
                    {evidence.map((e, i) => (
                      <li key={i}>{e}</li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          )}
        </div>

        <p className="text-xs text-ink-subtle">
          Importing a trade does not create a public link. If you create a share
          link, it shows the trade summary and both team names, or usernames where
          a team has no name.
        </p>

        {/* Second way out, for anyone who has scrolled past the first. */}
        <BackBar onBack={goBack} className="" />
      </div>
    </PanelShell>
  );
}

/* ---------- shells / headers ---------- */

function PanelShell({ children }: { children: React.ReactNode }) {
  return (
    <section
      id="sleeper-import"
      aria-label="Import a trade from Sleeper"
      className="border-t border-line pt-6"
    >
      <div>{children}</div>
    </section>
  );
}

function PanelHeader({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div>
      <p className="ss-kicker">Sleeper import</p>
      <h2 className="ss-display mt-1 text-[clamp(32px,5vw,44px)] text-ink">
        {title}
      </h2>
      <p className="mt-3 max-w-2xl leading-relaxed text-ink-muted">
        {description}
      </p>
    </div>
  );
}

/**
 * The way out. The import panel replaces the trade builder rather than sitting
 * above it, so the route back has to be obvious from every state, not tucked
 * into a corner as an X.
 */
function BackBar({
  onBack,
  className = "mb-4",
}: {
  onBack: () => void;
  className?: string;
}) {
  return (
    <div className={className}>
      <button
        type="button"
        onClick={onBack}
        className="ss-btn ss-btn-outline ss-btn-sm"
      >
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        Back to the trade builder
      </button>
    </div>
  );
}
