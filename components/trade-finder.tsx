"use client";

import { useCallback, useEffect, useId, useMemo, useReducer, useRef, useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import {
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Layers,
  Lightbulb,
  Loader2,
  Search,
  SearchX,
  SlidersHorizontal,
  ThumbsDown,
  Trash2,
} from "lucide-react";
import { TradeFinderCard } from "@/components/trade-finder-card";
import { dropPitchSeasonSentences } from "@/components/trade-ideas/season-text";
import { PickSourceNotice } from "@/components/trade-ideas/pick-source-notice";
import { usesPickFrom } from "@/lib/pick-price";
import { type PlayerOption } from "@/components/player-picker";
import { PlayerPackagePicker } from "@/components/trade-ideas/player-package-picker";
import { formatEastern } from "@/lib/datetime";
import { trackEvent } from "@/lib/analytics";
import {
  declineSuggestion,
  findLeagueTrade,
  findPortfolioTrade,
  listSavedSuggestions,
  removeSavedSuggestion,
  saveSuggestion,
  type TradeFinderMeta,
} from "@/app/actions/trade-finder";
import { focusLost } from "@/components/game-plan-choices/focus-lost";
import { CHOICES_PANEL_ID, PASSED_EVENT, PASSES_CLEARED_EVENT } from "@/components/game-plan-choices/ids";
import { leaguePath } from "@/lib/league-links";
import type { SavedTrade } from "@/lib/trade-finder-saves";
import { proposalHref } from "@/lib/trade-impact/proposal-url";
import type { BuildAsset, TradeImpact } from "@/lib/trade-impact/types";
import { simulatedFrom, type SimulatedFigures } from "@/lib/trade-impact/simulated";
import type { PositionalWarContext } from "@/lib/trade-impact/asset-notes";
import { PositionFilter } from "@/components/trade-ideas/position-filter";
import { SuggestionEvaluation } from "@/components/trade-ideas/suggestion-evaluation";
import {
  MAX_NAMED_PLAYERS,
  TRADE_POSITION_LABEL,
  TRADE_STRATEGIES,
  strategyLabel,
  type SuggestionAsset,
  type TradePosition,
  type TradeStrategy,
  type TradeSuggestion,
} from "@/lib/trade-finder/types";
import type { SuggestionGrade } from "@/lib/trade-finder-grade";
import type { CrossLeagueSuggestion } from "@/lib/trade-finder-cross-league";

/**
 * The suggestion browser for Trade Ideas: one deal at a time, with a way
 * through the rest of them.
 *
 * WHY ONE ON SCREEN
 *   A list of twenty trades is a spreadsheet, and a spreadsheet is what a
 *   manager opens instead of making a decision. One deal, with the arithmetic
 *   already done, is a decision.
 *
 * WHY THAT USED TO BE A PROBLEM
 *   The engine ranked the whole field and the surface showed the winner, so the
 *   only way to see anything else was "Not interested". That button records a
 *   real opinion and it was also the Next button, which meant a reader who
 *   merely wanted to look past a deal had to declare it refused. And the search
 *   button, labeled "Find another trade", re-ran a deterministic search with
 *   unchanged inputs and handed back the same trade. It looked like navigation
 *   and it was a no-op.
 *
 *   So the three intentions are now three separate things in three places.
 *   Search re-runs the query and lives with the filters that shape it. Previous
 *   and Next move through the shortlist the server already sent, with no round
 *   trip at all. Pass still means refused, and Save means keep.
 *
 * WHAT THE FILTERS ASK FOR
 *   Three questions, narrowing as they go: WHAT THE RANKING SHOULD CHASE, the
 *   POSITION GROUPS on each side, and NAMED PLAYERS on each side. They are
 *   ordered that way on screen because that is the order of specificity, and the
 *   engine resolves conflicts the same way: a named player settles the side he
 *   is on and stands the position ask on that side down, because "get me this
 *   quarterback" and "get me a running back" cannot both be honored and the
 *   name is the more specific request. The ask on the OTHER side survives, which
 *   is the combination managers actually type.
 *
 *   The first question used to name five SHAPES of deal in a select
 *   (consolidate, split, collect picks, get younger, or nothing). It was the
 *   wrong question. A manager opening this tab has already decided whether they
 *   are trying to win in December or trying to win the trade, and those two
 *   answers order the same league completely differently; the shape of the
 *   package is downstream of that and mostly not something anyone has an opinion
 *   about in advance. So it is two options now, Contender and Value, and in a
 *   REDRAFT league nobody is asked: nothing carries over, so a deal
 *   that costs points a week is simply wrong there and the engine refuses to
 *   build one rather than ranking it lower.
 *
 *   Each name row takes a LIST, and the list is a package rather than a
 *   shortlist: every player named on a side has to be in the deal on that side.
 *   "These two backs, together, for a receiver" is one question, and asking it
 *   one player at a time gets two answers, neither of which is the trade.
 *
 *   Nothing auto-searches. A chip press is cheap and a search is a few hundred
 *   lineup fills, so pressing four chips must not run four searches; the live
 *   region says "press Search to apply" after every one of them.
 *
 * ONE COMPONENT, TWO SURFACES
 *   `league` mode searches the other teams in one room. `portfolio` mode walks
 *   every league the reader is in, a few at a time, and the card carries the
 *   league name because it is no longer implied by the page. Everything else is
 *   identical, which is the point: there is one suggestion browser.
 *
 * ANNOUNCEMENTS
 *   Every move is a page change a sighted reader sees and a screen reader user
 *   would otherwise miss, so each one is announced in a live region AND focus
 *   moves to the card's heading. That is what makes the arrows and the pass
 *   usable without a mouse: press, and the next deal is where the cursor is.
 *   Save deliberately does NOT move focus, because saving is not navigation.
 *
 * WHEN A SAVED CHOICE REFRESHES THE PAGE
 *   The choices panel above refreshes this page a moment after each save, while
 *   the reader may already be working in here. So this stays mounted and takes
 *   the new suggestions in place: the reader's own filters, open tab and focus
 *   are left alone, and a line says the filters still need a Search.
 */

/**
 * Re-exported so the page that builds these lists keeps importing them from the
 * component it hands them to, rather than reaching past it into the picker.
 */
export type { PlayerOption };

type AnySuggestion = TradeSuggestion | CrossLeagueSuggestion;

/**
 * One suggested asset, as the builder's URL wants it.
 *
 * A pick loses its slot bucket on the way through, and that is correct rather
 * than lossy. `SuggestionAsset` carries no `pickPosition`, and the evaluator
 * matches a proposed pick against a roster on season and round alone, because
 * the bucket is our own estimate rather than the league's fact. "mid" is what
 * lib/league-pick-position.ts falls back to when a slot is unknown, so using it
 * here keeps one answer for an unknown slot across the whole feature.
 */
function toBuildAsset(asset: SuggestionAsset): BuildAsset {
  if (asset.kind === "player") return { kind: "player", playerId: asset.playerId };
  return {
    kind: "pick",
    season: asset.season,
    round: asset.round,
    pickPosition: "mid",
  };
}

type Tab = "suggestions" | "saved";

type TradeFinderProps = {
  mode: "league" | "portfolio";
  isSignedIn: boolean;
  /** league mode */
  sleeperLeagueId?: string;
  /** The viewer's handle, used to work out which team is theirs. */
  searchedUsername?: string | null;
  /** The handle a link built in here may carry, or null. Separate from the
   *  one above on purpose: a reader on their own saved identity is matched to
   *  their team but navigates on clean URLs (viewerLinkUsername). */
  linkUsername?: string | null;
  /**
   * The reader's own team name, as formatTeamLabel renders it.
   *
   * Only needed by the full evaluation, which names both sides of the deal.
   * Absent in portfolio mode, where no evaluation runs.
   */
  myTeamName?: string | null;
  /** Players on the reader's roster, for the "move this player" picker. */
  myPlayers?: PlayerOption[];
  /** Players on every other roster, for the "get this player" picker. */
  theirPlayers?: PlayerOption[];
  /**
   * Whether assets carry past this season.
   *
   * Decides whether the strategy toggle is a question at all. A one-year league
   * is never asked it, because the other answer is wrong there rather than
   * merely different: a pile of trade value that scores no points expires in
   * January. Absent (portfolio mode) is read as dynasty, which is where the
   * toggle is a real choice.
   */
  isDynasty?: boolean;
  /** League mode: the season is over, so no projection is ever coming. */
  seasonComplete?: boolean;
  /**
   * Which side of the toggle to open on, in a dynasty league.
   *
   * The page reads it off Power Pulse's call on the reader's own team, so a
   * rebuilder opens on Value and a contender on Contender. It is a starting
   * position and nothing more: the toggle is right there and moving it is one
   * press.
   */
  defaultStrategy?: TradeStrategy;
  /**
   * One line saying which mode the page opened on and why ("Rebuild, because
   * Power Pulse has your team out of the race."). League mode only.
   */
  strategyReason?: string;
  /**
   * The position groups this league actually rosters, in display order.
   *
   * Passed in rather than assumed, so a league with no kicker slot is never
   * offered a kicker chip whose only possible answer is "no trade found".
   * Absent or empty (portfolio mode) hides the position rows entirely.
   */
  availablePositions?: TradePosition[];
  /**
   * The reader's own Sleeper roster id in THIS league. Only the league page
   * knows it, and without it a deal cannot be handed to the builder, because
   * the builder has to be told which side of it belongs to the reader.
   */
  myRosterId?: number | null;
  /** Rendered on the server so the tab opens on a deal rather than a button. */
  initial?: {
    suggestions: TradeSuggestion[];
    grades: (SuggestionGrade | null)[];
    savedKeys: string[] | null;
    meta: TradeFinderMeta;
  };
  /** League mode: positions the member saved as wanted, filled in to start. */
  defaultWantPositions?: TradePosition[];
  /** League mode: one line saying which controls their saved choices filled in. */
  choicesNote?: string | null;
  /** League mode: the page's standard view, which leaves saved choices out. */
  standardPlan?: boolean;
  /**
   * League mode: changes when the choices behind `initial` do. A refresh that
   * leaves it alone keeps what the reader has on screen.
   */
  choicesVersion?: string;
  /** portfolio mode */
  sleeperLeagueIds?: string[];
  sleeperUserId?: string | null;
  /** Both modes. Keeps the value source in step with the rest of the page. */
  source?: string | null;
  /** The reader's own `source` address parameter. Used only to build links. */
  linkSource?: string | null;
  /**
   * Positional WAR for this league season, keyed by Sleeper id. League mode
   * only; portfolio mode spans leagues, so there is no one curve to read.
   * Read only, loaded once by the page (lib/trade-impact/positional-war-context.ts)
   * and handed down for the evaluation card's asset notes.
   */
  positionalWarByPlayer?: Map<string, PositionalWarContext>;
};

/** The side of the toggle a visit opens on. */
function openingStrategy(props: TradeFinderProps): TradeStrategy {
  if (props.isDynasty === false) return "contender";
  if (props.seasonComplete === true) return "value";
  return props.defaultStrategy ?? "contender";
}

const samePositions = (a: TradePosition[], b: TradePosition[]) =>
  a.length === b.length && a.every((p) => b.includes(p));

/** What the answer on screen was asked, whatever the controls say by now. */
type Question = {
  /** Positions wanted back, with no named player to stand them down. */
  wanted: boolean;
  /** Those positions are the ones the member saved. */
  wantedIsSaved: boolean;
  positions: boolean;
  package: boolean;
};

export function TradeFinder(props: TradeFinderProps) {
  const isLeague = props.mode === "league";

  /**
   * Which question the ranking answers.
   *
   * Seeded by the page rather than hardcoded, because the right opening answer
   * depends on the reader: a dynasty team Power Pulse has out of the race opens
   * on Value, one chasing January opens on Contender. In a REDRAFT league there
   * is no choice to seed, the toggle is not rendered, and this stays on
   * "contender" for the whole visit.
   */
  const seasonOver = props.seasonComplete === true;
  const [strategy, setStrategy] = useState<TradeStrategy>(openingStrategy(props));
  /**
   * The mode the suggestions on screen were ranked under. The toggle moves
   * `strategy` at once, but nothing is re-ranked until Search, so the full
   * evaluation is judged under this one and matches the deal it sits under.
   */
  const [appliedStrategy, setAppliedStrategy] = useState<TradeStrategy>(strategy);
  const [targetPlayerIds, setTargetPlayerIds] = useState<string[]>([]);
  const [offerPlayerIds, setOfferPlayerIds] = useState<string[]>([]);
  const [wantPositions, setWantPositions] = useState<TradePosition[]>(props.defaultWantPositions ?? []);
  const [givePositions, setGivePositions] = useState<TradePosition[]>([]);
  const [question, setQuestion] = useState<Question>(openingQuestion(props));

  const [tab, setTab] = useState<Tab>("suggestions");
  const [suggestions, setSuggestions] = useState<AnySuggestion[]>(
    props.initial?.suggestions ?? [],
  );
  const [grades, setGrades] = useState<(SuggestionGrade | null)[]>(
    props.initial?.grades ?? [],
  );
  const [index, setIndex] = useState(0);
  const [savedKeys, setSavedKeys] = useState<string[]>(props.initial?.savedKeys ?? []);
  /** False when the saved keys were asked for and never read. Null before any ask. */
  const [keysRead, noteKeys] = useReducer(
    (read: boolean | null, answer: string[] | null) => read === true || answer !== null,
    props.initial ? props.initial.savedKeys !== null : null,
  );
  const keysUnread = Boolean(props.isSignedIn) && keysRead === false;
  const [saved, setSaved] = useState<SavedTrade[] | null>(null);
  const [savedIndex, setSavedIndex] = useState(0);

  const [meta, setMeta] = useState<TradeFinderMeta | null>(props.initial?.meta ?? null);
  const [cursor, setCursor] = useState(0);
  /** Portfolio mode: leagues this walk has not opened yet. */
  const [leaguesLeft, setLeaguesLeft] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Numbered, so a sentence said twice is a new one in the page both times.
  const [status, setStatus] = useReducer(
    (last: { text: string; n: number }, text: string) => ({ text, n: last.n + 1 }),
    { text: "", n: 0 },
  );
  /** The last pass was not stored, so the deal is hidden for this visit only. */
  const [passFailed, setPassFailed] = useState(false);
  const [savedError, setSavedError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [savePending, setSavePending] = useState(false);
  /** Passes held for this visit. The only pass list a guest gets. */
  const [sessionExcluded, setSessionExcluded] = useState<string[]>([]);
  /** Portfolio mode: leagues in the last search the reader's saved choices shaped. */
  const [customized, setCustomized] = useState<{ sleeperLeagueId: string; name: string }[]>([]);
  /** Portfolio mode: leagues left out because the saved choices could not be read. */
  const [choicesUnread, setChoicesUnread] = useState<{ sleeperLeagueId: string; name: string }[]>([]);
  /** Portfolio mode: leagues this walk could not load, and where to try again. */
  const [failedLeagues, setFailedLeagues] = useState(0);
  /** None of the leagues in the last search loaded, so it has no answer. */
  const [noneLoaded, setNoneLoaded] = useState(false);
  const failedWalk = useRef<{ count: number; from: number | null }>({ count: 0, from: null });
  /** Bookmarks the last load of the saved list could not read. */
  const [savedSkipped, setSavedSkipped] = useState(0);
  /** Portfolio mode: leagues in the last search read from rosters not refreshed. */
  const [staleNotice, setStaleNotice] = useState<string | null>(null);
  /** Where the last portfolio search started, so a failed read can be tried again. */
  const searchedFrom = useRef(0);
  /** Passes were cleared, so the next suggestions to arrive are taken. */
  const cleared = useRef(false);
  useEffect(() => {
    const clear = () => {
      cleared.current = true;
      setSessionExcluded([]);
      setPassFailed(false);
    };
    window.addEventListener(PASSES_CLEARED_EVENT, clear);
    return () => window.removeEventListener(PASSES_CLEARED_EVENT, clear);
  }, []);
  /** True once the reader has asked for something, so empty reads as an answer. */
  const [hasSearched, setHasSearched] = useState(Boolean(props.initial));
  /**
   * The full evaluation's season figures, by suggestion key, once it has run.
   * The card reads its season figure from here when present, so a deal never
   * shows the card's estimate and the evaluation's simulation side by side.
   */
  const [simulatedByKey, setSimulatedByKey] = useState<Record<string, SimulatedFigures>>({});
  const recordImpact = useCallback((key: string, impact: TradeImpact) => {
    setSimulatedByKey((prev) => ({ ...prev, [key]: simulatedFrom(impact) }));
  }, []);

  /** Said beside the filters after a refresh, in place of the page's own note. */
  const [refreshNote, setRefreshNote] = useState<string | null>(null);
  /** The controls still hold what the saved choices filled in. */
  const [filledIn, setFilledIn] = useState(true);
  /** What the page last sent, to tell the reader's own filters from its own. */
  const taken = useRef({
    initial: props.initial,
    version: props.choicesVersion,
    strategy: openingStrategy(props),
    positions: props.defaultWantPositions ?? [],
  });
  const live = useRef({ props, strategy, wantPositions, givePositions, targetPlayerIds, offerPlayerIds, sessionExcluded });
  live.current = { props, strategy, wantPositions, givePositions, targetPlayerIds, offerPlayerIds, sessionExcluded };
  useEffect(() => {
    const now = live.current;
    const before = taken.current;
    const fresh = now.props.initial;
    if (fresh === before.initial) return;
    if (!fresh || (now.props.choicesVersion === before.version && !cleared.current)) {
      taken.current = { ...before, initial: fresh };
      return;
    }
    cleared.current = false;
    const opening = openingStrategy(now.props);
    const positions = now.props.defaultWantPositions ?? [];
    taken.current = { initial: fresh, version: now.props.choicesVersion, strategy: opening, positions };

    const kept = fresh.suggestions.flatMap((s, i) =>
      now.sessionExcluded.includes(s.key) ? [] : [{ s, grade: fresh.grades[i] ?? null }],
    );
    setSuggestions(kept.map((k) => k.s));
    setGrades(kept.map((k) => k.grade));
    setIndex(0);
    // Null is a failed read, so the marks already held stay.
    setSavedKeys((held) => fresh.savedKeys ?? held);
    noteKeys(fresh.savedKeys);
    setMeta(fresh.meta);
    setAppliedStrategy(opening);
    setQuestion(openingQuestion(now.props));
    setError(null);
    setCopied(false);

    // A control the reader has not touched follows the new choices. One they
    // have moved is theirs.
    const nextStrategy = now.strategy === before.strategy ? opening : now.strategy;
    const nextWant = samePositions(now.wantPositions, before.positions) ? positions : now.wantPositions;
    const stillOffered = (ids: string[], players: PlayerOption[] | undefined) =>
      ids.filter((id) => (players ?? []).some((p) => p.playerId === id));
    const targets = stillOffered(now.targetPlayerIds, now.props.theirPlayers);
    const offers = stillOffered(now.offerPlayerIds, now.props.myPlayers);
    setStrategy(nextStrategy);
    setWantPositions(nextWant);
    setTargetPlayerIds(targets);
    setOfferPlayerIds(offers);
    setFilledIn(nextStrategy === opening && samePositions(nextWant, positions));

    const gone = now.targetPlayerIds.length + now.offerPlayerIds.length - targets.length - offers.length;
    const own =
      nextStrategy !== opening ||
      !samePositions(nextWant, positions) ||
      now.givePositions.length + targets.length + offers.length > 0;
    const note = [
      gone > 0
        ? `${gone} ${gone === 1 ? "player you named is" : "players you named are"} not on offer now, so ${gone === 1 ? "that name was" : "those names were"} taken off.`
        : null,
      own ? "Your filters are still set, and these trades do not use them yet. Press Search to apply them." : null,
    ]
      .filter(Boolean)
      .join(" ");
    setRefreshNote(note || null);
    if (note) setStatus(note);
  }, [props.initial]);

  const headingId = useId();
  const errorId = useId();
  const passFailedId = useId();
  const filtersId = useId();
  const strategyLabelId = useId();
  const passNoteId = useId();
  const keysNoteId = useId();
  const evaluationId = useId();
  const cardRef = useRef<HTMLElement>(null);
  /** Where focus lands when an answer has no card in it. */
  const emptyRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const filtersRef = useRef<HTMLHeadingElement>(null);
  const wantRow = useRef<HTMLDivElement>(null);
  const giveRow = useRef<HTMLDivElement>(null);
  /** Set when the next render should move focus onto the answer. */
  const focusNext = useRef(false);

  useEffect(() => {
    if (!focusNext.current || pending) return;
    focusNext.current = false;
    const heading = cardRef.current?.querySelector<HTMLElement>("[data-card-focus]");
    // Neither is there after an error, and the control that was pressed is.
    (heading ?? emptyRef.current)?.focus();
  }, [suggestions, index, saved, savedIndex, tab, pending]);

  /**
   * The net under every other focus move: a refresh can take away the control
   * the reader is on. Runs after each render and does nothing unless the last
   * thing focused in here has left the page and taken focus with it.
   */
  const lastFocus = useRef<{ el: Element; inForm: boolean } | null>(null);
  useEffect(() => {
    const last = lastFocus.current;
    if (!last || pending || rootRef.current?.contains(last.el)) return;
    lastFocus.current = null;
    if (!focusLost()) return;
    const answer = last.inForm
      ? null
      : (cardRef.current?.querySelector<HTMLElement>("[data-card-focus]") ?? emptyRef.current);
    (answer ?? filtersRef.current)?.focus();
  });

  const savedSet = useMemo(() => new Set(savedKeys), [savedKeys]);

  /**
   * Whether the reader gets a choice about what the ranking measures.
   *
   * Only in a dynasty league. Portfolio mode spans rooms of both kinds and has
   * no single league to read, so the toggle stands and each league resolves it
   * for itself: a redraft room in the walk ranks as a contender search whatever
   * the toggle says. See resolveStrategy.
   */
  const showStrategy = props.isDynasty !== false;

  const search = useCallback(
    async (excluded: string[], nextCursor: number) => {
      setPending(true);
      setError(null);
      setCopied(false);
      setRefreshNote(null);
      setHasSearched(true);
      setTab("suggestions");
      focusNext.current = true;
      // Said at the START of the search, not only at the end. Two or three
      // seconds of silence after pressing a button is indistinguishable from a
      // button that did nothing.
      setStatus("Searching for trades.");
      const wanted = wantPositions.length > 0 && targetPlayerIds.length === 0;
      const asking: Question = {
        wanted,
        wantedIsSaved: wanted && samePositions(wantPositions, taken.current.positions),
        positions: wantPositions.length + givePositions.length > 0,
        // A package is more than one name on ONE side. One player wanted and
        // one offered is an ordinary two-sided ask, and telling that reader to
        // "send them in separate deals" is advice about a question they did
        // not ask.
        package: targetPlayerIds.length > 1 || offerPlayerIds.length > 1,
      };

      try {
        if (isLeague) {
          const res = await findLeagueTrade({
            sleeperLeagueId: props.sleeperLeagueId ?? "",
            username: props.searchedUsername ?? null,
            // The team this page is showing. An account can run two in a league.
            rosterId: props.myRosterId ?? null,
            source: props.source ?? null,
            strategy,
            targetPlayerIds,
            offerPlayerIds,
            wantPositions,
            givePositions,
            sessionExcluded: excluded,
            standardPlan: props.standardPlan === true,
          });
          if (!res.ok) {
            setError(res.error);
            setSuggestions([]);
            setGrades([]);
            setStatus(res.error);
            return;
          }
          trackEvent("tool_use", { tool: "trade_finder" });
          setSuggestions(res.suggestions);
          setGrades(res.grades);
          setSavedKeys((held) => res.savedKeys ?? held);
          noteKeys(res.savedKeys);
          setIndex(0);
          setMeta(res.meta);
          setAppliedStrategy(strategy);
          setQuestion(asking);
          const narrowed = res.meta.limited || asking.wantedIsSaved;
          // On an empty result the notice is the ONLY sentence that says
          // anything the reader can act on: which chip to move, or that the
          // package is too big to price. Announcing the generic line instead
          // and leaving the diagnosis in a paragraph gives a screen reader
          // user the half that does not help.
          setStatus(
            res.suggestions.length === 0 && res.meta.notice
              ? `${res.meta.notice}${narrowed ? ` ${CHOICES_NARROW}` : ""}`
              : describeFound(res.suggestions.length, narrowed),
          );
        } else {
          // The last search's notice says nothing about this one.
          setStaleNotice(null);
          const res = await findPortfolioTrade({
            sleeperLeagueIds: props.sleeperLeagueIds ?? [],
            sleeperUserId: props.sleeperUserId ?? null,
            source: props.source ?? null,
            strategy,
            cursor: nextCursor,
            sessionExcluded: excluded,
          });
          if (!res.ok) {
            setError(res.error);
            setSuggestions([]);
            setGrades([]);
            setStatus(res.error);
            return;
          }
          trackEvent("tool_use", { tool: "trade_finder" });
          setSuggestions(res.suggestions);
          setGrades(res.grades);
          setSavedKeys((held) => res.savedKeys ?? held);
          noteKeys(res.savedKeys);
          setIndex(0);
          setAppliedStrategy(strategy);
          setCursor(res.cursor);
          setLeaguesLeft(res.remaining);
          setCustomized(res.customized);
          setChoicesUnread(res.choicesUnread);
          setStaleNotice(res.staleNotice ?? null);
          searchedFrom.current = nextCursor;
          // A failure is held until the walk starts over or goes back to it.
          if (nextCursor === 0 || nextCursor === failedWalk.current.from) {
            failedWalk.current = { count: 0, from: null };
          }
          const failedNow = res.failed ?? 0;
          if (failedNow > 0) {
            failedWalk.current = {
              count: failedWalk.current.count + failedNow,
              from: failedWalk.current.from ?? nextCursor,
            };
          }
          const failed = failedWalk.current.count;
          setFailedLeagues(failed);
          // Unsynced leagues did not load either, so they count here.
          const none = failedNow > 0 && res.unreadable - res.choicesUnread.length >= res.examined;
          setNoneLoaded(none);
          // A league that failed to load was not searched, so "no trade across
          // your leagues" is not an answer anyone may give.
          const nothing =
            failed > 0
              ? `${PARTIAL_ANSWER}${res.remaining > 0 ? ` ${res.remaining} not searched yet.` : ""}`
              : res.remaining > 0
                ? `Nothing in those leagues. ${res.remaining} not searched yet.`
                : "No trade to suggest across your leagues right now.";
          const found =
            res.suggestions.length > 0
              ? describeFound(res.suggestions.length)
              : `${nothing}${res.customized.length > 0 ? ` ${CHOICES_NARROW}` : ""}`;
          const counted = none ? NONE_LOADED : failed > 0 ? `${found} ${failedText(failed)}` : found;
          const said = res.choicesUnread.length > 0 ? `${counted} ${unreadText(res.choicesUnread)}` : counted;
          setStatus(res.staleNotice ? `${said} ${res.staleNotice}` : said);
        }
      } catch {
        const message = "Something went wrong finding a trade. Try again.";
        setError(message);
        setStatus(message);
      } finally {
        setPending(false);
      }
    },
    [
      givePositions,
      isLeague,
      offerPlayerIds,
      props.myRosterId,
      props.searchedUsername,
      props.sleeperLeagueId,
      props.sleeperLeagueIds,
      props.sleeperUserId,
      props.source,
      props.standardPlan,
      strategy,
      targetPlayerIds,
      wantPositions,
    ],
  );

  const current = tab === "saved" ? null : (suggestions[index] ?? null);
  const currentGrade = tab === "saved" ? null : (grades[index] ?? null);
  const currentSaved = tab === "saved" ? (saved?.[savedIndex] ?? null) : null;

  // Annotated rather than inferred. CrossLeagueSuggestion is an INTERSECTION of
  // TradeSuggestion and a league block, so an inferred union collapses to the
  // base type by subtype reduction and `"league" in x` stops narrowing.
  const shownSuggestion: AnySuggestion | null =
    current ?? currentSaved?.suggestion ?? null;
  const shownGrade = currentGrade ?? currentSaved?.grade ?? null;
  /**
   * Who priced the picks on this card. A portfolio deal carries its own league's
   * answer. A bookmark keeps the values of the day it was saved, so none.
   */
  const pickPricedBy = !current
    ? null
    : "league" in current
      ? (current as CrossLeagueSuggestion).league
      : usesPickFrom([...current.incoming, ...current.outgoing], meta?.substitutedPickKeys)
        ? meta
        : null;
  /** Each deal in the all-leagues walk carries its own league's season. */
  const shownSeasonOver =
    shownSuggestion && "league" in shownSuggestion
      ? (shownSuggestion as CrossLeagueSuggestion).league.seasonComplete === true
      : seasonOver;
  const leagueIdOf = useCallback(
    (s: AnySuggestion | null, fallbackLeagueId?: string) =>
      s && "league" in s
        ? s.league.sleeperLeagueId
        : (fallbackLeagueId ?? props.sleeperLeagueId ?? ""),
    [props.sleeperLeagueId],
  );
  /**
   * The league a deal belongs to, when the surface does not already imply one.
   *
   * A function rather than an inline check for a type reason: CrossLeagueSuggestion
   * is an INTERSECTION of TradeSuggestion and a league block, so a union of the
   * two narrows cleanly through a typed parameter but not through an inferred
   * local. Portfolio deals carry it; a saved one falls back to the stored name,
   * which is why a bookmark still reads correctly for a league since left.
   */
  const leagueNameOf = useCallback(
    (s: AnySuggestion | null, fallbackName?: string | null) =>
      s && "league" in s ? s.league.name : (fallbackName ?? null),
    [],
  );

  /**
   * Where this deal opens in the builder, or null when it cannot.
   *
   * Null in two cases that both matter. On the portfolio panel a deal can come
   * out of any league the reader is in and there is no roster id held for any of
   * them, so there is nothing to open. And a bookmark can name a league the
   * reader has since left, whose page would ask "which team is yours?" all over
   * again. Both drop the control rather than drawing a link that goes somewhere
   * wrong.
   */
  const builderHrefOf = useCallback(
    (s: AnySuggestion | null, leagueId: string): string | null => {
      const myRosterId = props.myRosterId;
      if (!s || myRosterId === null || myRosterId === undefined) return null;
      if (!leagueId || leagueId !== props.sleeperLeagueId) return null;
      return proposalHref(
        leagueId,
        {
          myRosterId,
          theirRosterId: s.counterparty.rosterId,
          incoming: s.incoming.map(toBuildAsset),
          outgoing: s.outgoing.map(toBuildAsset),
        },
        {
          searchedUsername: props.linkUsername ?? null,
          source: props.linkSource ?? null,
        },
      );
    },
    [props.myRosterId, props.linkUsername, props.sleeperLeagueId, props.linkSource],
  );

  /**
   * Move through the shortlist. Pure client state: the server already sent these.
   */
  const go = useCallback(
    (delta: number) => {
      const list = tab === "saved" ? (saved ?? []) : suggestions;
      const at = tab === "saved" ? savedIndex : index;
      const next = Math.min(Math.max(at + delta, 0), Math.max(0, list.length - 1));
      if (next === at) return;
      focusNext.current = true;
      setCopied(false);
      if (tab === "saved") setSavedIndex(next);
      else setIndex(next);
      setStatus(`Trade ${next + 1} of ${list.length}.`);
    },
    [index, saved, savedIndex, suggestions, tab],
  );

  /**
   * Pass on this deal.
   *
   * The key goes into the local list whether or not the write lands, so a failed
   * or signed-out write still advances rather than handing back the same trade
   * and looking broken. The suggestion is spliced out of what we already hold
   * rather than triggering a fresh search, so a pass is instant and the reader
   * keeps their place in the ranking instead of being sent back to the top.
   *
   * What is said waits for the answer when there is one to wait for. A pass that
   * was not stored comes back, so it is never called passed.
   */
  const decline = useCallback(async () => {
    if (!current) return;
    const leagueId = leagueIdOf(current);

    const next = [...sessionExcluded, current.key];
    setSessionExcluded(next);

    const remaining = suggestions.filter((_, i) => i !== index);
    const remainingGrades = grades.filter((_, i) => i !== index);
    setSuggestions(remaining);
    setGrades(remainingGrades);
    setIndex((i) => Math.min(i, Math.max(0, remaining.length - 1)));
    setCopied(false);
    focusNext.current = true;
    const left =
      remaining.length > 0
        ? `Showing trade ${Math.min(index + 1, remaining.length)} of ${remaining.length}.`
        : "That was the last one we found.";

    if (!props.isSignedIn || !leagueId) {
      setStatus(`Passed. ${left}`);
      return;
    }
    const { stored } = await declineSuggestion({ sleeperLeagueId: leagueId, suggestionKey: current.key }).catch(
      () => ({ stored: false }),
    );
    setPassFailed(!stored);
    setStatus(stored ? `Passed. ${left}` : `${PASS_NOT_SAVED} ${left}`);
    if (stored) window.dispatchEvent(new Event(PASSED_EVENT));
  }, [current, grades, index, leagueIdOf, props.isSignedIn, sessionExcluded, suggestions]);

  /**
   * Bookmark the deal, or take the bookmark back off it.
   *
   * Deliberately does not move focus or advance: saving is not navigation, and
   * stealing the cursor here would send a keyboard reader somewhere they did not
   * ask to go.
   */
  const toggleSave = useCallback(async () => {
    if (!shownSuggestion || savePending) return;
    const leagueId = leagueIdOf(shownSuggestion, currentSaved?.sleeperLeagueId);
    // On the Saved tab the row IS a bookmark, whatever the key cache says, so
    // the tab is the authority. Trusting the cache alone would let the button
    // read "Remove" and perform a save.
    const isSaved = tab === "saved" || savedSet.has(shownSuggestion.key);
    setSavePending(true);

    try {
      if (isSaved) {
        const res = await removeSavedSuggestion({
          sleeperLeagueId: leagueId,
          suggestionKey: shownSuggestion.key,
        });
        if (!res.ok) {
          setStatus(res.error);
          return;
        }
        const remainingKeys = savedKeys.filter((k) => k !== shownSuggestion.key);
        setSavedKeys((keys) => keys.filter((k) => k !== shownSuggestion.key));
        // A list that has not been fetched yet is not an empty one. It stays
        // null, so opening the Saved tab still loads it, and the key list says
        // how many are left.
        // Filtered from what is held now: the list may have arrived while the
        // removal was on its way.
        setSaved((list) =>
          list === null ? null : list.filter((s) => s.suggestionKey !== shownSuggestion.key),
        );
        const left =
          saved === null
            ? remainingKeys.length
            : saved.filter((s) => s.suggestionKey !== shownSuggestion.key).length;
        setSavedIndex((i) => Math.max(0, Math.min(i, left - 1)));
        // The Remove button goes with the last card.
        focusNext.current = tab === "saved" && left === 0;
        setStatus(
          // With the keys never read, how many are left is not known.
          left > 0 || savedSkipped > 0 || (keysUnread && saved === null)
            ? "Removed from your saved trades."
            : "Removed. You have no saved trades left.",
        );
      } else {
        // The league block is stripped before posting. A portfolio suggestion is
        // a TradeSuggestion plus a `league` field, and the save schema is strict,
        // so posting it whole meant every bookmark taken from the cross-league
        // panel was rejected and the reader was told the trade could not be
        // saved with no way to work out why. The league is carried alongside in
        // `sleeperLeagueId` and `leagueName`, which is where the row keeps it.
        const { league: _league, ...snapshot } =
          shownSuggestion as AnySuggestion & { league?: unknown };
        const res = await saveSuggestion({
          sleeperLeagueId: leagueId,
          leagueName: leagueNameOf(shownSuggestion, currentSaved?.leagueName),
          suggestion: snapshot,
          grade: shownGrade,
        });
        if (!res.ok) {
          setStatus(res.error);
          return;
        }
        setSavedKeys((keys) => [...keys, shownSuggestion.key]);
        // The saved list is refetched next time it is opened rather than being
        // patched here, so it always reflects what the database actually holds.
        setSaved(null);
        setStatus("Saved. It is in your saved trades.");
      }
    } catch {
      setStatus("That did not work. Try again.");
    } finally {
      setSavePending(false);
    }
  }, [
    currentSaved,
    keysUnread,
    leagueIdOf,
    leagueNameOf,
    saved,
    savedKeys,
    savedSkipped,
    savePending,
    savedSet,
    shownGrade,
    shownSuggestion,
    tab,
  ]);

  const openSaved = useCallback(async () => {
    setTab("saved");
    setSavedIndex(0);
    setCopied(false);
    if (saved !== null) {
      setStatus(savedSummary(saved.length, savedSkipped));
      return;
    }
    setStatus("Loading your saved trades.");
    setSavedError(null);
    const res = await listSavedSuggestions().catch(
      () => ({ ok: false, error: "Your saved trades could not be loaded. Press Saved to try again." }) as const,
    );
    if (!res.ok) {
      setSavedError(res.error);
      setStatus(res.error);
      return;
    }
    const list = res.saved;
    const skipped = res.skipped ?? 0;
    setSaved(list);
    if (keysRead !== true) {
      const keys = list.map((s) => s.suggestionKey);
      setSavedKeys(keys);
      noteKeys(keys);
    }
    setSavedSkipped(skipped);
    focusNext.current = list.length > 0;
    setStatus(savedSummary(list.length, skipped));
  }, [keysRead, saved, savedSkipped]);

  /**
   * Copy the message, not the card.
   *
   * The engine writes `pitch` for the OTHER manager: it opens as a question and
   * says only what the deal does for them. It deliberately omits everything on
   * the card about what the reader gains, because the person receiving it does
   * not care and telling them hands over the reason to say no.
   */
  const copyPitch = useCallback(async () => {
    if (!shownSuggestion) return;
    try {
      await navigator.clipboard.writeText(
        shownSeasonOver ? dropPitchSeasonSentences(shownSuggestion.pitch) : shownSuggestion.pitch,
      );
      setCopied(true);
      setStatus("Pitch copied. Paste it into your league chat.");
    } catch {
      setStatus(
        "Your browser blocked the copy. Open the message preview on the card and select it instead.",
      );
    }
  }, [shownSeasonOver, shownSuggestion]);

  const list = tab === "saved" ? (saved ?? []) : suggestions;
  const at = tab === "saved" ? savedIndex : index;
  const canGoBack = at > 0;
  const canGoForward = at < list.length - 1;
  const isSaved = shownSuggestion ? savedSet.has(shownSuggestion.key) : false;

  /**
   * The position rows, and what they are allowed to offer.
   *
   * Hidden below two groups, because a league that rosters one position has
   * nothing to choose between and a filter with a single option is a control
   * that can only be wrong. Portfolio mode has no single league to read a roster
   * shape from, so it never draws them.
   */
  const positionsAvailable = props.availablePositions ?? [];
  const showPositions = isLeague && positionsAvailable.length > 1;

  /**
   * Toggle one group, keeping the list in the league's own display order.
   *
   * Rebuilt from `positionsAvailable` rather than appended to, so the order
   * never depends on which chip was pressed first. That matters past the
   * cosmetic: the rationale sentence on the card is assembled from this list.
   */
  const nextPositions = (
    list: TradePosition[],
    position: TradePosition,
  ): TradePosition[] =>
    positionsAvailable.filter((p) =>
      p === position ? !list.includes(p) : list.includes(p),
    );

  /**
   * The deal on screen, in the shape the evaluator takes, or null.
   *
   * Null is the same condition that drops the builder link, and for the same
   * reasons: a portfolio deal can come out of any league and holds no roster id
   * for it, and a bookmark can name a league the reader has since left. Neither
   * can be evaluated against a roster, so neither is.
   *
   * Memoised on the suggestion object, not rebuilt per render, because the arrays
   * inside it are the evaluator's identity for the request it is about to make.
   */
  const shownProposal = useMemo(() => {
    const myRosterId = props.myRosterId;
    if (!shownSuggestion || myRosterId === null || myRosterId === undefined) return null;
    const leagueId = leagueIdOf(shownSuggestion, currentSaved?.sleeperLeagueId);
    if (!leagueId || leagueId !== props.sleeperLeagueId) return null;
    return {
      leagueId,
      myRosterId,
      theirRosterId: shownSuggestion.counterparty.rosterId,
      incoming: shownSuggestion.incoming.map(toBuildAsset),
      outgoing: shownSuggestion.outgoing.map(toBuildAsset),
    };
  }, [
    currentSaved?.sleeperLeagueId,
    leagueIdOf,
    props.myRosterId,
    props.sleeperLeagueId,
    shownSuggestion,
  ]);

  /** Said out loud on every chip press, because nothing else changes on screen. */
  const announceToggle = (
    position: TradePosition,
    added: boolean,
    side: "receive" | "send",
  ) => {
    setStatus(
      `${TRADE_POSITION_LABEL[position]} ${added ? "added to" : "removed from"} what you ${side}. Press Search to apply.`,
    );
  };

  /** A failed search is about the suggestions, never about the saved trades. */
  const searchError = tab === "suggestions" ? error : null;
  const filterNote = refreshNote ?? (filledIn ? props.choicesNote : null);
  const firstChip = (row: HTMLDivElement | null) => row?.querySelector<HTMLElement>("button[aria-pressed]")?.focus();

  return (
    <div
      ref={rootRef}
      className="space-y-4"
      onFocus={(e) => {
        lastFocus.current = { el: e.target, inForm: formRef.current?.contains(e.target) === true };
      }}
    >
      <form
        ref={formRef}
        onSubmit={(e) => {
          e.preventDefault();
          if (pending) return;
          void search(sessionExcluded, isLeague ? 0 : cursor);
        }}
      >
        {/* A framed tray with a header band, the shape every other control group
            on the site wears (components/dashboard-panel.tsx). It was a bare
            fieldset whose legend floated on the border, which reads as a caption
            rather than as the top of a container, and the tiers inside ran
            together with no seam between one question and the next. */}
        <section
          aria-labelledby={filtersId}
          className="border-t border-line-soft"
        >
          <div className="flex items-center gap-2 border-b border-line-soft py-3">
            <SlidersHorizontal
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-accent"
            />
            <h3
              id={filtersId}
              ref={filtersRef}
              tabIndex={-1}
              className="text-[13px] font-bold uppercase tracking-[0.16em] text-ink focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              What you are after
            </h3>
          </div>

          <div className="divide-y divide-line-soft">
            {filterNote && (
              <p className="px-4 py-3 text-sm leading-relaxed text-ink">{filterNote}</p>
            )}
            {/* Both answers are about the season ahead, so neither is asked
                once it is over. */}
            {!seasonOver && (
            <div className="px-4 py-4">
              {/* WHAT THE RANKING MEASURES.

                  This was a five-option select naming SHAPES of deal
                  (consolidate, split, collect picks, get younger). It asked the
                  wrong question. A manager opening this tab is not thinking
                  about the shape of a package, they are thinking about whether
                  they are trying to win in December or trying to win the trade,
                  and those two answers order the same league completely
                  differently.

                  Two buttons rather than a select, because there are two
                  answers and both fit on screen. A select hides one of them
                  behind an interaction and reads the chosen one back as a value
                  rather than as a choice; a radio group says out loud that
                  there are two and which one is on.

                  Not rendered at all in a redraft league. There the answer
                  follows from the league rather than from a preference, and
                  offering a toggle whose other position the engine would ignore
                  is worse than offering none. The sentence in its place says
                  why. */}
              {showStrategy ? (
                // A real fieldset of real radios, drawn as a segmented strip.
                //
                // Not role="radiogroup" over two buttons, which is the shape
                // this wants to be and the one that ships broken: ARIA says a
                // radio group is arrow-navigable, and two buttons with
                // aria-checked are not, so a keyboard reader meets a control
                // that announces itself as a radio group and then refuses to
                // behave like one. Native inputs get arrow keys, the
                // one-tab-stop-per-group rule, and the platform's own
                // announcement, for free and in every screen reader.
                //
                // The input is not display:none. A hidden input is not
                // focusable, which would take the whole group out of the tab
                // order; it is drawn under its label with peer- styling.
                <fieldset className="min-w-0 border-0 p-0">
                  <legend className="block p-0 text-sm font-semibold text-ink">
                    What the ranking should chase
                  </legend>
                  <div className="mt-2 flex flex-wrap gap-2 border-b border-line-soft pb-2">
                    {TRADE_STRATEGIES.map((option) => (
                      <div key={option.key} className="relative min-w-[8rem] flex-1">
                        <input
                          type="radio"
                          id={`${strategyLabelId}-${option.key}`}
                          name={`${strategyLabelId}-strategy`}
                          value={option.key}
                          checked={strategy === option.key}
                          onChange={() => {
                            setStrategy(option.key);
                            // A different question, so the portfolio walk starts
                            // over rather than resuming with leagues already
                            // visited under the old one.
                            setCursor(0);
                            setLeaguesLeft(null);
                            // Just the instruction. The radio's own accessible
                            // name already carried the label and the blurb, and
                            // repeating the blurb here read the longest part of
                            // it twice in a row on every arrow press.
                            setStatus(`${option.label} selected. Press Search to apply.`);
                          }}
                          className="peer absolute h-px w-px overflow-hidden opacity-0"
                        />
                        <label
                          htmlFor={`${strategyLabelId}-${option.key}`}
                          // The transparent border is a placeholder that stops
                          // the checked state from shifting the layout. It is
                          // also the only thing that survives forced-colors
                          // mode: forced colors replaces the `bg-violet`
                          // fill and the real radio is a 1px transparent
                          // square, so with the fill stripped both options look
                          // identical and nothing on screen would say which is
                          // on.
                          className="flex min-h-11 cursor-pointer items-center justify-center border border-transparent px-3 py-2 text-center text-sm font-bold text-ink-muted transition-colors hover:bg-wash peer-checked:bg-violet peer-checked:text-on-violet peer-checked:forced-colors:border-[Highlight] peer-checked:forced-colors:text-[Highlight] peer-focus-visible:outline peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus"
                        >
                          {/* The label a sighted reader sees, then the
                              difference between the two options, which is the
                              part they cannot infer from one word. Read out on
                              every arrow press, which is the moment it is
                              needed; a hint under the group is read once, on
                              arrival, and by then the reader has not yet met
                              either option. */}
                          {option.label}
                          <span className="sr-only">: {option.blurb}</span>
                        </label>
                      </div>
                    ))}
                  </div>
                  {/* What the choice currently in force actually does. Outside
                      the group and not wired to it with aria-describedby: it
                      changes as the selection changes, so attaching it to each
                      radio would read the OLD sentence on the press that
                      replaced it. */}
                  {/* Which mode is on and why, in one line: the inferred
                      reason while the reader is on the mode the page chose,
                      their own choice once they move it. */}
                  <p className="mt-2 text-xs text-ink-muted">
                    {props.strategyReason && strategy === (props.defaultStrategy ?? "contender")
                      ? props.strategyReason
                      : strategy === "contender"
                        ? "Compete, as you chose: only deals that add lineup points, ranked by projected wins."
                        : "Rebuild, as you chose: ranked on value, youth and picks."}
                  </p>
                </fieldset>
              ) : (
                <>
                  <span className="block text-sm font-semibold text-ink">
                    What the ranking chases
                  </span>
                  <p className="mt-2 text-xs text-ink-muted">
                    {props.strategyReason ??
                      "One-season league: only deals that add points to your lineup, ranked by projected wins."}
                  </p>
                </>
              )}
            </div>
            )}

            {/* POSITIONS. Two rows rather than one control, because they are two
                independent asks and a reader routinely sets only one of them. */}
            {showPositions && (
              <div className="grid gap-3 px-4 py-4 sm:grid-cols-2">
                <div ref={giveRow}>
                <PositionFilter
                  side="out"
                  positions={positionsAvailable}
                  selected={givePositions}
                  onToggle={(position) => {
                    const next = nextPositions(givePositions, position);
                    setGivePositions(next);
                    announceToggle(position, next.includes(position), "send");
                  }}
                  onClear={() => {
                    firstChip(giveRow.current);
                    setGivePositions([]);
                    setStatus(
                      "Cleared the positions you would send. Press Search to apply.",
                    );
                  }}
                />
                </div>
                <div ref={wantRow}>
                <PositionFilter
                  side="in"
                  positions={positionsAvailable}
                  selected={wantPositions}
                  onToggle={(position) => {
                    const next = nextPositions(wantPositions, position);
                    setWantPositions(next);
                    announceToggle(position, next.includes(position), "receive");
                  }}
                  onClear={() => {
                    // The Clear button goes with the last position.
                    firstChip(wantRow.current);
                    setWantPositions([]);
                    setStatus("Cleared the positions you want. Press Search to apply.");
                  }}
                />
                </div>
              </div>
            )}

            {/* NAMED PLAYERS. More specific than a position, and the engine
                treats them that way: naming somebody stands the position ask on
                that side down rather than trying to satisfy both.

                Each row takes several. Everyone named on a side has to be in
                the deal on that side, so two names is one package and not two
                separate questions. */}
            {isLeague &&
              ((props.theirPlayers?.length ?? 0) > 0 ||
                (props.myPlayers?.length ?? 0) > 0) && (
                <div className="grid gap-4 px-4 py-4 sm:grid-cols-2">
                  {(props.myPlayers?.length ?? 0) > 0 && (
                    <PlayerPackagePicker
                      filterLabel="Find a player to send"
                      label="Players you would move"
                      hint="What they bring back as a package."
                      addLabel="Add a player you would move"
                      chipsLabel="Players you would send in the deal"
                      emptyNote="No players picked. Add one or more and every deal will send all of them."
                      options={props.myPlayers ?? []}
                      selected={offerPlayerIds}
                      onChange={setOfferPlayerIds}
                      onAnnounce={setStatus}
                      max={MAX_NAMED_PLAYERS}
                    />
                  )}
                  {(props.theirPlayers?.length ?? 0) > 0 && (
                    <PlayerPackagePicker
                      filterLabel="Find a player to get"
                      label="Players you want"
                      hint="What they would cost, together."
                      addLabel="Add a player you want"
                      chipsLabel="Players you want in the deal"
                      emptyNote="No players picked. Add one or more and every deal will bring all of them back."
                      options={props.theirPlayers ?? []}
                      selected={targetPlayerIds}
                      onChange={setTargetPlayerIds}
                      onAnnounce={setStatus}
                      max={MAX_NAMED_PLAYERS}
                    />
                  )}
                </div>
              )}

            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line-soft py-4">
              {/* Says what it does. This used to read "Find another trade" and
                  re-ran a deterministic search with unchanged inputs, which
                  handed back the trade already on screen. The sentence that sat
                  beside it explained the arrows, which are their own labeled
                  controls twenty pixels lower. */}
              {/* aria-disabled: a disabled button drops focus while it works. */}
              <button
                type="submit"
                aria-disabled={pending}
                aria-describedby={!pending && searchError ? errorId : undefined}
                className="ss-btn ss-btn-violet"
              >
                {pending ? (
                  <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                ) : (
                  <Search aria-hidden="true" className="h-4 w-4" />
                )}
                {hasSearched ? "Search" : "Find me a trade"}
              </button>
              {!isLeague && leaguesLeft !== null && leaguesLeft > 0 && (
                <p className="text-xs text-ink-muted">
                  {leaguesLeft} {leaguesLeft === 1 ? "league" : "leagues"} still to
                  search.
                </p>
              )}
            </div>
          </div>
        </section>
      </form>

      {/* Every result, move, pass, and save lands here. Polite so it waits for
          the reader to finish what they were reading rather than cutting in. */}
      <p aria-live="polite" className="sr-only">
        <span key={status.n}>{status.text}</span>
      </p>

      {/* Two toggles over one region, drawn as a segmented strip so they read as
          a choice rather than as two loose buttons on the page background. Each
          carries its own count, which is the thing a reader actually wants from
          a tab label. */}
      <div className="flex items-center">
        <TabButton
          active={tab === "suggestions"}
          Icon={Lightbulb}
          count={suggestions.length}
          onClick={() => {
            setTab("suggestions");
            setCopied(false);
            setStatus(
              suggestions.length > 0
                ? `Suggestions. Trade ${index + 1} of ${suggestions.length}.`
                : "Suggestions.",
            );
          }}
        >
          Suggestions
        </TabButton>
        {props.isSignedIn ? (
          <TabButton
            active={tab === "saved"}
            Icon={Bookmark}
            count={keysUnread ? 0 : savedKeys.length}
            onClick={() => void openSaved()}
          >
            Saved
          </TabButton>
        ) : (
          <Link
            href="/login"
            className="ss-btn ss-btn-outline ss-btn-sm border-dashed"
          >
            <Bookmark aria-hidden="true" className="h-4 w-4" />
            Sign in to save
          </Link>
        )}
      </div>

      {keysUnread && (
        <p id={keysNoteId} className="border-b border-line-soft py-3 text-sm leading-relaxed text-ink">
          Your saved marks could not be loaded, so a trade you saved before may not show as saved.
          Press Saved to load them.
        </p>
      )}

      {!pending && customized.length > 0 && (
        <p className="border-b border-line-soft py-3 text-sm leading-relaxed text-ink">
          <strong className="font-bold">Customized by you.</strong> Your saved choices were used in{" "}
          {customized.map((l, i) => (
            <span key={l.sleeperLeagueId}>
              {i > 0 && ", "}
              <Link
                href={`${leaguePath(l.sleeperLeagueId, "/trade-ideas")}#${CHOICES_PANEL_ID}` as Route}
                className="inline-flex min-h-11 items-center font-bold underline underline-offset-4 hover:no-underline"
              >
                {l.name}
              </Link>
            </span>
          ))}
          . Open a league to see or change them.
        </p>
      )}

      {!pending && staleNotice && (
        <p className="border-b border-line-soft py-3 text-sm leading-relaxed text-ink">
          {staleNotice}
        </p>
      )}

      {/* Stays while the retry runs, so the button keeps focus. */}
      {(choicesUnread.length > 0 || failedLeagues > 0) && (
        <div className="border-b border-line-soft py-3 text-sm leading-relaxed text-ink">
          {failedLeagues > 0 && <p>{noneLoaded ? NONE_LOADED : failedText(failedLeagues)}</p>}
          {choicesUnread.length > 0 && <p>{unreadText(choicesUnread)}</p>}
          <button
            type="button"
            aria-disabled={pending}
            onClick={() => {
              if (pending) return;
              void search(sessionExcluded, failedWalk.current.from ?? searchedFrom.current);
            }}
            className="ss-btn ss-btn-outline ss-btn-sm mt-2"
          >
            Search those leagues again
          </button>
        </div>
      )}

      {pending && (
        <p className="flex items-center gap-2 border-b border-line-soft py-4 text-sm text-ink-muted">
          <Loader2 aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none" />
          Working through the rosters.
        </p>
      )}

      {/* Not an alert: the live region above has already said it. */}
      {!pending && searchError && (
        <p
          id={errorId}
          className="border-l-2 border-line pl-3 text-sm text-signal-danger"
        >
          {searchError}
        </p>
      )}

      {tab === "saved" && savedError && (
        <p className="border-l-2 border-line pl-3 text-sm text-signal-danger">{savedError}</p>
      )}

      {tab === "saved" && saved !== null && savedSkipped > 0 && (
        // With no card left, this is where focus lands.
        <p
          ref={shownSuggestion ? undefined : emptyRef}
          tabIndex={-1}
          className="border-l-2 border-line pl-3 text-sm text-signal-danger"
        >
          {skippedText(savedSkipped)}
        </p>
      )}

      {tab === "suggestions" && passFailed && (
        <p id={passFailedId} className="border-l-2 border-line pl-3 text-sm text-signal-danger">
          {PASS_NOT_SAVED}
        </p>
      )}

      {!pending && !searchError && shownSuggestion && (
        // A named region, labeled by the card's own headline, so the deal is
        // one thing a screen reader can jump to and step out of rather than a
        // run of paragraphs between two buttons.
        <section ref={cardRef} aria-labelledby={headingId} className="space-y-3">
          {/* Position first, so a reader knows where they are before they read
              the deal. It is real text rather than an aria-only string, because
              a sighted reader needs to know there are eleven more just as much.

              A bar rather than three loose controls: the counter sits between
              the two arrows that move it, in its own tray, so the relationship
              is the layout rather than something to work out. */}
          <div className="flex items-center gap-2 border-b border-line-soft py-3">
            <button
              type="button"
              onClick={() => go(-1)}
              disabled={!canGoBack}
              aria-label="Previous trade"
              className={NAV_BUTTON_CLASS}
            >
              <ChevronLeft aria-hidden="true" className="h-4 w-4" />
              <span aria-hidden="true" className="hidden sm:inline">
                Previous
              </span>
            </button>

            <div className="min-w-0 flex-1 text-center">
              <p className="truncate text-sm font-bold tabular-nums text-ink">
                Trade {at + 1}{" "}
                <span className="font-medium text-ink-muted">of {list.length}</span>
              </p>
              {/* What is behind the window, once, in three words rather than a
                  sentence hanging off the end of the row. */}
              {tab === "suggestions" && (meta?.beyondWindow ?? 0) > 0 && (
                <p className="mt-0.5 flex items-center justify-center gap-1 text-xs text-ink-subtle">
                  <Layers aria-hidden="true" className="h-3 w-3" />
                  {meta?.beyondWindow} more ranked behind
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => go(1)}
              disabled={!canGoForward}
              aria-label="Next trade"
              className={NAV_BUTTON_CLASS}
            >
              <span aria-hidden="true" className="hidden sm:inline">
                Next
              </span>
              <ChevronRight aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>

          {/* tabIndex -1 makes this a focus target without putting it in the tab
              order; focus lands here after every move. It keeps a visible ring
              rather than outline-none, because a sighted keyboard user needs to
              see where focus went just as much as anyone else. */}
          <div
            data-card-focus
            tabIndex={-1}
            className=""
          >
            <TradeFinderCard
              suggestion={shownSuggestion}
              grade={shownGrade}
              sleeperLeagueId={leagueIdOf(shownSuggestion, currentSaved?.sleeperLeagueId)}
              linkUsername={props.linkUsername ?? null}
              headingId={headingId}
              leagueLabel={leagueNameOf(shownSuggestion, currentSaved?.leagueName)}
              // The grade moves into the evaluation below whenever there is
              // going to be one, so the same verdict is never on screen twice.
              showGrade={!shownProposal}
              builderHref={builderHrefOf(
                shownSuggestion,
                leagueIdOf(shownSuggestion, currentSaved?.sleeperLeagueId),
              )}
              // Once the full evaluation below has run, the card's season
              // figure is the evaluation's, so one deal shows one number.
              simulated={simulatedByKey[shownSuggestion.key] ?? null}
              // Rebuild leads on value; every other mode and league kind on
              // the season figure.
              mode={
                shownSeasonOver || (props.isDynasty !== false && appliedStrategy === "value")
                  ? "rebuild"
                  : "win-now"
              }
              seasonOver={shownSeasonOver}
            />
          </div>

          <PickSourceNotice
            pickSourceDisplay={pickPricedBy?.pickSourceDisplay}
            sourceDisplay={pickPricedBy?.sourceDisplay}
            partial={pickPricedBy?.pickSourcePartial}
          />

          {currentSaved && (
            <p className="text-xs text-ink-muted">
              Saved {formatEastern(currentSaved.savedAtIso)}. Values are as they were
              then.
            </p>
          )}

          {/* What you can do with the deal, in its own tray under it. The labels
              are one or two words because the icon carries the rest; the
              accessible name spells out what a two-word label leaves implied, so
              a screen reader user pulling up the button list finds "Pass on this
              trade" rather than "Pass". */}
          <div className="flex flex-wrap gap-3 border-t border-line-soft pt-3">
            <button
              type="button"
              onClick={() => void copyPitch()}
              aria-label="Copy the message to send the other manager"
              className={ACTION_BUTTON_CLASS}
            >
              {copied ? (
                <Check aria-hidden="true" className="h-4 w-4 text-signal-success" />
              ) : (
                <Copy aria-hidden="true" className="h-4 w-4" />
              )}
              <span aria-hidden="true">{copied ? "Copied" : "Copy pitch"}</span>
            </button>

            {props.isSignedIn ? (
              <button
                type="button"
                onClick={() => void toggleSave()}
                aria-disabled={savePending}
                aria-describedby={keysUnread ? keysNoteId : undefined}
                aria-label={
                  tab === "saved"
                    ? "Remove this trade from your saved trades"
                    : isSaved
                      ? "Remove this trade from your saved trades"
                      : "Save this trade for later"
                }
                className={ACTION_BUTTON_CLASS}
              >
                {tab === "saved" ? (
                  <Trash2 aria-hidden="true" className="h-4 w-4" />
                ) : isSaved ? (
                  <BookmarkCheck aria-hidden="true" className="h-4 w-4 text-accent" />
                ) : (
                  <Bookmark aria-hidden="true" className="h-4 w-4" />
                )}
                <span aria-hidden="true">
                  {tab === "saved" ? "Remove" : isSaved ? "Saved" : "Save"}
                </span>
              </button>
            ) : (
              <Link
                href="/login"
                className="ss-btn ss-btn-outline ss-btn-sm border-dashed"
              >
                <Bookmark aria-hidden="true" className="h-4 w-4" />
                Sign in to save
              </Link>
            )}

            {tab === "suggestions" && (
              <button
                type="button"
                onClick={() => void decline()}
                aria-label="Pass on this trade"
                aria-describedby={passFailed ? `${passNoteId} ${passFailedId}` : passNoteId}
                className="ss-btn ss-btn-outline ss-btn-sm"
              >
                <ThumbsDown aria-hidden="true" className="h-4 w-4" />
                <span aria-hidden="true">Pass</span>
              </button>
            )}
          </div>

          {/* The note the Pass button is described by. aria-hidden would take it
              out of the tree the description resolves from, so it stays visible
              text and the button points at it rather than restating it. */}
          {tab === "suggestions" && (
            <p id={passNoteId} className="text-xs text-ink-subtle">
              Passing hides a trade for two weeks
              {props.isSignedIn ? "" : ", this visit only while signed out"}.
            </p>
          )}

          {/* THE FULL EVALUATION, the same one the builder renders.
              Below the actions rather than above them, and that order is
              deliberate. Copy, Save and Pass are about the DEAL and a reader
              flicking through twelve of them reaches for Pass on every card;
              putting three screens of evaluation between the card and that
              button would make the common move the buried one. The evaluation is
              the deep read, so it sits where a deep read belongs.

              Its own section with its own heading, so a screen reader user can
              jump to it or step over it in one move. Not keyed on the
              suggestion: the component caches every answer it has already paid
              for, and remounting would throw that away on each press of Next. */}
          {shownProposal && (
            <section aria-labelledby={evaluationId} className="pt-2">
              <h3 id={evaluationId} className="sr-only">
                {seasonOver ? "Trade evaluation" : "What this trade does to your season"}
              </h3>
              <SuggestionEvaluation
                suggestionKey={shownSuggestion.key}
                sleeperLeagueId={shownProposal.leagueId}
                searchedUsername={props.searchedUsername ?? null}
                source={props.source ?? null}
                myRosterId={shownProposal.myRosterId}
                theirRosterId={shownProposal.theirRosterId}
                incoming={shownProposal.incoming}
                outgoing={shownProposal.outgoing}
                myTeamLabel={props.myTeamName ?? "Your team"}
                theirTeamLabel={shownSuggestion.counterparty.teamName}
                grade={shownGrade}
                positionalWarByPlayer={props.positionalWarByPlayer}
                strategy={props.isDynasty === false ? null : appliedStrategy}
                onImpact={recordImpact}
                seasonOver={seasonOver}
              />
            </section>
          )}
        </section>
      )}

      {/* With bookmarks left unread, the line above is the answer instead. */}
      {!pending && !shownSuggestion && tab === "saved" && saved !== null && savedSkipped === 0 && (
        <div ref={emptyRef} tabIndex={-1} className="py-12">
          <p className="flex items-center gap-2 text-base font-semibold text-ink">
            <Bookmark aria-hidden="true" className="h-4 w-4 text-ink-subtle" />
            No saved trades yet.
          </p>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">
            Press Save on a suggestion and it will be here, exactly as it was shown.
          </p>
        </div>
      )}

      {!pending && !searchError && !shownSuggestion && tab === "suggestions" && hasSearched && (
        <EmptyState
          rootRef={emptyRef}
          customized={customized.length > 0}
          mode={props.mode}
          meta={meta}
          seasonComplete={seasonOver}
          strategy={appliedStrategy}
          leaguesLeft={leaguesLeft}
          failedLeagues={failedLeagues}
          noneLoaded={noneLoaded}
          declinedAll={sessionExcluded.length > 0}
          question={question}
        />
      )}
    </div>
  );
}

function openingQuestion(props: TradeFinderProps): Question {
  const wanted = (props.defaultWantPositions?.length ?? 0) > 0;
  return { wanted, wantedIsSaved: wanted, positions: wanted, package: false };
}

const PASS_NOT_SAVED = "Hidden for this visit only. Your pass could not be saved, so that trade may come back.";

/** Said beside an empty answer that saved choices had a part in. */
const CHOICES_NARROW = "Your saved choices narrow this search, so removing one may open something up.";

function unreadText(leagues: { name: string }[]): string {
  const names = leagues.map((l) => l.name).join(", ");
  return `Your saved choices for ${names} could not be read, so ${leagues.length === 1 ? "that league was" : "those leagues were"} not searched.`;
}

const PARTIAL_ANSWER = "No trade found in the leagues that loaded.";
const NONE_LOADED = "None of the leagues in this search could be loaded.";

function failedText(count: number): string {
  return count === 1
    ? "1 league could not be loaded, so it was not searched."
    : `${count} leagues could not be loaded, so they were not searched.`;
}

function skippedText(count: number): string {
  return count === 1
    ? "1 saved trade could not be shown because its stored copy could not be read."
    : `${count} saved trades could not be shown because their stored copies could not be read.`;
}

/** What is said when the Saved tab opens. */
function savedSummary(shown: number, skipped: number): string {
  if (shown === 0) return skipped > 0 ? skippedText(skipped) : "You have not saved any trades yet.";
  const counted = `Saved trades. ${shown} ${shown === 1 ? "trade" : "trades"}.`;
  return skipped > 0 ? `${counted} ${skippedText(skipped)}` : counted;
}

function describeFound(count: number, limited = false): string {
  if (count === 0) return `No trade to suggest with these settings.${limited ? ` ${CHOICES_NARROW}` : ""}`;
  return count === 1
    ? "Found one trade."
    : `Found ${count} trades. Showing trade 1 of ${count}. Use Previous and Next to move between them.`;
}

// min-w-11 as well as min-h-11. Below sm the word beside the chevron is hidden
// and the button is a 16px icon in 24px of padding, which is a 40px target: the
// minimum has to be stated on both axes or the mobile state quietly misses it.
// The word is a label, not data; the icon plus the button's aria-label carry the
// same meaning at every width.
const NAV_BUTTON_CLASS =
  "ss-btn ss-btn-outline ss-btn-sm min-w-11 gap-1";

const ACTION_BUTTON_CLASS =
  "ss-btn ss-btn-outline ss-btn-sm";

/**
 * Two buttons rather than a tablist.
 *
 * A tablist promises arrow-key navigation between the tabs and a matching set of
 * tabpanels, and this is two toggles over one region. `aria-pressed` says what
 * is actually true: one of them is currently on.
 */
function TabButton({
  active,
  Icon,
  count,
  onClick,
  children,
}: {
  active: boolean;
  Icon: typeof Lightbulb;
  /** How many trades are behind this toggle. Zero renders no badge. */
  count: number;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      // The count rides in the accessible name rather than being read as a
      // stray number after the label, which is what a bare "(3)" does.
      aria-label={count > 0 ? `${children}, ${count}` : children}
      className="ss-seg -ml-[2px] flex-1 gap-2 first:ml-0 sm:flex-none"
    >
      <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
      <span aria-hidden="true">{children}</span>
      {count > 0 && (
        <span
          aria-hidden="true"
          className={`ss-tag ss-fig ${
            active ? "ss-tag-lamp" : "ss-tag-dashed"
          }`}
        >
          {count}
        </span>
      )}
    </button>
  );
}

/**
 * Nothing to show.
 *
 * Says WHY, because "no results" on a feature like this reads as a broken
 * feature. The four real reasons are a league nobody has synced, a portfolio we
 * have already walked to the end of, a shortlist the reader has passed their way
 * through, and a genuine answer of no: every trade the engine could build either
 * helps nobody or would be laughed at.
 */
function EmptyState({
  rootRef,
  customized,
  mode,
  meta,
  seasonComplete,
  strategy,
  leaguesLeft,
  failedLeagues,
  noneLoaded,
  declinedAll,
  question,
}: {
  rootRef: React.Ref<HTMLDivElement>;
  /** Portfolio mode: saved choices were used in at least one league searched. */
  customized: boolean;
  mode: "league" | "portfolio";
  meta: TradeFinderMeta | null;
  seasonComplete: boolean;
  /**
   * What the ranking was chasing.
   *
   * Only read on the portfolio branch, and only to explain an empty answer. The
   * cross-league walk merges several leagues into one shortlist, so there is no
   * single engine notice it could carry; the reason still has to be said, or a
   * reader looking at forty other rosters concludes the search broke.
   */
  strategy: TradeStrategy;
  leaguesLeft: number | null;
  /** Portfolio mode: leagues this walk could not load. */
  failedLeagues: number;
  /** Portfolio mode: the last search loaded none of its leagues. */
  noneLoaded: boolean;
  declinedAll: boolean;
  /**
   * The question this answers, so the reader is pointed at the control that
   * narrowed it: the positions, or more than one name on a side. A league can
   * hold no level deal for two players together and several for either alone.
   */
  question: Question;
}) {
  const limited = mode === "league" ? meta?.limited === true || question.wantedIsSaved : customized;
  return (
    <div ref={rootRef} tabIndex={-1} className="py-12">
      <p className="flex items-center gap-2 text-base font-semibold text-ink">
        <SearchX aria-hidden="true" className="h-4 w-4 shrink-0 text-ink-subtle" />
        {mode === "portfolio" && noneLoaded
          ? NONE_LOADED
          : declinedAll
          ? "That is everything we found."
          : mode === "portfolio" && failedLeagues > 0
            ? PARTIAL_ANSWER
            : "No trade to suggest."}
      </p>
      {mode === "league" ? (
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          {/* The engine's own reason first, when it has one. It fires for a
              question that could not have had an answer (players named across
              two rosters, a player we cannot price), and for the one case where
              the search DID run and refused everything it built: a contender
              search in a league where nothing on the board would add points to
              this lineup. In all of them every sentence below would be
              misleading, because the league is not short of deals. */}
          {meta?.notice
            ? // Both sentences when both apply. The engine's reason is the
              // accurate one and the position chips are the actionable one, and
              // suppressing the second sent a reader who had just pressed four
              // chips looking for a cause somewhere else. They can co-occur:
              // the position gate runs BEFORE the lineup floor, so a floored
              // deal did satisfy the chips.
              `${meta.notice}${question.positions ? ` ${question.wantedIsSaved ? "Your saved positions" : "The positions you picked"} narrow it further, so clearing them may open something up.` : ""}`
            : declinedAll
              ? "Search again for a fresh set, or change what you are after."
              : meta && meta.consideredTeams === 0 && question.wanted
                ? // The positions come first: a team can have plenty it would
                  // move and none of it where the reader asked.
                  `No other team has a player at ${question.wantedIsSaved ? "your saved positions" : "those positions"} that it would move. Clear the positions above, or add another, to look wider.`
              : meta && meta.consideredTeams === 0
                ? `No other team has a piece it would move ${limited ? "once your saved choices are applied" : "yet"}.`
                : question.package
                  ? "Nothing comes back level for those players as one package. Remove one of them, or send them in separate deals."
                  : question.positions
                    ? "Nothing that fits those positions comes back level. Widen them, or clear one side."
                    : "Nothing we could build helps you or would be accepted. Name a player above to see what he would cost, or what he would bring back."}
        </p>
      ) : (
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          {noneLoaded
            ? "Search those leagues again in a moment."
            : failedLeagues > 0
            ? leaguesLeft && leaguesLeft > 0
              ? "Search again for the rest of your leagues."
              : "Search those leagues again to cover them."
            : leaguesLeft && leaguesLeft > 0
            ? "Nothing in those leagues. Search again for the rest."
            : strategy === "contender"
              ? // The floor applies here too, and the walk cannot carry a
                // per-league reason back, so the reason is stated from what we
                // do know: which question was asked. Without it this is the
                // exact "no trade to suggest" that the league page's own notice
                // exists to avoid.
                `Every league we can read has been searched, and nothing in them adds points to your starting lineup. Switch to ${strategyLabel("value")} to see the deals that win on what the pieces are worth.`
              : "Every league we can read has been searched."}
        </p>
      )}
      {limited && <p className="mt-2 text-sm leading-relaxed text-ink">{CHOICES_NARROW}</p>}
      {/* A finished season is explained once, at the top of the page. */}
      {meta?.lineupUnavailable && !seasonComplete && (
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          No projections loaded yet, so trades here are measured on value alone.
        </p>
      )}
    </div>
  );
}
