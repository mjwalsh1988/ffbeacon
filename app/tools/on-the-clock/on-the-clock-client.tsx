"use client";

/**
 * Client root for the On The Clock draft cockpit.
 *
 * PHASE 5 (live data wiring). The draft DATA flow is now live:
 *   - connect -> GET /api/on-the-clock/leagues (no Sleeper from the client),
 *   - select a league -> GET /api/on-the-clock/draft?draft_id= (warm read; the
 *     server warms a cold cache once through the durable lock),
 *   - Sync draft -> POST /api/on-the-clock/draft/sync (server-enforced cooldown),
 *   - an open room ALSO refreshes itself on the draft's shared auto interval
 *     (lib/on-the-clock/use-draft-sync.ts), which claims the same durable lock, so
 *     a dozen tabs on one draft still produce one Sleeper fetch a minute between
 *     them. It stops the moment the draft reports complete,
 *   - Supabase Realtime on on_the_clock_pick_cache merges co-viewer picks with NO
 *     Sleeper call.
 * The draft board, pick list, My Draft, on-the-clock status, and connected-team
 * detection all read from the live shaped cache.
 *
 * LIVE (Phase 6A/6B/6C): the available Big Board, Best remaining by position, BOTH
 * recommendation cards (Best Available = pure value; Team Need = value-aware roster
 * need via lib/on-the-clock/recommend.ts), AND the Trade Builder (pool-aware value
 * check via lib/on-the-clock/trade-analyzer.ts; pick values projected from the
 * board and flagged estimated). No mock panels remain.
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import {
  ArrowLeft,
  LayoutGrid,
  List,
  Loader2,
  WifiOff,
} from "lucide-react";
import { adpNaming } from "@/lib/on-the-clock/adp";
import type {
  BuildMode,
  LeagueCard,
  OnTheClockSettings,
  PlayerPool,
  ShapedDraftCache,
  ShapedPick,
  SyncStatus,
} from "@/lib/on-the-clock/types";
import type {
  BoardResult,
  DraftPosition,
  RankedPlayer,
} from "@/lib/on-the-clock/board-types";
import type { SimulatedPick } from "@/lib/on-the-clock/adp-sim";
import { trackEvent } from "@/lib/analytics";
import type { TeamRollup } from "@/lib/on-the-clock/rosters";
import type { Award } from "@/lib/on-the-clock/awards";
import type { DraftGrade } from "@/lib/on-the-clock/draft-grade";
import type { PickSurplus } from "@/lib/on-the-clock/surplus";
import type { PassedOn } from "@/lib/on-the-clock/draft-recap";
import type { TradeItemGroup } from "@/lib/on-the-clock/trade-analyzer";
import type { CurrentDraftPick } from "@/lib/on-the-clock/pick-ownership";
import type { DraftSnapshotPayload } from "@/lib/on-the-clock/snapshot-types";
import { countChangedForRoster } from "@/lib/on-the-clock/injury-since-draft";
import { recommend } from "@/lib/on-the-clock/recommend";
import { countsTowardMyNeeds } from "@/lib/on-the-clock/my-pick";
import {
  buildCaveat,
  buildRationale,
  type RationaleInput,
  type RationalePoint,
  type SeasonFinish,
} from "@/lib/on-the-clock/rationale";
// NOTE: no static import of "@/lib/supabase/client" here. Its only use in this
// file is the Realtime channel below, and that import brings in the whole
// browser Supabase client (GoTrue, WebSocket code: 242 kB raw across two
// chunks per the PERF-T031 audit). It is loaded dynamically inside the effect
// instead, so a reader who never opens a live draft never pays for it.
import {
  useDraftSync,
  type SyncBlockedReason,
  type SyncRunner,
} from "@/lib/on-the-clock/use-draft-sync";
import {
  fetchLeagues,
  fetchDraft,
  syncDraft,
  fetchBoard,
  fetchSnapshot,
  fetchTransactions,
  fetchPulse,
  fetchPlayerBrief,
  type LookupRequest,
  type OtcPulsePayload,
} from "@/lib/on-the-clock/client";
import {
  classifyLookupFailure,
  isNotTheUsername,
  LOOKUP_FAILED_MESSAGE,
  LOOKUP_THROTTLED_MESSAGE,
} from "@/lib/on-the-clock/lookup-failure";
import { SleeperHandleGate } from "@/components/sleeper-handle/handle-gate";
import type { IdentityCardStatus } from "@/components/sleeper-handle/identity-card";
import { gateViewer, type SleeperViewer } from "@/lib/sleeper-handle/types";
import type { HandleGateState } from "@/lib/sleeper-handle/types";
import type { PublicOffer } from "@/lib/commerce/public-offer";
import type { PulsePlayerSummary } from "@/lib/on-the-clock/pulse-types";
import type {
  HistoryTransaction,
  TradeHistoryContext,
} from "@/lib/on-the-clock/trade-history";
import {
  deriveDraftState,
  mapRealtimePickRow,
  mergePick,
  teamNameForSeat,
  teamNameForRoster,
  lastPickLabel as lastPickLabelFor,
  formatLastSynced,
  syncStatusLine,
  excludeDrafted,
  filterPool,
  inferPlayerPool,
  describeInferredPool,
  draftShapeFromMeta,
  sameDraftCacheContent,
} from "@/lib/on-the-clock/draft-derive";
import { turnPhase, waitingSentence } from "@/lib/on-the-clock/turn-state";
import { formatEastern, formatEasternDate } from "@/lib/datetime";
// NOTE: no static imports here for buildTradeCatalog, buildTeamRollups,
// computeDraftAwards, computeDraftGrades, computePickSurplus, buildMarketCurve,
// tradeMarginsFor, computePassedOn, buildRecapText, buildPickValueLookup, or
// lookupPickValue. None of them answer anything the default "pick" view shows,
// and together they are about 3,000 lines (awards.ts alone is 1,285). They are
// loaded as a group through lib/on-the-clock/heavy-engines.ts, dynamically,
// the first time a view besides "pick" needs them; see the `heavyEngines`
// state and effect below (PERF-T031).
import {
  goneBefore,
  nextPickForRoster,
  simulateRemainingDraft,
  survivorsAt,
} from "@/lib/on-the-clock/adp-sim";
import {
  detectRun,
  detectTierCliffs,
  turnAlert,
} from "@/lib/on-the-clock/draft-alerts";
import type { GoneBeforeEntry } from "@/lib/on-the-clock/draft-alerts";
import type { ResolveContext } from "@/lib/on-the-clock/trade-assets";
import {
  normalizeTradedPicks,
  resolveCurrentDraftPicks,
  resolveTradedFuturePicks,
} from "@/lib/on-the-clock/pick-ownership";
import { useStepScroll } from "@/lib/use-step-scroll";
import { DraftRoomRail, type DraftRailView } from "./draft-room-rail";
import {
  DEFAULT_ROOM_VIEW,
  ROOM_VIEWS,
  embeddedViewLabel,
  RESULTS_VIEW_LABEL,
  type ViewId,
} from "./room-views";
import {
  focusIsLost,
  resolveRoomEntry,
  resolveRoomExit,
  type RoomTarget,
  type Step,
} from "./room-entry";
import { BackToOverviewLink } from "./back-to-overview-link";
import { DraftViewSheet } from "./draft-view-sheet";
import { UsernameGate } from "./username-gate";
import { normalizeSleeperHandle } from "@/lib/sleeper-handle/validate";
import { LeaguePicker } from "./league-picker";
import { PoolNotice, markPoolNoticeSeen, poolNoticeSeen } from "./pool-notice";
import {
  ReportFormatDialog,
  type FormatReportContext,
} from "./report-format-dialog";
import {
  SIGNED_IN_AGAIN_MESSAGE,
  SIGNED_OUT_MESSAGE,
  SignedOutContext,
  SignedOutNotice,
  SignedOutTargetContext,
} from "./signed-out-notice";
import { StepRail } from "./step-rail";
import { CommandHeader } from "./command-header";
import {
  DecisionValuesNotice,
  decisionValuesSentence,
} from "@/components/decision-values-notice";
import { DecisionValuesAnnouncement } from "@/components/decision-values-announcement";
import { PlayerSpotlight, type SpotlightExtras } from "./player-spotlight";
import { SidebarSheet } from "./sidebar-sheet";
import { Panel } from "./panel";
import { DraftRoomStatus, BestRemainingByPosition } from "./dashboard-panels";
import { AvailableList } from "./available-list";
import { MyDraft } from "./my-draft";
import type { DraftPulseTeam } from "@/lib/on-the-clock/draft-pulse";
import { DraftAlertAnnouncer, DraftRadar } from "./draft-radar";
import { BuildModeSelector, BuildModeNotice } from "./build-mode-selector";
import { PassedOnPanel, RecapBox, RoomSummary, type PassedOnStatus } from "./draft-extras";
import {
  readBuildMode,
  writeBuildMode,
  readWatchlist,
  writeWatchlist,
} from "./draft-prefs";
import { LoadingCard, ErrorCard, EmptyCard } from "./states";

/**
 * Reserved-height, `aria-busy` fallback for a view panel while its chunk
 * streams in (PERF-T031).
 *
 * Deliberately NOT a live region (no `role="status"`, no `aria-live`). Five
 * of the nine dynamic panels below (RostersRankings, DraftPulseBoard,
 * TradeAnalyzer, RankingsAwards, DraftGrades) take an `enginesLoading` prop
 * and render their OWN `LoadingCard` (role="status") from ./states while the
 * much larger heavy-engines chunk is still loading, using the exact same
 * sentence this fallback would have used for the same panel. When this
 * fallback's own chunk resolves first, as it usually does, that swap used to
 * insert a second `role="status"` region announcing the identical words a
 * moment after the first one. Two identical announcements back to back is
 * worse than one, and worse than none.
 *
 * The region a reader's focus actually lands on when they switch views is the
 * stable wrapping `<div id="otc-view-...">` in the JSX below, not this
 * fallback, so a view switch is already announced by the thing that receives
 * focus. This box only reserves the layout's height so nothing jumps once the
 * real panel (which announces once, honestly, if it is still waiting on the
 * engines) mounts in its place.
 */
function PanelLoading({
  label,
  minHeight = 240,
}: {
  label: string;
  minHeight?: number;
}) {
  return (
    <div
      aria-busy="true"
      style={{ minHeight }}
      className="flex items-center gap-3 py-12 text-sm text-ink-muted"
    >
      <Loader2
        aria-hidden="true"
        className="h-5 w-5 animate-spin motion-reduce:animate-none text-accent"
      />
      <span>{label}</span>
    </div>
  );
}

// Dynamically imported: none of these nine render on the room's first paint.
// The default view is "pick", and a live draft in progress (the common case,
// this being the tool most likely opened at a draft party) never shows the
// completion screen either. PlayerSpotlight is deliberately NOT on this list:
// it IS the "pick" view's first-paint content, unlike what an earlier reading
// of the audit suggested. Splitting these out of on-the-clock-client.tsx's own
// chunk is one half of PERF-T031; the other half is the heavy-engines.ts
// dynamic import below, which most of these panels' data depends on.
const DraftBoard = dynamic(
  () => import("./draft-board").then((m) => m.DraftBoard),
  {
    loading: () => (
      <PanelLoading label="Loading the draft board..." minHeight={420} />
    ),
  },
);
const PickList = dynamic(
  () => import("./pick-list").then((m) => m.PickList),
  {
    loading: () => (
      <PanelLoading label="Loading the pick list..." minHeight={320} />
    ),
  },
);
const TradeAnalyzer = dynamic(
  () => import("./trade-analyzer").then((m) => m.TradeAnalyzer),
  {
    loading: () => (
      <PanelLoading label="Loading the trade builder..." minHeight={420} />
    ),
  },
);
const RostersRankings = dynamic(
  () => import("./rosters-rankings").then((m) => m.RostersRankings),
  {
    loading: () => (
      <PanelLoading label="Loading rosters and rankings..." minHeight={420} />
    ),
  },
);
const RankingsAwards = dynamic(
  () => import("./rankings-awards").then((m) => m.RankingsAwards),
  {
    loading: () => (
      <PanelLoading label="Loading draft awards..." minHeight={420} />
    ),
  },
);
const DraftPulseBoard = dynamic(
  () => import("./draft-pulse-board").then((m) => m.DraftPulseBoard),
  {
    loading: () => (
      <PanelLoading label="Loading Draft Pulse..." minHeight={420} />
    ),
  },
);
const DraftGrades = dynamic(
  () => import("./draft-grades").then((m) => m.DraftGrades),
  {
    loading: () => (
      <PanelLoading label="Loading draft grades..." minHeight={420} />
    ),
  },
);
const DraftComplete = dynamic(
  () => import("./draft-complete").then((m) => m.DraftComplete),
  {
    loading: () => (
      <PanelLoading label="Loading your draft recap..." minHeight={420} />
    ),
  },
);
const TradeHistory = dynamic(
  () => import("./trade-history").then((m) => m.TradeHistory),
  {
    loading: () => (
      <PanelLoading label="Loading trade history..." minHeight={320} />
    ),
  },
);

/**
 * A pulse payload with its per-player map filled back in.
 *
 * The wire type allows `players: null`, which means "you already have this
 * exact map". Every consumer in the room wants the map, so the fetch effect
 * restores it from the ref and nothing below has to know the difference.
 */
type ResolvedPulse = Omit<OtcPulsePayload, "players"> & {
  players: Record<string, PulsePlayerSummary>;
};

/**
 * The trade catalog, team rollups, awards, grades, pick surplus, trade
 * margins and recap-text functions, loaded as one group the first time a view
 * besides "pick" needs them (PERF-T031). `typeof import(...)` is a type-only
 * reference: it costs nothing at runtime, unlike a value import of the same
 * module would.
 */
type HeavyEngines = typeof import("@/lib/on-the-clock/heavy-engines");

/**
 * The cockpit shell that both pre-room steps render inside. Named so the step
 * change can land the reader on the step itself rather than on the hero above
 * it. Only one of the two is ever mounted, so the id stays unique.
 */
const STEP_PANEL_ID = "otc-step-panel";
/** The heading that names that panel, on the two steps that have one. */
const STEP_HEADING_ID = "otc-step-title";

/**
 * The draft room shell. The room opens at the top of the page, but focus has to
 * land on the room itself: the page top is the site header, and a screen reader
 * left there hears nothing about the draft that just opened.
 */
const ROOM_ID = "otc-draft-room";
type View = ViewId;
type DraftedMode = "board" | "list";
type LiveStatus = "off" | "connecting" | "live" | "unavailable";

/**
 * The eight views of the draft room, in rail order. They live in the site
 * navigation rail rather than in a strip across the room; see draft-room-rail.tsx
 * for why they switch in place instead of navigating.
 *
 * The hint is what the navigation drawer paints under each label and what every
 * rail row carries in its accessible name, so each one says what the view
 * answers rather than restating its title.
 */
const VIEW_DETAILS: Record<View, Pick<DraftRailView<View>, "hint" | "icon">> = {
  pick: { hint: "Your next pick, and why", icon: "target" },
  drafted: { hint: "Every pick so far", icon: "listChecks" },
  rosters: { hint: "What each team has taken", icon: "users" },
  pulse: { hint: "How each roster is shaping up", icon: "gauge" },
  history: { hint: "Picks and players that changed hands", icon: "history" },
  trade: { hint: "Price a deal before you offer it", icon: "swap" },
  rankings: { hint: "Standouts of the draft so far", icon: "trophy" },
  grades: { hint: "How every team drafted", icon: "graduationCap" },
};

/** Ids, labels and order come from room-views.ts, which a server page can read. */
const VIEWS: ReadonlyArray<DraftRailView<View>> = ROOM_VIEWS.map(
  ({ id, label }) => ({ id, label, ...VIEW_DETAILS[id] }),
);

/** The same views inside a league page, named as the page's nav names them. */
const EMBEDDED_VIEWS: ReadonlyArray<DraftRailView<View>> = VIEWS.map((v) => ({
  ...v,
  label: embeddedViewLabel(v.id),
}));

/** Label for one view, for the heading that names the region it renders into. */
const labelsOf = (views: ReadonlyArray<DraftRailView<View>>) =>
  Object.fromEntries(views.map((v) => [v.id, v.label])) as Record<View, string>;
const VIEW_LABELS = labelsOf(VIEWS);
const EMBEDDED_VIEW_LABELS = labelsOf(EMBEDDED_VIEWS);
/** The same, once the draft is over: the first view is the results. */
const EMBEDDED_RESULT_VIEWS: ReadonlyArray<DraftRailView<View>> = EMBEDDED_VIEWS.map((v) =>
  v.id === "pick" ? { ...v, label: RESULTS_VIEW_LABEL } : v,
);
const EMBEDDED_RESULT_LABELS = labelsOf(EMBEDDED_RESULT_VIEWS);

// Frozen empties, shared by reference. A fresh [] or new Map() every render is
// what defeats a child's useMemo, which is the whole point of the block below.
/**
 * The width at which the side rail gets its own column. Below it the rail's
 * panels move into the bottom sheet. Kept in one place so the media query and
 * the `xl:hidden` classes on the sheet can never drift apart.
 */
const RAIL_QUERY = "(min-width: 1280px)";

/** Whether the reader has asked for less motion, for the view-switch scroll. */
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

const NO_PLAYERS: RankedPlayer[] = [];
const NO_PICKS: ShapedPick[] = [];
const NO_CURRENT_PICKS: CurrentDraftPick[] = [];
const NO_SIMULATION: Map<number, SimulatedPick> = new Map();
const NO_GONE: GoneBeforeEntry[] = [];
const NO_ROLLUPS: TeamRollup[] = [];
const NO_AWARDS: Award[] = [];
const NO_GRADES: DraftGrade[] = [];
const NO_SURPLUS: PickSurplus[] = [];
const NO_PASSED_ON: PassedOn[] = [];
const NO_TRADE_GROUPS: TradeItemGroup[] = [];
const NO_PULSE_TEAMS: DraftPulseTeam[] = [];

/**
 * The views that read the league's trade feed. A refresh only refetches it while
 * one of them is open, because that feed is its own Sleeper fan-out (a walk of
 * the weekly transaction endpoints) rather than a field on the draft cache.
 */
const VIEWS_READING_TRADES: ReadonlySet<View> = new Set<View>([
  "history",
  "rankings",
  "grades",
]);

/**
 * The floor between two refetches of the trade feed.
 *
 * Deliberately longer than the automatic refresh interval. This feed is the most
 * expensive thing the room can ask for: the server walks Sleeper's transaction
 * endpoint week by week, up to twenty-six times, and there is no shared per-league
 * claim in front of it the way there is for the draft, so every viewer parked on
 * a trades view pays for their own walk. Trades during a draft are rare enough
 * that a couple of minutes costs nothing, and the tab carries its own Refresh
 * control for anyone who wants it sooner.
 */
const TRADE_HISTORY_MIN_REFRESH_MS = 2 * 60_000;

/**
 * How stale the FF Beacon board may get inside a room that stays open.
 *
 * A day, because that is how often the numbers on it actually change. Every table
 * behind this board is written by a nightly cron and by nothing else: rankings and
 * player_value_trends by recalculate-derived, player_value_history by the value
 * syncs, player_market_snapshots by sync-sleeper-market, draft_pick_values and
 * draft_value_targets by rebuild-draft-value. The whole chain lands between 3am
 * and 11am Eastern and then nothing moves until the next one. Refetching a board
 * of six hundred players through the afternoon could only ever return the bytes
 * already on screen.
 *
 * Note what this is NOT about. Who is still available updates on every single
 * refresh, because that is the board minus the picks in the draft cache, and the
 * picks are what a sync brings back. This constant governs the underlying values
 * and ADP alone.
 *
 * Worth keeping rather than deleting, because slow dynasty drafts on Sleeper run
 * for days on eight-hour pick clocks, and a room left open through one of those
 * would otherwise price every remaining pick off values from whenever it was
 * opened.
 */
const BOARD_MIN_REFRESH_MS = 24 * 60 * 60_000;
/** A board that failed to load is asked for again after this long. */
const BOARD_RETRY_MS = 90_000;

/** Focus a container by id. It may need a tabindex to take focus at all. */
function focusContainer(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
  el.focus({ preventScroll: true });
}

/** Coerce a Sleeper pick/roster position string to one of the six draft buckets. */
function coercePosition(pos: string | null): DraftPosition | null {
  const p = (pos ?? "").toUpperCase();
  if (p === "QB" || p === "RB" || p === "WR" || p === "TE" || p === "K")
    return p;
  if (p === "DEF" || p === "DST") return "DEF";
  if (p === "PK") return "K";
  return null;
}

export function OnTheClockClient({
  masthead,
  defaultSeason,
  handleGate,
  urlViewer,
  realtimeEnabled = true,
  autoRefreshEnabled = true,
  autoRefreshSeconds = 60,
  settings,
  reviewOffer = null,
  readerSourceName = null,
  decisionSourceName,
  rail = "own",
  controlledView,
  onSelectView,
  initialLeague,
  initialUserId = null,
  backHref,
  myTeamHref,
  openTarget = null,
}: {
  /**
   * Open straight into this league's draft: no connect step, no league list,
   * and no handle lookup. Read once, on mount, so a parent that can move to
   * another draft keys this component by draft id.
   */
  initialLeague?: LeagueCard;
  /** The reader's Sleeper user id, which the league lookup supplies otherwise. */
  initialUserId?: string | null;
  /**
   * Where the way out goes, as a link. Absent, it is the button that returns to
   * the league list, or nothing when `initialLeague` means there is no list.
   */
  backHref?: string;
  /** Where the screen after a finished draft sends the reader, in place of
   *  League Pulse. Set by a league page (CK-T308). */
  myTeamHref?: string;
  /**
   * The league and view the tool page's address names, for a reader coming back
   * from signing in. Opened once, when the saved-handle lookup finds the league.
   */
  openTarget?: RoomTarget | null;
  /**
   * "own" (the default) puts the room's views in the site rail. "none" leaves
   * the rail alone, for a page that already fills it with its own sections.
   */
  rail?: "own" | "none";
  /**
   * The view to show, when a parent owns it. Every control in the room that
   * changes the view then calls `onSelectView` and the room waits for the new
   * value, so pass the two together. Absent, the room keeps its own view.
   */
  controlledView?: ViewId;
  /** Called with the view the reader asked for. Keep its identity stable. */
  onSelectView?: (view: ViewId) => void;
  /** The registry display name of the decision source (FF Beacon). */
  decisionSourceName?: string;
  /**
   * The reader's chosen value source when it is not FF Beacon, so the command
   * bar can say the board does not use it. Null when there is nothing to say.
   */
  readerSourceName?: string | null;
  /**
   * The page hero, rendered on the server and handed in so this component can
   * decide when it belongs. Every step before a draft is open shows it; the
   * room does not, because a drafter reading the board under a clock does not
   * need marketing copy above it, and the room already names itself.
   *
   * Null renders nothing, for a page that has its own masthead.
   */
  masthead: ReactNode | null;
  defaultSeason: string;
  /**
   * Which of the four identity states this reader is in, resolved server-side.
   * The two saved ones skip step 1 entirely and load their leagues on arrival.
   */
  handleGate: HandleGateState;
  /** The URL-first viewer, for the two gate states that carry none. */
  urlViewer: SleeperViewer | null;
  realtimeEnabled?: boolean;
  /** Whether an open room refreshes itself without anyone pressing Sync. */
  autoRefreshEnabled?: boolean;
  /** The room's shared automatic refresh interval, in seconds. */
  autoRefreshSeconds?: number;
  /** Admin On The Clock settings (drives the Team Need engine). */
  settings: OnTheClockSettings;
  /** The Personal Team Review, for the screen after the draft; null when not for sale there. */
  reviewOffer?: PublicOffer | null;
}) {
  // ----- identity -----
  //
  // A reader with a saved handle has already answered step 1, so the page opens
  // on step 2 and fetches their leagues itself. `autoLookup` is the request that
  // fetch uses: the saved states send NO username (the route reads the session),
  // and a shareable `?username=` link sends the handle it names, because that is
  // the identity the reader followed the link to see.
  // `gateViewer` is null for a guest and for a signed-in reader with nothing
  // saved, so a shared `?username=` link would be inert for exactly the
  // readers most likely to be following one. `urlViewer` is the page's own
  // URL-first answer and covers those two states.
  const actingViewer = gateViewer(handleGate) ?? urlViewer;
  const savedIdentity =
    handleGate.kind === "member-saved" ||
    handleGate.kind === "member-overridden";
  // One league handed in by the page around this one, which then owns the h1.
  const embedded = initialLeague !== undefined;
  const entry = resolveRoomEntry({ hasInitialLeague: embedded, savedIdentity });
  const roomExit = resolveRoomExit({ hasInitialLeague: embedded, backHref });
  const autoLookup: LookupRequest | null = !entry.autoLookup
    ? null
    : handleGate.kind === "member-saved"
      ? { saved: true }
      : handleGate.kind === "member-overridden"
        ? { username: handleGate.viewer.username }
        : null;
  const actingUsername = actingViewer?.username ?? "";
  // A member with nothing saved who followed a `?username=` address, such as the
  // way back from signing in. There is no identity card, so it runs as if typed
  // into the form, which is where a failure is then said.
  const linkUsername =
    !embedded && handleGate.kind === "member-unsaved" && urlViewer?.source === "url"
      ? normalizeSleeperHandle(urlViewer.username)
      : null;

  // Step 1 is already answered for these readers, so the rail names the answer
  // instead of asking the question again.
  const stepOneRailLabels =
    savedIdentity && actingUsername
      ? {
          stepOneLabel: `Connected as @${actingUsername}`,
          stepOneHint: "Look up anyone here",
        }
      : {};

  // ----- flow -----
  const [step, setStep] = useState<Step>(entry.step);
  // Each step replaces the whole page, but the URL never changes, so nothing
  // moves the scroll position on its own. Picking a league from the bottom of
  // a long list used to open the draft room already scrolled halfway down it.
  //
  // Where a step lands depends on what the step is. The draft room is a new
  // place, so it opens at the top and is read downward. The two steps before
  // it are the wizard answering a question: someone who just typed a Sleeper
  // username wants their leagues, not the hero above the form they have
  // finished with, so those land on the step panel itself.
  useStepScroll(
    step,
    step === "room" ? { focusId: ROOM_ID } : { id: STEP_PANEL_ID },
  );

  // ----- discovery (leagues) -----
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [leagues, setLeagues] = useState<LeagueCard[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [myUserId, setMyUserId] = useState<string | null>(initialUserId);
  /** The handle the league list was looked up by name with, if it was. */
  const [namedUsername, setNamedUsername] = useState<string | null>(null);
  /**
   * What the last successful lookup was for.
   *
   * `username` is the reader's real Sleeper handle in EVERY state, including
   * the saved one where the query string deliberately carries no username: it
   * is filled from the resolved viewer rather than from the request. The format
   * report dialog names it, so an empty string there would file a report nobody
   * can trace back.
   *
   * `request` is what to send to repeat the lookup. Keeping it means Refresh
   * repeats a SAVED lookup as a saved lookup instead of putting the handle back
   * into a URL.
   */
  const lookupRef = useRef<{
    username: string;
    season: string;
    request: LookupRequest | null;
  }>({
    username: "",
    season: defaultSeason,
    request: null,
  });

  // The identity card's own state, which is only ever about the auto-run: what
  // it is doing, and what to say if it did not work.
  const [autoStatus, setAutoStatus] = useState<IdentityCardStatus>(
    autoLookup ? "loading" : "idle",
  );
  const [autoMessage, setAutoMessage] = useState<string | null>(
    autoLookup ? "Loading your leagues." : null,
  );
  // True while the card is reporting that Sleeper could not be reached. The
  // state prefills the form; the ref lets runLookup clear the card on a retry.
  const [autoUnreachable, setAutoUnreachable] = useState(false);
  const autoUnreachableRef = useRef(false);

  // ----- draft room -----
  const [league, setLeague] = useState<LeagueCard | null>(null);
  const [draftLoading, setDraftLoading] = useState(entry.draftLoading);
  const [draftError, setDraftError] = useState<string | null>(null);
  // Always null on the first render, whatever the entry. The room below reads
  // matchMedia, so it must never be in the server HTML (see railInSheet).
  const [cache, setCache] = useState<ShapedDraftCache | null>(null);

  // ----- heavy engines (trade catalog, rollups, awards, grades, surplus,
  // recap), lazily imported the first time a non-"pick" view or a completed
  // draft needs them. Null until loaded; every consumer below falls back to
  // its existing NO_* empty value while it is. (PERF-T031) -----
  const [heavyEngines, setHeavyEngines] = useState<HeavyEngines | null>(null);

  // ----- ranked board (FF Beacon, per league's auto-detected format) -----
  const [board, setBoard] = useState<BoardResult | null>(null);
  const [boardLoading, setBoardLoading] = useState(false);
  const [boardError, setBoardError] = useState<string | null>(null);

  // ----- completed-draft snapshot (results locked server-side; see
  // lib/on-the-clock/draft-snapshot.ts). Non-null = snapshot mode. -----
  const [snapshot, setSnapshot] = useState<DraftSnapshotPayload | null>(null);
  const [snapshotLoading, setSnapshotLoading] = useState(false);
  const [snapshotWarning, setSnapshotWarning] = useState<string | null>(null);

  // ----- one-time inferred player-pool notice -----
  const [poolNoticeOpen, setPoolNoticeOpen] = useState(false);

  // ----- "report incorrect format" dialog (opened from the pool notice) -----
  const [reportOpen, setReportOpen] = useState(false);

  // Staleness guard for async load continuations: selectLeague stamps the
  // active draft id, and every in-flight loadDraft / loadBoard / loadSnapshot
  // response is dropped unless it still matches. Without this, switching
  // leagues while a slow snapshot request is in flight could land league A's
  // frozen board and trades inside league B's room.
  const activeDraftIdRef = useRef<string | null>(null);

  // ----- trade history (lazy-loaded when the tab opens; cached per league) -----
  const [tradeHistory, setTradeHistory] = useState<HistoryTransaction[] | null>(
    null,
  );
  const [tradeHistoryTruncated, setTradeHistoryTruncated] = useState(false);
  const [tradeHistoryLoading, setTradeHistoryLoading] = useState(false);
  const [tradeHistoryError, setTradeHistoryError] = useState<string | null>(
    null,
  );
  // The league id whose trades are loaded (or claimed in-flight), so the tab does
  // not refetch on every render. Reset to null to force a reload.
  const historyLoadedFor = useRef<string | null>(null);
  // The draft whose locked snapshot is on screen: its frozen trades win over a
  // live answer that arrives afterwards.
  const snapshotDraftRef = useRef<string | null>(null);

  // ----- sync -----
  // The two countdowns are NOT state here. useDraftSync hands out the instants
  // they run to, and the panel that shows them does its own ticking, so a room
  // with a live board does not re-render once a second to move a number.
  const [syncMessage, setSyncMessage] = useState("Not synced yet");
  // The cache exactly as it stands on screen, mirrored into a ref, so the sync
  // runner can compare against it without being rebuilt every time a pick lands.
  // Realtime advances the same cache between syncs, so reading it from the last
  // response would be wrong.
  const cacheRef = useRef<ShapedDraftCache | null>(null);
  // The stamp of the newest sync this room has HEARD ABOUT, which is not the same
  // as the stamp on the cache it is rendering. When a refresh comes back byte for
  // byte identical the cache object is deliberately left alone (see runSync), so
  // the stamp has to live somewhere the render does not touch. It is what tells
  // the server it can skip resending a board we already have.
  const lastSyncedAtRef = useRef<string | null>(null);
  // When the board and the league's trade feed were last fetched, so a refresh
  // can leave alone what cannot have changed. Both reset with the league.
  const boardLoadedAt = useRef(0);
  const tradeHistoryLoadedAt = useRef(0);
  // The draft whose snapshot has already been requested, so the completion
  // handoff fires once rather than on every refresh after the draft ends.
  const snapshotRequestedFor = useRef<string | null>(null);

  useEffect(() => {
    cacheRef.current = cache;
  }, [cache]);

  // ----- signed out while the room is open -----
  //
  // Every request the room makes can be refused because the session ended. The
  // first refusal flips this and puts one sentence in the status line; the rest
  // write the same string, which changes nothing and so announces nothing. What
  // is on screen stays, and the first sync that works undoes it.
  const [signedOut, setSignedOut] = useState(false);
  const signedOutRef = useRef(false);
  // Bumped when the reader is back, so the requests that were refused run again.
  const [signedInAgain, setSignedInAgain] = useState(0);
  const noteSignedOut = useCallback(() => {
    signedOutRef.current = true;
    setSignedOut(true);
    setSyncMessage(SIGNED_OUT_MESSAGE);
  }, []);
  /** Returns whether the room had been signed out until now. */
  const noteSignedIn = useCallback((): boolean => {
    if (!signedOutRef.current) return false;
    signedOutRef.current = false;
    setSignedOut(false);
    pulseSignature.current = "";
    setSignedInAgain((n) => n + 1);
    return true;
  }, []);
  // Whether there is a board or a trade list on screen that a refusal must keep.
  const boardOnScreen = useRef(false);
  const tradesOnScreen = useRef(false);
  useEffect(() => {
    boardOnScreen.current = board !== null;
    tradesOnScreen.current = tradeHistory !== null;
  }, [board, tradeHistory]);

  // ----- realtime -----
  const [liveStatus, setLiveStatus] = useState<LiveStatus>(
    realtimeEnabled ? "connecting" : "off",
  );

  // ----- Draft Pulse + projections (lazy; never blocks the room) -----
  const [pulse, setPulse] = useState<ResolvedPulse | null>(null);
  const [pulseLoading, setPulseLoading] = useState(false);
  // The per-player projection map is ~43 KB and identical for a whole draft, so
  // it is held here and its fingerprint is sent on the next request. The server
  // then omits the map, and this ref supplies it. Cleared with the league.
  const boardEtagRef = useRef<string | null>(null);
  const playersRef = useRef<Record<string, PulsePlayerSummary>>({});
  // A signature of everything that would change the answer, so we refetch when a
  // pick lands or the board finishes loading, and NOT on every unrelated
  // re-render (realtime fires one per pick). Keying on the pick count alone was
  // wrong: the first fetch fires before the board arrives, with an empty
  // candidate list, and the pick count has not moved by the time it does, so the
  // marginal half would never load at all.
  const pulseSignature = useRef<string>("");

  // ----- build mode + watchlist (per draft, in localStorage) -----
  const [buildMode, setBuildMode] = useState<BuildMode>(
    settings.buildMode.defaultMode,
  );
  const [watchlist, setWatchlist] = useState<Set<string>>(new Set());
  const [rosterSort, setRosterSort] = useState<"value" | "pulse">("value");

  // ----- view -----
  // (the player pool is DERIVED, not state: see inferPlayerPool below)
  const [localView, setLocalView] = useState<View>(DEFAULT_ROOM_VIEW);
  const viewIsControlled = controlledView !== undefined;
  const view = controlledView ?? localView;
  const changeView = useCallback(
    (id: View) => {
      if (viewIsControlled) onSelectView?.(id);
      else setLocalView(id);
    },
    [viewIsControlled, onSelectView],
  );

  /**
   * Switch view from the navigation rail.
   *
   * The rail sits a long way from the room, so a press has to take the reader
   * with it. The view's region gets focus, which is what tells a screen reader
   * that something changed and gives it a labeled place to start reading, and
   * it is scrolled to the top of the room so a sighted drafter is not left
   * looking at the page header. The old strip needed neither: it sat directly
   * above the panel it switched, and the tab-to-panel relationship carried the
   * announcement.
   *
   * A controlled view can also change without a press in here: the page's own
   * nav, or browser Back. Then focus moves only if the change took it away (it
   * was in the view that just closed). Otherwise the reader stays where they
   * are and one polite line names the view. Never both for one change.
   *
   * The move runs in an effect keyed on the view rather than in a frame
   * scheduled beside `changeView`, so it cannot run against a DOM where the target
   * region is still `hidden`. A `hidden` element cannot take focus and cannot
   * be scrolled to, and both calls would fail silently.
   *
   * `preventScroll` on the focus call, then an explicit scroll, so the region's
   * scroll-margin is honored and the site header does not cover what we just
   * moved to.
   */
  const pendingViewFocus = useRef<View | null>(null);

  const selectView = useCallback(
    (id: View) => {
      pendingViewFocus.current = id;
      changeView(id);
    },
    [changeView],
  );

  const [viewAnnouncement, setViewAnnouncement] = useState("");
  const shownView = useRef(view);

  useEffect(() => {
    const previous = shownView.current;
    shownView.current = view;
    const region = document.getElementById(`otc-view-${view}`);
    if (pendingViewFocus.current !== view) {
      if (!viewIsControlled) return;
      // A press the parent never answered must not take focus on some later
      // change.
      pendingViewFocus.current = null;
      if (previous === view || !region) return;
      const focused = document.activeElement;
      const closed = document.getElementById(`otc-view-${previous}`);
      if (!focusIsLost(focused) && !closed?.contains(focused)) {
        const views = !embedded
          ? VIEWS
          : cacheRef.current?.draft.draftStatus === "complete"
            ? EMBEDDED_RESULT_VIEWS
            : EMBEDDED_VIEWS;
        const label = views.find((v) => v.id === view)?.label;
        setViewAnnouncement(`Showing ${label}`);
        return;
      }
    }
    pendingViewFocus.current = null;
    // Emptied, so the same view named again later is a change and is spoken.
    setViewAnnouncement("");
    if (!region) return;
    region.focus({ preventScroll: true });
    region.scrollIntoView({
      block: "start",
      behavior: window.matchMedia(REDUCED_MOTION_QUERY).matches
        ? "auto"
        : "smooth",
    });
  }, [view, viewIsControlled, embedded]);

  // ----- focus across the swap from the loading or error card to the room -----
  //
  // The room is a different element from the card it replaces, so focus inside
  // the card is dropped. React calls this ref with null while the card is still
  // in the document, which is the last moment that can be seen.
  const waitingCard = useRef<HTMLDivElement | null>(null);
  const focusWasInCard = useRef(false);
  const setWaitingCard = useCallback((node: HTMLDivElement | null) => {
    focusWasInCard.current =
      node === null &&
      (waitingCard.current?.contains(document.activeElement) ?? false);
    waitingCard.current = node;
  }, []);
  // The tool page carries focus over after a league is opened or Try again is
  // pressed. An embedded room always does. Either way only focus that is still
  // inside the card moves.
  const carryFocus = useRef(false);
  const roomOpen = step === "room" && cache !== null;
  // A layout effect, so it runs before the player pool dialog's own effect: the
  // dialog then takes focus from the room and gives it back to the room.
  useLayoutEffect(() => {
    if (!roomOpen) return;
    if (focusWasInCard.current && (embedded || carryFocus.current)) {
      focusContainer(ROOM_ID);
    }
    focusWasInCard.current = false;
    carryFocus.current = false;
  }, [roomOpen, embedded]);

  const [draftedMode, setDraftedMode] = useState<DraftedMode>("board");

  // ---------------------------------------------------------------------------
  // Derived room state.
  //
  // All of this used to run in the render body, so a single realtime pick rebuilt
  // a 600-element board, re-sorted it, re-ran the recommendation engine and the
  // ADP simulation, whatever tab the user was actually looking at. The fresh
  // arrays also meant the useMemo inside available-list.tsx never hit, so the
  // list re-sorted on every pick as well.
  //
  // It lives up here because hooks cannot be declared below the step-based early
  // returns, and because the Draft Pulse effect fires from the same values.
  // ---------------------------------------------------------------------------

  // Completed draft with a finalized snapshot: everything renders from the frozen
  // payload (board, cache, trades, awards); nothing recalculates from current
  // values. Active drafts stay fully live.
  const snapshotMode = snapshot !== null;

  // The draft has ended. Nothing on Sleeper can change from here, so the room
  // stops refreshing itself the moment it sees this, without waiting for the
  // snapshot to finish locking.
  const draftComplete = cache?.draft.draftStatus === "complete";
  const viewLabels = !embedded
    ? VIEW_LABELS
    : draftComplete
      ? EMBEDDED_RESULT_LABELS
      : EMBEDDED_VIEW_LABELS;

  // ----- the room's sync clock -----
  //
  // Declared up here because selectLeague and loadDraft both drive it, and hooks
  // cannot be declared below them. The runner it calls needs the loaders, which
  // are three hundred lines further down, so it reaches them through this ref
  // rather than by reordering the file around one callback.
  const runSyncRef = useRef<SyncRunner>(async () => null);
  const runSyncStable = useCallback<SyncRunner>(
    (trigger) => runSyncRef.current(trigger),
    [],
  );

  // Seeded from the server render and then kept current by every response, so a
  // room that has been open since before the owner changed the interval follows
  // the new one instead of describing the old.
  const [autoSeconds, setAutoSeconds] = useState(autoRefreshSeconds);

  // A press that could not run says why. It is the one moment the exact wait is
  // worth speaking, which is why the button carries no state that announces
  // itself as the shared window opens and closes on its own.
  const onSyncBlocked = useCallback((reason: SyncBlockedReason) => {
    // Neither sentence is true of a room that has stopped updating.
    if (signedOutRef.current) return;
    setSyncMessage(
      reason.kind === "syncing"
        ? "Already syncing. The room will update in a moment."
        : `Just refreshed. Sync is available again in ${reason.seconds} ${
            reason.seconds === 1 ? "second" : "seconds"
          }.`,
    );
  }, []);

  const syncClock = useDraftSync({
    active:
      step === "room" && league !== null && !snapshotMode && !draftComplete,
    autoEnabled: autoRefreshEnabled,
    autoRefreshSeconds: autoSeconds,
    runSync: runSyncStable,
    onBlocked: onSyncBlocked,
  });
  // Both are stable for the life of the room; pulled out so the callbacks that
  // depend on them are not rebuilt on every render of a live board.
  const {
    noteAttempt: noteSyncAttempt,
    reset: resetSyncClock,
    retryNow: retrySync,
  } = syncClock;

  /**
   * Below xl the layout has no second column, so the side rail moves into a
   * bottom sheet behind a bar at the top of the content column.
   *
   * This is a real media query rather than a `hidden xl:block` class because
   * the panels have to be rendered in exactly ONE place: several of them carry
   * fixed DOM ids, and `display:none` leaves the duplicates in the document
   * where they break every aria-labelledby that points at them.
   *
   * Reading matchMedia in the initializer is safe here even though this is a
   * client component Next also renders on the server. The room never reaches
   * the server HTML: `cache` always starts null and the rail lives behind two
   * early returns, so the server and the first client render agree on the
   * markup whatever this value is.
   */
  const [railInSheet, setRailInSheet] = useState(
    () =>
      typeof window !== "undefined" && !window.matchMedia(RAIL_QUERY).matches,
  );
  useEffect(() => {
    const mq = window.matchMedia(RAIL_QUERY);
    const apply = () => setRailInSheet(!mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  // ADP neutral band, in picks. Declared up here rather than beside the render
  // because the spotlight rationale (a hook, below) needs it too, and hooks
  // cannot read a value declared under the step-based early returns.
  //
  // Snapshot mode uses the threshold the draft was GRADED with (frozen at
  // finalize), so a later admin tuning can never change a finalized draft's
  // icons or verdicts; live mode uses the current setting.
  const adpThreshold =
    snapshot !== null
      ? snapshot.thresholdPicks
      : settings.valueIndicators.thresholdPicks;

  const activeBoard: BoardResult | null = useMemo(() => {
    if (!snapshot) return board;
    return {
      status: "ok",
      players: snapshot.board.players,
      formatSlug: snapshot.board.formatSlug,
      formatLabel: snapshot.board.formatLabel,
      sourceSlug: "ffbeacon",
      sourceLabel: "FF Beacon",
      valueSourceSlug: "ffbeacon",
      sourceActive: true,
      season: snapshot.board.season,
      pickValues: snapshot.board.pickValues,
      adpFormatKey: snapshot.board.adpFormatKey,
      adpSnapshotDate: snapshot.board.adpSnapshotDate,
    };
  }, [snapshot, board]);

  const derivedState = useMemo(
    () => (cache ? deriveDraftState(cache, myUserId) : null),
    [cache, myUserId],
  );

  // The player pool is inferred, never toggled: the snapshot's recorded pool in
  // snapshot mode, else league type + round count (see inferPlayerPool).
  const draftRounds = Number(cache?.draft.settings.rounds ?? 0);
  const pool: PlayerPool = snapshot
    ? snapshot.playerPool
    : inferPlayerPool({ formatSlug: league?.formatSlug, rounds: draftRounds });

  const rawBoardPlayers =
    activeBoard?.status === "ok" ? activeBoard.players : NO_PLAYERS;
  const picks = cache?.picks ?? NO_PICKS;

  // Attach the projection summary to every board player that has one. A player
  // without one keeps undefined rather than zero, so every consumer can tell
  // "no opinion" from "projected to score nothing".
  const boardPlayers = useMemo(() => {
    if (!pulse) return rawBoardPlayers;
    return rawBoardPlayers.map((p) => {
      const proj = pulse.players[p.playerId];
      if (!proj) return p;
      return {
        ...p,
        projPointsPerWeek: proj.ppw,
        projSeasonPoints: proj.sp,
        beatRate: proj.br,
        availability: proj.av,
        accuracyWeeks: proj.wp,
      };
    });
  }, [rawBoardPlayers, pulse]);

  // Real available board (FF Beacon): ranked players minus drafted, filtered to
  // the pool. Empty until the per-league board (or snapshot) finishes loading.
  const available = useMemo(
    () => filterPool(excludeDrafted(boardPlayers, picks), pool),
    [boardPlayers, picks, pool],
  );

  // Sleeper player id -> ADP, from the board rows (live: latest snapshot; frozen:
  // the snapshot resolved for the draft's completion time).
  //
  // Keyed on the RAW board, not the projection-merged one. ADP cannot change
  // during a draft, but boardPlayers gets a new identity every time a pulse
  // response lands, and this map is a prop to both DraftBoard and PickList, so
  // keying it on boardPlayers handed those two a new object several times a pick
  // and defeated the memo on the board for a value that never moved.
  const adpBySleeperId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const pl of rawBoardPlayers) {
      if (pl.sleeperId && typeof pl.adp === "number")
        map[pl.sleeperId] = pl.adp;
    }
    return map;
  }, [rawBoardPlayers]);

  // Projection summaries keyed for the recommendation's reason copy and its
  // compete tilt. Hoisted out of the rec memo, which rebuilt 600 small objects
  // every time it ran.
  const projectionsForRec = useMemo(
    () =>
      pulse
        ? Object.fromEntries(
            Object.entries(pulse.players).map(([id, p]) => [
              id,
              { ppw: p.ppw, br: p.br },
            ]),
          )
        : null,
    [pulse],
  );

  const detectedFormatSlug =
    activeBoard?.formatSlug ?? league?.formatSlug ?? "";
  const isDynasty = /dynasty/i.test(detectedFormatSlug);
  // Sleeper's settings.playoff_teams for the drafting league, straight off the
  // cached draft meta. It draws the Contender and Bubble cut lines on the
  // archetype chips, so a roster reads the same in this room as it does inside
  // League Pulse. Null when the cache never carried it, which the classifier
  // handles with its own documented fallback.
  const leaguePlayoffTeams = cache?.draft.playoffTeams ?? null;
  const tradeReady = activeBoard?.status === "ok";

  // The build-mode question is only real in a DYNASTY STARTUP. A redraft team is
  // competing by definition, and a rookie draft sits on top of a team whose
  // direction was set long before this room opened, so both are forced rather
  // than asked. See the plan's answer to question 4.
  const isStartup = pool === "everyone";
  const modeSelectable = settings.buildMode.enabled && isDynasty && isStartup;
  const effectiveMode: BuildMode = modeSelectable
    ? buildMode
    : isDynasty
      ? "balanced"
      : "compete";

  // Transaction-aware pick ownership: every current-draft pick (any owner) plus
  // concrete traded future picks, resolved from the cached Sleeper traded_picks.
  const tradeSeason = Number(league?.season ?? cache?.draft.season ?? 0) || 0;
  const tradedPicks = useMemo(
    () => normalizeTradedPicks(cache?.tradedPicks ?? null),
    [cache?.tradedPicks],
  );
  const currentPicks = useMemo(() => {
    if (!cache) return NO_CURRENT_PICKS;
    return resolveCurrentDraftPicks({
      teams: Number(cache.draft.settings.teams ?? 0),
      rounds: Number(cache.draft.settings.rounds ?? 0),
      shape: draftShapeFromMeta(cache.draft),
      slotToRosterId: cache.draft.slotToRosterId,
      madePicks: cache.picks,
      tradedPicks,
      currentSeason: tradeSeason,
    });
  }, [cache, tradedPicks, tradeSeason]);
  const tradedFuturePicks = useMemo(
    () => resolveTradedFuturePicks(tradedPicks, tradeSeason),
    [tradedPicks, tradeSeason],
  );

  // roster_id -> the several names the room needs. Built once and passed down by
  // reference, so a child that memoizes on them actually gets a hit.
  const rosterNames = useMemo(() => {
    // Board and trade labels use the owner's Sleeper display name.
    const teamNameByRosterId: Record<number, string> = {};
    // Rosters & Rankings leads with the username and puts the custom team name
    // after it, so those get their own maps rather than changing the labels above.
    const rollupOwnerNameByRosterId: Record<number, string> = {};
    const rollupTeamNameByRosterId: Record<number, string | null> = {};
    // Owner Sleeper avatar id, used by the award cards. Null when unset.
    const avatarByRosterId: Record<number, string | null> = {};
    for (const r of cache?.rosters ?? []) {
      const user = r.ownerId
        ? cache?.users.find((u) => u.userId === r.ownerId)
        : undefined;
      teamNameByRosterId[r.rosterId] =
        user?.displayName ?? `Team ${r.rosterId}`;
      rollupOwnerNameByRosterId[r.rosterId] =
        user?.displayName || user?.username || `Team ${r.rosterId}`;
      rollupTeamNameByRosterId[r.rosterId] = user?.teamName ?? null;
      avatarByRosterId[r.rosterId] = user?.avatar ?? null;
    }
    return {
      teamNameByRosterId,
      rollupOwnerNameByRosterId,
      rollupTeamNameByRosterId,
      avatarByRosterId,
    };
  }, [cache?.rosters, cache?.users]);

  // The ADP simulation, run ONCE. It answers three questions at the same time:
  // which players the market takes before the user is back on the clock (the
  // radar), which will still be there (the dropoff term in Team Need), and who
  // would be taken at an unmade pick (the trade builder). One simulation, three
  // consumers, no chance of them disagreeing.
  const onTheClockPickNo = derivedState?.onTheClockPickNo ?? 0;
  const simulatedRemaining = useMemo(
    () =>
      tradeReady
        ? simulateRemainingDraft({ available, currentPicks, onTheClockPickNo })
        : NO_SIMULATION,
    [tradeReady, available, currentPicks, onTheClockPickNo],
  );

  const myNextPick = useMemo(
    () =>
      nextPickForRoster(
        currentPicks,
        derivedState?.myRosterId ?? null,
        onTheClockPickNo || 1,
      ),
    [currentPicks, derivedState?.myRosterId, onTheClockPickNo],
  );

  // Everything the Draft Pulse call and the draft radar need, derived once.
  const pulseInputs = useMemo(
    () =>
      derivePulseInputs({
        cache,
        derivedState,
        available,
        simulated: simulatedRemaining,
        myNextPick,
        pool,
        // The room's own isDynasty, not a second derivation. This used to test
        // the league card's slug while everything else tested the BOARD's, so a
        // closest-match format that crossed the redraft/dynasty line told the
        // server to score a team without its existing roster while Team Need
        // counted it.
        isDynastyFormat: isDynasty,
        settings,
      }),
    [
      cache,
      derivedState,
      available,
      simulatedRemaining,
      myNextPick,
      pool,
      isDynasty,
      settings,
    ],
  );

  const picksUntilNext = pulseInputs?.picksUntilNext ?? null;

  // Names for the roster the recommendation is FOR, so the copy can say who a
  // pick would displace. The available board cannot supply them: a displaced
  // starter is already drafted and therefore off it.
  //
  // Hoisted out of the recommendation memo because the spotlight rationale needs
  // the same map to name a displaced starter, and building it twice would let
  // the two disagree.
  const myRosterNames = useMemo(() => {
    const names: Record<string, string> = {};
    if (!cache || derivedState?.myRosterId === null || derivedState === null)
      return names;
    for (const pk of cache.picks) {
      if (
        pk.rosterId !== null &&
        pk.rosterId === derivedState.myRosterId &&
        pk.playerId
      ) {
        names[pk.playerId] =
          `${pk.firstName ?? ""} ${pk.lastName ?? ""}`.trim() || "a starter";
      }
    }
    return names;
  }, [cache, derivedState]);

  // The recommendation engine (Best Available = pure value, Team Need =
  // value-aware roster need). Null only while the room has no cache, which is
  // the state the early return below already handles.
  const rec = useMemo(() => {
    if (!cache || !derivedState) return null;

    // My in-draft picks -> positions.
    const myDraftedPositions = cache.picks
      .filter((p) =>
        countsTowardMyNeeds(p, derivedState.myRosterId, myUserId, derivedState.mySlot),
      )
      .map((p) => coercePosition(p.position))
      .filter((p): p is DraftPosition => p !== null);

    // Pre-draft roster (dynasty only) -> positions, mapped from the board by
    // Sleeper id.
    let seededPositions: DraftPosition[] = [];
    if (isDynasty && derivedState.myRosterId !== null) {
      const myRoster = cache.rosters.find(
        (r) => r.rosterId === derivedState.myRosterId,
      );
      if (myRoster) {
        const posBySleeperId = new Map<string, DraftPosition>();
        for (const pl of boardPlayers)
          if (pl.sleeperId) posBySleeperId.set(pl.sleeperId, pl.position);
        seededPositions = myRoster.players
          .map((id) => posBySleeperId.get(id) ?? null)
          .filter((p): p is DraftPosition => p !== null);
      }
    }

    return recommend({
      available,
      pool,
      formatSlug: detectedFormatSlug,
      formatLabel: activeBoard?.formatLabel ?? league?.formatLabel ?? "",
      draftSettings: cache.draft.settings,
      rosterPositions: cache.draft.rosterPositions,
      myDraftedPositions,
      seededPositions,
      rosterKnown:
        derivedState.mySlot > 0 ||
        myDraftedPositions.length > 0 ||
        seededPositions.length > 0,
      currentRound: derivedState.onTheClockRound,
      settings,
      mode: effectiveMode,
      marginal: pulse?.marginal ?? null,
      projections: projectionsForRec,
      picksUntilNext,
      myRosterNames,
    });
  }, [
    cache,
    derivedState,
    myUserId,
    isDynasty,
    boardPlayers,
    available,
    pool,
    detectedFormatSlug,
    activeBoard?.formatLabel,
    league?.formatLabel,
    settings,
    effectiveMode,
    pulse,
    projectionsForRec,
    picksUntilNext,
    myRosterNames,
  ]);

  // -------------------------------------------------------------------------
  // Spotlight enrichment: season history for the two recommended players, and
  // the plain-English argument built on top of it.
  // -------------------------------------------------------------------------

  // Season finishes, keyed by "<format>|<playerId>" so switching leagues cannot
  // serve one format's scoring under another's label.
  const [finishCache, setFinishCache] = useState<
    Record<string, SeasonFinish[]>
  >({});
  const [finishScoringLabel, setFinishScoringLabel] = useState<
    string | undefined
  >(undefined);
  const [finishesLoading, setFinishesLoading] = useState(false);
  // Ids already asked about. A player with no finish rows is a real answer, so
  // this must not retry him on every re-render.
  const requestedFinishes = useRef<Set<string>>(new Set());
  // Requests still in the air. A count, not a boolean, so a fast response
  // cannot clear the flag while a slower sibling is still running.
  const finishesInFlight = useRef(0);
  // Set on the way IN as well as cleared on the way out. React Strict Mode
  // mounts, unmounts and remounts the same instance in development, so a
  // cleanup-only version left this false for the rest of the session and every
  // history response was dropped before it reached the cache.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // The joined id list, so the effect below depends on the CONTENTS rather than
  // on a fresh array identity, which changes on every pick.
  const bestPlayerId = rec?.best.player?.playerId;
  const needPlayerId = rec?.need.player?.playerId;
  const spotlightIdKey = [
    bestPlayerId,
    needPlayerId === bestPlayerId ? undefined : needPlayerId,
  ]
    .filter(Boolean)
    .join(",");

  // NO per-run cancellation here, deliberately. The effect's cleanup fires when
  // the recommended players change, which happens constantly in a live draft,
  // and a run canceled that way had already marked its ids as requested. That
  // stranded those players with no history for the rest of the session and left
  // the loading flag stuck on. A late response is harmless instead: the cache
  // is a keyed merge, so it can only ever add the right rows under the right
  // keys. The only thing worth skipping is a response that lands after unmount.
  useEffect(() => {
    if (!detectedFormatSlug) return;
    const ids = spotlightIdKey ? spotlightIdKey.split(",") : [];
    const missing = ids.filter(
      (id) => !requestedFinishes.current.has(`${detectedFormatSlug}|${id}`),
    );
    if (missing.length === 0) return;
    for (const id of missing)
      requestedFinishes.current.add(`${detectedFormatSlug}|${id}`);

    finishesInFlight.current += 1;
    setFinishesLoading(true);
    void fetchPlayerBrief(detectedFormatSlug, missing).then((res) => {
      finishesInFlight.current -= 1;
      if (!mounted.current) return;
      if (finishesInFlight.current === 0) setFinishesLoading(false);
      // History is enrichment: a failure leaves the spotlight exactly as it was
      // before this existed. Releasing the ids lets a LATER recommendation
      // change try again, and cannot loop, because this effect only re-runs when
      // the id list itself changes.
      if (!res.ok) {
        for (const id of missing)
          requestedFinishes.current.delete(`${detectedFormatSlug}|${id}`);
        if (res.code === "signed-out") noteSignedOut();
        return;
      }
      setFinishScoringLabel(res.data.scoringLabel);
      setFinishCache((prev) => {
        const next = { ...prev };
        for (const b of res.data.briefs)
          next[`${detectedFormatSlug}|${b.playerId}`] = b.finishes;
        return next;
      });
    });
  }, [spotlightIdKey, detectedFormatSlug, noteSignedOut, signedInAgain]);

  // The argument for each card. Pure, and rebuilt only when something it reads
  // actually changed, because it runs on every realtime pick otherwise.
  const spotlightExtras = useMemo((): {
    best: SpotlightExtras;
    need: SpotlightExtras;
  } => {
    const blank: SpotlightExtras = {
      rationale: [],
      caveat: null,
      finishes: [],
    };
    if (!rec) return { best: blank, need: blank };

    const openSlots = rec.positionNeeds.map((n) => n.label);
    const marginalByPlayer = pulse?.marginal?.byPlayer ?? {};

    const buildFor = (kind: "best" | "need"): SpotlightExtras => {
      const card = kind === "best" ? rec.best : rec.need;
      const player = card.player;
      if (!player) return blank;
      const marginal = marginalByPlayer[player.playerId] ?? null;
      const displacedId = marginal?.displaces?.playerId ?? null;
      const input: RationaleInput = {
        kind,
        player,
        marginal,
        mode: rec.mode,
        engine: rec.engine,
        // Whether the projection service answered AT ALL, which is a fact about
        // us. A player with no projection row inside a working service is a
        // fact about him, and the two must not share a sentence.
        projectionsAvailable: pulse !== null,
        filledSlot: card.filledSlot,
        openSlots,
        picksUntilNext,
        displacedName: displacedId
          ? (myRosterNames[displacedId] ?? null)
          : null,
        adpThreshold,
        adpKey: activeBoard?.adpFormatKey ?? null,
        finishes: finishCache[`${detectedFormatSlug}|${player.playerId}`] ?? [],
        // The league's real shape, not a boolean.
        //
        // `type` comes from Sleeper's own league type, NOT from the format slug.
        // The slug prices a keeper league off the redraft board, so testing it
        // would tell a keeper drafter he is in a one-year league. Falling back
        // to the slug only when no league card is in hand keeps a snapshot
        // opened without one from claiming anything it cannot know.
        //
        // superflex/tep come from the engine, which reads the league's own slot
        // model, so a SUPER_FLEX league still counts as superflex when its
        // closest FF Beacon format is a one-quarterback one.
        league: {
          type: league?.keeperStyle ?? (isDynasty ? "dynasty" : "redraft"),
          superflex: rec.superflex,
          tep: rec.tep,
        },
        rosterKnown: rec.rosterKnown,
      };
      const rationale: RationalePoint[] = buildRationale(input);
      return {
        rationale,
        caveat: buildCaveat(input),
        finishes: input.finishes,
        finishScoringLabel,
        finishesLoading:
          finishesLoading &&
          !(`${detectedFormatSlug}|${player.playerId}` in finishCache),
      };
    };

    return { best: buildFor("best"), need: buildFor("need") };
  }, [
    rec,
    pulse,
    picksUntilNext,
    myRosterNames,
    adpThreshold,
    activeBoard?.adpFormatKey,
    finishCache,
    finishScoringLabel,
    finishesLoading,
    detectedFormatSlug,
    isDynasty,
    league?.keeperStyle,
  ]);

  // Runs, tier cliffs, and the turn warning. Memoized because detectTierCliffs
  // walks the whole board and the radar is mounted on every view.
  const alertPhase = cache ? turnPhase(cache.draft) : "live";
  const alerts = useMemo(
    () =>
      [
        // No "you are on the clock" before the start, in a pause or in an auction.
        alertPhase === "auction" || (alertPhase !== "live" && picksUntilNext === 0)
          ? null
          : turnAlert(picksUntilNext, myNextPick?.overall ?? null),
        detectRun(picks, {
          window: settings.alerts.runWindow,
          threshold: settings.alerts.runThreshold,
        }),
        ...(tradeReady
          ? detectTierCliffs(available, {
              remaining: settings.alerts.tierCliffRemaining,
              onTheClockPickNo,
            })
          : []),
      ]
        .filter((a): a is NonNullable<typeof a> => a !== null)
        .sort((a, b) => b.severity - a.severity)
        .slice(0, 5),
    [
      alertPhase,
      picksUntilNext,
      myNextPick,
      picks,
      settings.alerts,
      tradeReady,
      available,
      onTheClockPickNo,
    ],
  );

  const goneList = useMemo(() => {
    if (!myNextPick) return NO_GONE;
    // Indexed once. This used to spread the whole simulation into an array and
    // scan it per listed player, which is the same 400-entry walk a dozen times.
    const byPlayerId = new Map<string, SimulatedPick>();
    for (const sp of simulatedRemaining.values())
      byPlayerId.set(sp.player.playerId, sp);
    return goneBefore(simulatedRemaining, myNextPick.overall)
      .slice(0, settings.alerts.maxGoneBefore)
      .map((player) => {
        const found = byPlayerId.get(player.playerId);
        return {
          player,
          atPick: found?.overall ?? 0,
          adpKnown: found?.adpKnown ?? false,
        };
      });
  }, [myNextPick, simulatedRemaining, settings.alerts.maxGoneBefore]);

  // ----- discovery handlers -----
  //
  // Three modes, and "auto" is the one that differs. A lookup a reader STARTED
  // reports its failure in the form they are looking at. A lookup the page ran
  // FOR them has no form on screen, so the identity card says what happened,
  // and a 429 from the route's ten-second cooldown keeps them where they are
  // with a Retry rather than sending them back to type a username they did not
  // type in the first place. See lib/on-the-clock/lookup-failure.ts.
  const runLookup = useCallback(
    async (
      lookup: LookupRequest,
      username: string,
      season: string,
      mode: "connect" | "refresh" | "auto",
    ): Promise<LeagueCard[] | null> => {
      if (mode === "refresh") {
        setRefreshing(true);
        setRefreshError(null);
      } else {
        setConnecting(true);
        setConnectError(null);
      }
      // A retry from the form answers for itself, so the old outage notice
      // goes: left up it would sit beside the new result, or be read again.
      if (mode === "connect" && autoUnreachableRef.current) {
        autoUnreachableRef.current = false;
        setAutoStatus("idle");
        setAutoMessage(null);
      }
      if (mode === "auto") {
        setAutoStatus("loading");
        setAutoMessage("Loading your leagues.");
      }

      const result = await fetchLeagues(lookup, season);
      if (result.ok) {
        setLeagues(result.data.leagues);
        setTruncated(result.data.truncated);
        setMyUserId(result.data.userId);
        lookupRef.current = { username, season, request: lookup };
        setNamedUsername("username" in lookup ? username : null);
        if (mode !== "refresh") setStep("pick-league");
        if (mode === "auto") {
          setAutoStatus("idle");
          setAutoMessage(
            result.data.leagues.length === 1
              ? "Loaded 1 league."
              : `Loaded ${result.data.leagues.length} leagues.`,
          );
        } else if (mode === "connect") {
          // Said on the card, whose last message was about the list this one
          // replaced. A new list of the same length is otherwise silent.
          autoUnreachableRef.current = false;
          setAutoStatus("idle");
          const count = result.data.leagues.length;
          setAutoMessage(
            `Loaded ${count} ${count === 1 ? "league" : "leagues"} for @${username}.`,
          );
        }
      } else if (mode === "auto") {
        const failure = classifyLookupFailure(result.status);
        setAutoStatus(failure);
        // Sleeper out of reach, or our own read failing: neither is the
        // username's fault, so the message stands alone.
        const unreachable = isNotTheUsername(result.status);
        autoUnreachableRef.current = unreachable;
        setAutoUnreachable(unreachable);
        // ONE message, on the card. The route's own sentence names the handle
        // Sleeper could not find, so it leads; the shared instruction follows
        // it. Putting the diagnosis in the form instead meant two assertive
        // regions mounting in consecutive commits for a single event, and an
        // assertive region interrupts, so the half that says what to do was
        // the half most likely to be cut off.
        setAutoMessage(
          failure === "throttled"
            ? LOOKUP_THROTTLED_MESSAGE
            : unreachable
              ? result.message
              : `${result.message} ${LOOKUP_FAILED_MESSAGE}`,
        );
        // A throttled reader STAYS ON STEP 2 with the card and its Retry.
        // Sending them back to step 1 is what the 10-second per-(ip, username)
        // cooldown makes happen on a double reload, and it would ask someone
        // whose handle is fine to type it again. It would also move focus, via
        // the step-keyed useStepScroll, about a second after they arrived.
        //
        // The card carries the instruction. The route's own sentence (which
        // names the handle Sleeper could not find) goes in the form the card
        // opens, where the reader is about to correct it, and only for a real
        // failure. Two assertive alerts for one event means the first one, the
        // one that says what to do, is the one that gets cut off.
        if (failure === "failed") setStep("connect");
      } else if (mode === "connect") {
        setConnectError(result.message);
      } else {
        setRefreshError(result.message);
      }

      if (mode === "refresh") setRefreshing(false);
      else setConnecting(false);
      return result.ok ? result.data.leagues : null;
    },
    [],
  );

  const connect = (username: string, season: string) => {
    void runLookup({ username }, username, season, "connect");
  };
  const refreshLeagues = () => {
    const { username, season, request } = lookupRef.current;
    if (!request) return;
    void runLookup(request, username, season, "refresh");
  };

  /**
   * The auto-run, once per mount.
   *
   * The ref, not the effect's deps, is what makes it once: StrictMode mounts a
   * component twice in development, and a second lookup would be refused by the
   * route's own ten-second cooldown and shown to the reader as a failure of the
   * first.
   */
  const autoRanRef = useRef(false);
  // Null once used, or once the reader has opened a league themselves.
  const openTargetRef = useRef(openTarget);
  const runAutoLookup = async () => {
    const request = autoLookup ?? (linkUsername ? { username: linkUsername } : null);
    if (!request) return;
    const found = await runLookup(
      request,
      linkUsername ?? actingUsername,
      defaultSeason,
      autoLookup ? "auto" : "connect",
    );
    const target = openTargetRef.current;
    if (!found || !target) return;
    openTargetRef.current = null;
    const card = found.find((l) => l.leagueId === target.leagueId);
    if (!card) return;
    selectLeague(card);
    if (target.view) changeView(target.view);
  };
  // Kept in a ref, synced in an effect rather than during render, so the mount
  // effect below can call the latest closure without listing it as a dep.
  const autoLookupRef = useRef(runAutoLookup);
  useEffect(() => {
    autoLookupRef.current = runAutoLookup;
  });

  useEffect(() => {
    if (autoRanRef.current) return;
    autoRanRef.current = true;
    void autoLookupRef.current();
  }, []);

  // ----- board load (FF Beacon, format auto-detected from the league) -----
  //
  // `quiet` is the refresh a sync performs on a board the room is already
  // showing: no loading state, and a failure keeps the board that is on screen
  // rather than replacing a working list with an error. The first load of a
  // league is never quiet, because there is nothing to keep.
  const loadBoard = useCallback(
    async (
      card: LeagueCard,
      poolForAdp: PlayerPool,
      opts?: { quiet?: boolean },
    ) => {
      const quiet = opts?.quiet === true;
      if (activeDraftIdRef.current !== card.draftId) return;
      if (!card.formatSlug) {
        if (quiet) return;
        setBoard(null);
        setBoardError(
          "No FF Beacon format matches this league, so there is no available board.",
        );
        setBoardLoading(false);
        return;
      }
      if (!quiet) {
        setBoardLoading(true);
        setBoardError(null);
      }
      const result = await fetchBoard(card.formatSlug, poolForAdp);
      if (activeDraftIdRef.current !== card.draftId) return; // league switched away
      // A board that loaded is left alone for the long window. One that failed
      // is dated so a sync asks again after the short one; a retry that works
      // clears the error and the list appears where the message was.
      boardLoadedAt.current = result.ok
        ? Date.now()
        : Date.now() - BOARD_MIN_REFRESH_MS + BOARD_RETRY_MS;
      if (result.ok) {
        setBoard(result.data.board);
        setBoardError(null);
      } else if (result.code === "signed-out") {
        noteSignedOut();
        boardLoadedAt.current = 0; // the sync that works again reloads it
        if (!boardOnScreen.current) setBoardError(result.message);
      } else if (!quiet) {
        setBoard(null);
        setBoardError(result.message);
      }
      if (!quiet) setBoardLoading(false);
    },
    [noteSignedOut],
  );

  // ----- snapshot load (completed drafts; locked results, snapshot-first) -----
  const loadSnapshot = useCallback(
    async (card: LeagueCard, fallbackPool: PlayerPool) => {
      // Claimed immediately, so a refresh that lands while this is in flight does
      // not start a second lock of the same draft.
      snapshotRequestedFor.current = card.draftId;
      // A retry made while signed out leaves the room as it is until it works,
      // so a second refusal does not take the warning away and say it again.
      if (!signedOutRef.current) {
        setSnapshotLoading(true);
        setSnapshotWarning(null);
      }
      const result = await fetchSnapshot({
        draftId: card.draftId,
        formatSlug: card.formatSlug,
        leagueName: card.name,
      });
      if (activeDraftIdRef.current !== card.draftId) return; // league switched away
      if (!result.ok && result.code === "signed-out") {
        snapshotRequestedFor.current = null; // allow a retry
        noteSignedOut();
        // The sync panel is gone once a draft is complete, so this line is the
        // one that speaks here.
        setSnapshotWarning(
          "You are signed out. The final results are not locked yet, so these are current values. Sign in to lock them.",
        );
        if (!boardOnScreen.current) setBoardError(result.message);
        setSnapshotLoading(false);
        return;
      }
      if (result.ok && noteSignedIn()) setSnapshotWarning(null);
      if (result.ok && result.data.snapshot) {
        const snap = result.data.snapshot;
        setSnapshot(snap);
        // The frozen cache is the render source: picks, users, rosters, traded
        // picks all come from the moment the snapshot was finalized.
        setCache(snap.cache);
        setTradeHistory(snap.transactions);
        setTradeHistoryTruncated(false);
        setTradeHistoryLoading(false);
        setTradeHistoryError(null);
        snapshotDraftRef.current = card.draftId;
        historyLoadedFor.current = card.leagueId;
      } else {
        // Fall back to live mode so the room still renders; results for a
        // completed draft may drift until a snapshot can be locked, so say so.
        if (!result.ok) {
          setSnapshotWarning(
            "We could not lock the final results yet, so these are current values. Reload later to lock them.",
          );
        } else if (result.data.reason === "no-board") {
          setSnapshotWarning(
            "No FF Beacon values for this format yet, so this draft cannot be graded.",
          );
        }
        void loadBoard(card, fallbackPool);
      }
      setSnapshotLoading(false);
    },
    [loadBoard, noteSignedIn, noteSignedOut],
  );

  // ----- draft load -----
  const loadDraft = useCallback(
    async (card: LeagueCard) => {
      setDraftLoading(true);
      setDraftError(null);
      const result = await fetchDraft(card.draftId);
      if (activeDraftIdRef.current !== card.draftId) return; // league switched away
      if (result.ok && result.data.cache) {
        const loaded = result.data.cache;
        noteSignedIn();
        setCache(loaded);
        lastSyncedAtRef.current = loaded.draft.lastSyncedAt;
        setSyncMessage(formatLastSynced(loaded.draft.lastSyncedAt, Date.now()));
        // Both countdowns start on the DRAFT's clock, not on this tab's arrival:
        // someone opening the room forty seconds into the shared window sees
        // twenty seconds left, the same as everyone already in it.
        if (result.data.autoRefreshSeconds > 0)
          setAutoSeconds(result.data.autoRefreshSeconds);
        noteSyncAttempt({
          manualRemainingSeconds: result.data.cooldownRemainingSeconds,
          autoRemainingSeconds: result.data.autoRemainingSeconds,
          failed: false,
          autoDisabled: !result.data.autoRefreshEnabled,
        });
        // The player pool is inferred (no manual toggle): league type + draft
        // round count. Completed drafts route to snapshot mode; live drafts load
        // the current FF Beacon board (with ADP for the inferred pool's market).
        const inferredPool = inferPlayerPool({
          formatSlug: card.formatSlug,
          rounds: Number(loaded.draft.settings.rounds ?? 0),
        });
        if (loaded.draft.draftStatus === "complete") {
          void loadSnapshot(card, inferredPool);
        } else {
          void loadBoard(card, inferredPool);
        }
        if (!poolNoticeSeen(card.draftId)) setPoolNoticeOpen(true);
      } else {
        // A sign-in, suspension or rate limit refusal keeps its own words.
        const ownWords = !result.ok && [401, 403, 429].includes(result.status);
        setDraftError(
          embedded && !ownWords
            ? "We could not load this league's draft. Try again."
            : result.ok
              ? "We could not load that draft."
              : result.message,
        );
        const refused = !result.ok && result.code === "signed-out";
        if (refused) noteSignedOut();
        // Arm the clock on the way out. selectLeague has just cleared it, and
        // without this the room that failed to open would never try again on its
        // own: no timer, no countdown, and a Sync button as the only way back.
        noteSyncAttempt({
          manualRemainingSeconds: 0,
          autoRemainingSeconds: 0,
          failed: true,
          autoDisabled: refused,
        });
      }
      setDraftLoading(false);
    },
    [embedded, loadBoard, loadSnapshot, noteSignedIn, noteSignedOut, noteSyncAttempt],
  );

  // ----- trade history load (Sleeper trades for the league, server-fetched) -----
  //
  // `quiet` is the refresh a sync performs on a feed the reader is already looking
  // at. Without it the list is replaced by a loading card and its live region
  // announces the count again, once a minute, unprompted. The first load of a tab
  // and both explicit Refresh controls stay loud, because there the reader asked
  // and is waiting for an answer.
  const loadTradeHistory = useCallback(
    async (leagueId: string, opts?: { quiet?: boolean }) => {
      const quiet = opts?.quiet === true;
      // Claim the league id immediately so the open-tab effect won't refire while
      // this request is in flight.
      historyLoadedFor.current = leagueId;
      const draftId = activeDraftIdRef.current;
      if (!quiet) {
        setTradeHistoryLoading(true);
        setTradeHistoryError(null);
      }
      const result = await fetchTransactions(leagueId);
      // Another league was opened, or this draft's results were locked, while
      // the request was out. Either way the answer is no longer wanted.
      if (activeDraftIdRef.current !== draftId) return;
      if (snapshotDraftRef.current === draftId) return;
      // Stamped on the ATTEMPT, so a failing feed gets one quiet retry per window
      // rather than one per refresh.
      tradeHistoryLoadedAt.current = Date.now();
      if (result.ok) {
        setTradeHistory(result.data.transactions);
        setTradeHistoryTruncated(result.data.truncated);
        setTradeHistoryError(null);
      } else if (result.code === "signed-out") {
        noteSignedOut();
        tradeHistoryLoadedAt.current = 0; // the sync that works again reloads it
        if (!tradesOnScreen.current) {
          setTradeHistoryError(result.message);
          historyLoadedFor.current = null; // allow a retry
        }
      } else if (!quiet) {
        setTradeHistoryError(result.message);
        historyLoadedFor.current = null; // allow a retry
      }
      if (!quiet) setTradeHistoryLoading(false);
    },
    [noteSignedOut],
  );

  const selectLeague = (l: LeagueCard) => {
    // Opening a draft room is the moment the tool is actually in use.
    trackEvent("tool_use", { tool: "on_the_clock" });
    activeDraftIdRef.current = l.draftId;
    openTargetRef.current = null;
    // The control that opened the room goes away with the list, so focus that
    // waits on the loading card follows into the room.
    carryFocus.current = true;
    setLeague(l);
    // A room opened from entry props starts on the view it was given, so a link
    // to one of its views is not sent back to the default.
    if (!embedded) changeView(DEFAULT_ROOM_VIEW);
    setCache(null);
    setDraftError(null);
    setBoard(null);
    setBoardError(null);
    setBoardLoading(false);
    setSnapshot(null);
    setSnapshotWarning(null);
    setSnapshotLoading(false);
    setPoolNoticeOpen(false);
    setTradeHistory(null);
    setTradeHistoryTruncated(false);
    setTradeHistoryError(null);
    setTradeHistoryLoading(false);
    historyLoadedFor.current = null;
    snapshotDraftRef.current = null;
    setPulse(null);
    setPulseLoading(false);
    pulseSignature.current = "";
    boardEtagRef.current = null;
    playersRef.current = {};
    setBuildMode(readBuildMode(l.draftId, settings.buildMode.defaultMode));
    setWatchlist(readWatchlist(l.draftId));
    setRosterSort("value");
    boardLoadedAt.current = 0;
    tradeHistoryLoadedAt.current = 0;
    lastSyncedAtRef.current = null;
    snapshotRequestedFor.current = null;
    resetSyncClock();
    signedOutRef.current = false;
    setSignedOut(false);
    setSyncMessage("Loading draft...");
    setLiveStatus(realtimeEnabled ? "connecting" : "off");
    setStep("room");
    // The board (or the completed-draft snapshot) loads after the draft, once
    // the round count is known, so the inferred pool drives the ADP market.
    void loadDraft(l);
  };

  /**
   * Opens `initialLeague`, once per mount, the way the auto-run above does and
   * for the same reason: StrictMode runs a mount effect twice, and a second pass
   * would count the tool as used twice. An effect and not a state initializer,
   * because selectLeague reads localStorage.
   */
  const openedInitialRef = useRef(false);
  const openInitialLeague = () => {
    if (initialLeague) selectLeague(initialLeague);
  };
  const openInitialLeagueRef = useRef(openInitialLeague);
  useEffect(() => {
    openInitialLeagueRef.current = openInitialLeague;
  });

  useEffect(() => {
    if (openedInitialRef.current) return;
    openedInitialRef.current = true;
    openInitialLeagueRef.current();
  }, []);

  // ----- the sync runner -----
  //
  // One request, then everything the room shows that could have moved with it.
  // The draft cache is most of the room: picks, rosters, league members and
  // traded picks all arrive in it, so the big board, the pick list, My Draft, the
  // rosters view, the trade builder and the awards all follow from one setCache.
  // Draft Pulse re-fires on its own signature the moment the pick count moves.
  //
  // Two things do NOT follow from the cache, and are refreshed here:
  //   - the league's trade feed, which is a separate Sleeper fan-out across the
  //     weekly transaction endpoints, so it goes only when the room is showing a
  //     view that reads it and not twice inside one window,
  //   - the FF Beacon board, whose values and ADP move on the nightly jobs rather
  //     than on picks, so it is refreshed on a slow clock and quietly.
  //
  // The same runner serves both triggers. What differs is what it SAYS: a press
  // always gets an answer, while an automatic refresh that found nothing new
  // leaves the status line exactly as it was, so a room open for two hours does
  // not announce itself to a screen reader a hundred and twenty times.
  const runSync = useCallback<SyncRunner>(
    async (trigger) => {
      if (!league) return null;
      const draftId = league.draftId;
      // Not while signed out: swapping the line out and back would make every
      // refused press announce the same sentence again.
      if (trigger === "manual" && !signedOutRef.current)
        setSyncMessage("Syncing the room...");

      const result = await syncDraft({
        draftId,
        leagueId: league.leagueId,
        season: league.season,
        trigger,
        knownLastSyncedAt: lastSyncedAtRef.current,
      });

      // The reader opened a different league while this was in flight. Drop it
      // whole: applying this cache, or rescheduling on its clock, would be the
      // same bug the staleness guard on loadDraft exists to prevent.
      if (activeDraftIdRef.current !== draftId) return null;

      const now = Date.now();
      if (!result.ok) {
        // The session ended. Asking again cannot help until the reader signs in,
        // so the loop stops; coming back to the tab or pressing Sync tries again.
        if (result.code === "signed-out") {
          noteSignedOut();
          return {
            manualRemainingSeconds: 0,
            autoRemainingSeconds: 0,
            failed: true,
            autoDisabled: true,
          };
        }
        // A transport-level failure (throttled, server error, offline). Said once;
        // an identical string is not re-announced, so a repeat is silent. While
        // signed out, only a press hears about it.
        if (!signedOutRef.current || trigger === "manual")
          setSyncMessage(result.message);
        // 503 is the feature switched off underneath an open room. Retrying that
        // on a backoff ladder for the rest of the session asks a settled question
        // over and over, so the loop stops instead.
        if (result.code === "feature-disabled") {
          return {
            manualRemainingSeconds: 0,
            autoRemainingSeconds: 0,
            failed: true,
            autoDisabled: true,
          };
        }
        // The button holds rather than reopening the instant the failure lands.
        // A 429 carries the server's own retry window; anything else gets a few
        // seconds so a bad connection cannot be hammered.
        const hold =
          result.status === 429 ? (result.retryAfterSeconds ?? 60) : 5;
        return {
          manualRemainingSeconds: hold,
          autoRemainingSeconds: 0,
          failed: true,
          autoDisabled: false,
          // Nothing here says the reader is still signed out, so the loop picks
          // up again and its next answer settles it.
          resumeAuto: signedOutRef.current,
        };
      }

      const backAgain = noteSignedIn();
      const data = result.data;
      const status: SyncStatus = data.status;
      if (data.autoRefreshSeconds > 0) setAutoSeconds(data.autoRefreshSeconds);
      lastSyncedAtRef.current = data.lastSyncedAt ?? lastSyncedAtRef.current;

      // Measured against what is ON SCREEN, not against the last response.
      // Realtime usually beats a sync to the same picks, in which case this is
      // zero and there is genuinely nothing new to say. A null cache means the
      // server found nothing had changed and sent no board at all.
      const onScreen = cacheRef.current?.picks.length ?? 0;
      const landed = data.cache
        ? Math.max(0, data.cache.picks.length - onScreen)
        : 0;
      if (data.cache) {
        const fresh = data.cache;
        // Replaced only when something in it actually differs.
        //
        // Most refreshes of a quiet draft return a cache identical to the one on
        // screen apart from its sync stamp, and handing that to setCache would
        // give every array in the room a new identity: the board would re-filter
        // six hundred players, the ADP simulation would re-run, the roster
        // rollups would rebuild, all to arrive back where they started. Every
        // viewer would pay that once a minute for the whole draft. The stamp
        // itself lives in a ref for exactly this reason.
        setCache((prev) =>
          prev && sameDraftCacheContent(prev, fresh) ? prev : fresh,
        );
      }

      if (backAgain && status !== "error") {
        // Always written, or the signed-out sentence would sit there until the
        // next pick of a quiet draft.
        setSyncMessage(SIGNED_IN_AGAIN_MESSAGE);
      } else if (trigger === "manual" || landed > 0 || status === "error") {
        const line = syncStatusLine(status, {
          lastSyncedAt: data.lastSyncedAt,
          cooldownRemainingSeconds: data.cooldownRemainingSeconds,
          nowMs: now,
          error: data.error,
        });
        setSyncMessage(
          landed > 0
            ? `${landed} new ${landed === 1 ? "pick" : "picks"}. ${line}`
            : line,
        );
      }

      // The draft ended while the room was open. Lock the results: the room
      // switches to the frozen snapshot and the whole sync control goes away,
      // because there is nothing left on Sleeper for it to fetch.
      if (data.cache?.draft.draftStatus === "complete") {
        if (!snapshot && snapshotRequestedFor.current !== draftId) {
          void loadSnapshot(league, pool);
        }
      } else if (!snapshot) {
        if (
          (historyLoadedFor.current === league.leagueId || backAgain) &&
          VIEWS_READING_TRADES.has(view) &&
          now - tradeHistoryLoadedAt.current >= TRADE_HISTORY_MIN_REFRESH_MS
        ) {
          void loadTradeHistory(league.leagueId, { quiet: true });
        }
        if (now - boardLoadedAt.current >= BOARD_MIN_REFRESH_MS) {
          void loadBoard(league, pool, { quiet: true });
        }
      }

      return {
        manualRemainingSeconds:
          status === "error"
            ? Math.max(5, data.cooldownRemainingSeconds)
            : data.cooldownRemainingSeconds,
        autoRemainingSeconds: data.autoRemainingSeconds,
        failed: status === "error",
        autoDisabled: !data.autoRefreshEnabled,
        resumeAuto: backAgain,
        contended: status === "synced-by-other",
      };
    },
    [
      league,
      pool,
      view,
      snapshot,
      loadSnapshot,
      loadTradeHistory,
      loadBoard,
      noteSignedIn,
      noteSignedOut,
    ],
  );

  // The clock above was declared before the loaders this runner needs, so it
  // calls through here.
  useEffect(() => {
    runSyncRef.current = runSync;
  }, [runSync]);

  // ----- back from signing in -----
  //
  // The sign-in link opens another tab, so this one becoming visible again is
  // the moment to try. One attempt per return: the sync, or the results lock
  // when the draft is already over and there is nothing left to sync.
  useEffect(() => {
    if (!signedOut || step !== "room" || !league) return;
    const onVisible = () => {
      if (document.visibilityState === "hidden") return;
      if (!draftComplete) retrySync("auto");
      else if (!snapshot && snapshotRequestedFor.current !== league.draftId)
        void loadSnapshot(league, pool);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [
    signedOut,
    step,
    league,
    pool,
    snapshot,
    draftComplete,
    retrySync,
    loadSnapshot,
  ]);

  // ----- Supabase Realtime: merge co-viewer picks, never call Sleeper/sync.
  // Skipped entirely in snapshot mode: a completed draft can never change.
  //
  // The Supabase browser client is loaded with a dynamic import, not the
  // top-level one this file used to carry: it is the only thing in this file
  // that needs it, and a static import brings in the whole browser client
  // (GoTrue, WebSocket code) whether or not a draft ever goes live
  // (PERF-T031). `canceled` guards the case where the league or realtime
  // flag changes again before the import resolves, so a stale response never
  // opens a channel for a league this effect has already moved on from.
  //
  // Only a signed-in reader may select from the table, and the channel sends
  // whatever token the socket holds at the moment it joins. So the session's
  // token is put on the socket first; without the wait the join goes out as
  // anon and is refused.
  //
  // A reader who signs in again gets a new channel, joined with the new token.
  // The count in the name keeps it apart from the one still being removed. -----
  useEffect(() => {
    if (!league || !realtimeEnabled || snapshot) {
      setLiveStatus(realtimeEnabled && !snapshot ? "connecting" : "off");
      return;
    }
    const draftId = league.draftId;
    setLiveStatus("connecting");
    let canceled = false;
    let cleanupChannel: (() => void) | null = null;
    void import("@/lib/supabase/client").then(async ({ createClient }) => {
      if (canceled) return;
      const supabase = createClient();
      await supabase.realtime.setAuth();
      if (canceled) return;
      const channel = supabase
        .channel(`otc-draft-${draftId}-${signedInAgain}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "on_the_clock_pick_cache",
            filter: `sleeper_draft_id=eq.${draftId}`,
          },
          (payload) => {
            const shaped = mapRealtimePickRow(payload.new);
            if (!shaped) return;
            // Realtime ONLY mutates local pick state from the row payload. No fetch.
            setCache((prev) => {
              if (!prev) return prev;
              const picks = mergePick(prev.picks, shaped);
              // Keep the SAME draft object when the count has not moved. A fresh
              // one re-fires every memo keyed on cache.draft for no new
              // information, which on a resent row is every time.
              const pickCount = Math.max(prev.draft.pickCount, picks.length);
              return {
                ...prev,
                picks,
                draft:
                  pickCount === prev.draft.pickCount
                    ? prev.draft
                    : { ...prev.draft, pickCount },
              };
            });
          },
        )
        // Joining the channel and listening to the table are answered
        // separately. A refused listen still reports SUBSCRIBED below, and
        // says so only here, so this has the last word on "live".
        .on("system", {}, (payload) => {
          if (canceled || payload?.extension !== "postgres_changes") return;
          if (payload.status === "error") setLiveStatus("unavailable");
          else if (payload.status === "ok") setLiveStatus("live");
        })
        .subscribe((status) => {
          // Removing a channel reports CLOSED, which says nothing about the
          // one that replaced it.
          if (canceled) return;
          if (status === "SUBSCRIBED") setLiveStatus("live");
          else if (
            status === "CHANNEL_ERROR" ||
            status === "TIMED_OUT" ||
            status === "CLOSED"
          ) {
            setLiveStatus("unavailable");
          }
        });

      cleanupChannel = () => {
        void supabase.removeChannel(channel);
      };
    });

    return () => {
      canceled = true;
      if (cleanupChannel) cleanupChannel();
    };
  }, [league, realtimeEnabled, snapshot, signedInAgain]);

  // ----- lazy-load the heavy engines (trade catalog, team rollups, awards,
  // grades, pick surplus, trade margins, recap text) the first time a view
  // besides "pick" needs them, or the draft has already ended (the "pick"
  // view becomes the completion screen once nobody is left to pick, and that
  // screen shows the reader's own grade). A live draft opened at a party
  // never asks for any of this, so heavy-engines.ts (about 3,000 lines
  // across its modules) never reaches that reader. (PERF-T031) -----
  const draftStatusForEngines = cache?.draft.draftStatus ?? null;
  useEffect(() => {
    if (heavyEngines) return;
    const draftDone = draftStatusForEngines === "complete";
    if (view === "pick" && !draftDone) return;
    let canceled = false;
    void import("@/lib/on-the-clock/heavy-engines").then((mod) => {
      if (!canceled) setHeavyEngines(mod);
    });
    return () => {
      canceled = true;
    };
  }, [view, draftStatusForEngines, heavyEngines]);

  // ----- lazy-load trade history the first time the Trades OR Rankings & Awards tab
  // is opened for a league (the awards need the league's trades too). Snapshot
  // mode never fetches: the frozen trades were set when the snapshot loaded. -----
  useEffect(() => {
    // The completion screen (the pick view of a finished draft) grades too. It
    // waits for the results lock, which brings the frozen trades with it.
    const completionScreen =
      view === "pick" && draftStatusForEngines === "complete" && !snapshotLoading;
    if (
      (view !== "history" && view !== "rankings" && view !== "grades" && !completionScreen) ||
      !league ||
      snapshot
    )
      return;
    if (historyLoadedFor.current === league.leagueId) return;
    void loadTradeHistory(league.leagueId);
  }, [view, league, snapshot, snapshotLoading, draftStatusForEngines, loadTradeHistory]);

  // ----- Draft Pulse. Lazy, debounced by pick count, and never blocking.
  // A failure leaves `pulse` null, which is the same state the room was in
  // before Draft Pulse existed: every value-based panel still renders and the
  // recommendation engine falls back to its slot-fill heuristic. -----
  useEffect(() => {
    if (!league || !pulseInputs) return;
    const signature = [
      league.draftId,
      cache?.draft.pickCount ?? 0,
      pulseInputs.myRosterId ?? "none",
      pulseInputs.candidateIds.length,
      pulseInputs.nextPickNo ?? "none",
    ].join("|");
    if (pulseSignature.current === signature) return;
    pulseSignature.current = signature;

    // Supersession is tracked by the SIGNATURE, not by a per-effect boolean set
    // from a cleanup. `pulseInputs` gets a new identity whenever the board or the
    // simulation is rebuilt, which happens on Realtime updates that carry no new
    // pick at all (the sync upserts every row, so Postgres emits an UPDATE for
    // unchanged ones). With a cleanup flag, that re-run canceled the in-flight
    // request and then returned at the guard above without firing a replacement:
    // the response was dropped, and because the loading flag is cleared inside
    // the discarded continuation, the room sat on "Loading weekly projections"
    // until a genuinely new pick landed. On a first load that meant no
    // projections at all for the session.
    setPulseLoading(true);
    void fetchPulse({
      draftId: league.draftId,
      includePreDraftRoster: pulseInputs.includePreDraftRoster,
      myRosterId: pulseInputs.myRosterId,
      candidateIds: pulseInputs.candidateIds,
      survivorIds: pulseInputs.survivorIds,
      nextPickNo: pulseInputs.nextPickNo,
      picksUntilNext: pulseInputs.picksUntilNext,
      boardEtag: boardEtagRef.current,
    }).then((result) => {
      // A newer request has been fired, or the league changed. Drop this one.
      if (pulseSignature.current !== signature) return;
      if (result.ok) {
        const payload = result.data.pulse;
        // A null map means "unchanged since the etag you sent". Anything else is
        // a fresh map, including the first response of a room.
        const players =
          payload.players ??
          (payload.boardEtag === boardEtagRef.current
            ? playersRef.current
            : {});
        boardEtagRef.current = payload.boardEtag;
        playersRef.current = players;
        setPulse({ ...payload, players });
      } else {
        // Clear the signature so the next pick retries rather than pinning the
        // failure for the rest of the draft.
        pulseSignature.current = "";
        // Signed out is not "no projections": the ones on screen are still the
        // latest there are.
        if (result.code === "signed-out") noteSignedOut();
        else setPulse(null);
      }
      setPulseLoading(false);
    });
  }, [
    league,
    pulseInputs,
    cache?.draft.pickCount,
    noteSignedOut,
    signedInAgain,
  ]);

  // Stable, so the memo on AvailableList actually holds. An inline arrow here is
  // a new function every render, which is enough on its own to re-sort 600 rows
  // on every incoming pick.
  const onToggleWatch = useCallback((playerId: string) => {
    setWatchlist((prev) => {
      // Computed outside the updater on purpose: the updater must stay pure,
      // and StrictMode runs it twice.
      const next = new Set(prev);
      if (next.has(playerId)) next.delete(playerId);
      else next.add(playerId);
      return next;
    });
  }, []);

  // Persisting is a side effect, so it belongs in an effect rather than inside
  // the state updater. Skipped on the first render for a league, which is the
  // one that just READ the stored list.
  const watchlistDraftId = useRef<string | null>(null);
  useEffect(() => {
    if (!league) return;
    if (watchlistDraftId.current !== league.draftId) {
      watchlistDraftId.current = league.draftId;
      return;
    }
    writeWatchlist(league.draftId, watchlist);
  }, [league, watchlist]);

  const backToLeagues = () => setStep("pick-league");
  /** The way out, on the two room branches that have no command bar. */
  const roomExitControl =
    roomExit === "link" && backHref ? (
      <BackToOverviewLink href={backHref} />
    ) : roomExit === "button" ? (
      <BackToLeagues onClick={backToLeagues} />
    ) : null;

  /**
   * What a sign-in link in the room comes back to. An embedded room is already
   * named by its address; the tool page keeps its league and view in state.
   */
  const signedOutTarget =
    !embedded && league
      ? { leagueId: league.leagueId, view, username: namedUsername }
      : null;

  /** The hero, then the step. Used by every return that is not the room. */
  const beforeRoom = (children: ReactNode) => (
    <>
      {masthead}
      <div className="mt-8">{children}</div>
    </>
  );

  // ----- Step 1: Connect -----
  if (step === "connect") {
    return beforeRoom(
      <div className="max-w-3xl">
        <div
          id={STEP_PANEL_ID}
          role="region"
          aria-labelledby={STEP_HEADING_ID}
          className="scroll-mt-24"
        >
          {/* The step rail sits under the intro; the setup control follows. */}
          <div className="flex items-center gap-3">
            <div className="min-w-0">
              <p className="ss-kicker">
                Draft room
              </p>
              {/* h2, not h3. The identity card below renders at 3, and two
                  sibling h3s where the second is plainly the child of the
                  first is what a heading-navigation reader hears otherwise.
                  It also closes a pre-existing h1-to-h3 skip under the page
                  masthead. */}
              <h2
                id={STEP_HEADING_ID}
                className="ss-display mt-2 text-[28px] text-ink sm:text-[32px]"
              >
                {savedIdentity ? "Your drafts" : "Connect your draft to begin"}
              </h2>
            </div>
          </div>
          {/* A reader whose handle is saved did not type anything to get here,
              so telling them to enter a username would be describing somebody
              else's visit. What went wrong, if anything did, is the card's
              status line below. */}
          <p className="mt-4 text-base leading-relaxed text-ink-muted">
            {savedIdentity
              ? "We load every draft on your saved Sleeper username, whether drafting now, pre-draft, or completed. Press Look up a username to see somebody else's."
              : "Enter your Sleeper username to load every draft you are in, whether drafting now, pre-draft, or completed, and step into the draft room."}
          </p>

          <div className="mt-6">
            <StepRail current={1} {...stepOneRailLabels} />
          </div>
          <div className="mt-6">
            <SleeperHandleGate
              state={handleGate}
              toolName="On The Clock"
              nextPath="/tools/on-the-clock"
              headingLevel={3}
              status={autoStatus}
              statusMessage={autoMessage}
              onRetry={runAutoLookup}
              clearHref="/tools/on-the-clock"
              onAccountSaved={(saved) => connect(saved.username, defaultSeason)}
              renderForm={({ inCard, handle }) => (
                <UsernameGate
                  defaultUsername={
                    inCard
                      ? autoUnreachable
                        ? actingUsername
                        : ""
                      : (handle?.username ?? linkUsername ?? "")
                  }
                  defaultSeason={defaultSeason}
                  onConnect={connect}
                  pending={connecting}
                  error={connectError}
                />
              )}
            />
          </div>
        </div>
      </div>,
    );
  }

  // ----- Step 2: Choose draft -----
  if (step === "pick-league") {
    // The saved states open on this step with the lookup still in flight, so
    // the first thing here is honest about that rather than an empty picker
    // claiming there are no drafts.
    //
    // A lookup that was refused found out nothing, so there is no list to count
    // or to call empty. The card's message and its Retry are the whole answer.
    const lookupRefused = autoStatus === "throttled" || autoStatus === "failed";
    const draftPicker =
      connecting && leagues.length === 0 ? (
        <LoadingCard label="Loading your leagues..." />
      ) : lookupRefused && leagues.length === 0 ? null : (
        <LeaguePicker
          leagues={leagues}
          onSelect={selectLeague}
          onRefresh={refreshLeagues}
          refreshing={refreshing}
          error={refreshError}
          truncated={truncated}
        />
      );

    // A reader whose handle is saved LANDS on this step: step 1 never happened
    // for them, so nothing here is a question and the cockpit shell around it
    // was pure decoration that pushed their own drafts below the fold. The
    // card stays, unchanged inside, as a slim status line with the drafts
    // directly under it. Everyone who typed a handle keeps the guided panel
    // below, back button and all.
    if (savedIdentity) {
      // A list looked up by hand for somebody else is named as theirs.
      const otherUsername =
        namedUsername &&
        namedUsername.toLowerCase() !== actingUsername.toLowerCase()
          ? namedUsername
          : null;
      return beforeRoom(
        <div
          id={STEP_PANEL_ID}
          role="region"
          aria-label={otherUsername ? `Drafts for @${otherUsername}` : "Your drafts"}
          className="max-w-4xl scroll-mt-24"
        >
          <SleeperHandleGate
            state={handleGate}
            toolName="On The Clock"
            nextPath="/tools/on-the-clock"
            // 2, not 3. The panel h2 that used to sit above this card went
            // with the panel, and the picker's own heading below is an h2, so
            // the card is now that heading's sibling rather than a level-3
            // child of nothing.
            headingLevel={2}
            compact
            showing={
              otherUsername
                ? { username: otherUsername, what: "drafts" }
                : null
            }
            // On a shared address the card has its own link back.
            actions={
              otherUsername && handleGate.kind === "member-saved" ? (
                <button
                  type="button"
                  onClick={() => {
                    if (connecting || refreshing) return;
                    // The press removes this button, as Retry does.
                    focusContainer(STEP_PANEL_ID);
                    void runAutoLookup();
                  }}
                  aria-disabled={connecting || refreshing || undefined}
                  className="ss-btn ss-btn-outline ss-btn-sm"
                >
                  Show my own drafts
                </button>
              ) : null
            }
            status={autoStatus}
            statusMessage={autoMessage}
            // The press removes the button, so focus waits on the panel, where
            // the list arrives.
            onRetry={() => {
              focusContainer(STEP_PANEL_ID);
              void runAutoLookup();
            }}
            clearHref="/tools/on-the-clock"
            renderForm={() => (
              <UsernameGate
                defaultUsername=""
                defaultSeason={defaultSeason}
                onConnect={connect}
                pending={connecting}
                error={connectError}
              />
            )}
          />
          {draftPicker && <div className="mt-4">{draftPicker}</div>}
        </div>,
      );
    }

    return beforeRoom(
      <div className="max-w-4xl">
        <div
          id={STEP_PANEL_ID}
          role="region"
          aria-labelledby={STEP_HEADING_ID}
          className="scroll-mt-24"
        >
          {/* This reader typed a username to get here, so they can go back to
              the screen they typed it on. */}
          <button
            type="button"
            onClick={() => setStep("connect")}
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
            Change username
          </button>
          <div className="mt-4 flex items-center gap-3">
            <div className="min-w-0">
              <p className="ss-kicker">
                Draft room
              </p>
              <h2
                id={STEP_HEADING_ID}
                className="ss-display mt-2 text-[22px] text-ink sm:text-[24px]"
              >
                Choose your draft
              </h2>
            </div>
          </div>
          <p className="mt-4 text-base leading-relaxed text-ink-muted">
            Actively drafting leagues lead the list, with pre-draft and
            completed drafts below. Open a completed draft to review its
            results, grades, trades, and awards.
          </p>

          <div className="mt-6">
            <StepRail current={2} {...stepOneRailLabels} />
          </div>
          <div className="mt-6">{draftPicker}</div>
        </div>
      </div>,
    );
  }

  // ----- Step 3/4: Draft room (dashboard) -----
  /** Said when focus lands on the room, in each of its three branches. */
  const roomLabel = league ? `${league.name} draft room` : "Draft room";
  // Loading / error gates before the room renders.
  if (draftLoading && !cache) {
    return beforeRoom(
      // Carries the room's id so the step change lands focus here while the
      // draft loads, rather than finding nothing and leaving focus adrift.
      // Only one of the three room branches renders, so the id stays unique.
      <div
        id={ROOM_ID}
        role="region"
        aria-label={roomLabel}
        ref={setWaitingCard}
        className="max-w-3xl scroll-mt-24"
      >
        {roomExitControl}
        <div className="mt-4">
          <LoadingCard label="Loading the draft room..." />
        </div>
      </div>,
    );
  }
  // `derivedState` and `rec` are non-null exactly when `cache` is, so this one
  // guard narrows all three for the room below.
  if (!cache || !derivedState || !rec) {
    return beforeRoom(
      <div
        id={ROOM_ID}
        role="region"
        aria-label={roomLabel}
        ref={setWaitingCard}
        className="max-w-3xl scroll-mt-24"
      >
        {roomExitControl}
        <div className="mt-4 space-y-4">
          <ErrorCard message={draftError ?? "We could not load that draft."} />
          {league && (
            <button
              type="button"
              onClick={() => {
                // The press removes this button. The card around it stays while
                // the draft loads, so focus waits there.
                focusContainer(ROOM_ID);
                carryFocus.current = true;
                void loadDraft(league);
              }}
              className="inline-flex min-h-11 items-center gap-1.5 ss-btn ss-btn-outline ss-btn-sm"
            >
              Try again
            </button>
          )}
          {/* The error card above has already said why. */}
          {signedOut && (
            <SignedOutTargetContext.Provider value={signedOutTarget}>
              <SignedOutNotice />
            </SignedOutTargetContext.Provider>
          )}
        </div>
      </div>,
    );
  }

  const draftCache = cache;
  const derived = derivedState;
  const {
    teamNameByRosterId,
    rollupOwnerNameByRosterId,
    rollupTeamNameByRosterId,
    avatarByRosterId,
  } = rosterNames;

  const activeBoardLoading = snapshotMode
    ? false
    : boardLoading || snapshotLoading;
  const activeBoardError = snapshotMode ? null : boardError;

  // The roster that currently owns the on-the-clock pick (trade-aware). When a pick
  // has been traded, this is the team that traded FOR it, not the seat's original
  // owner. Null when the draft is complete or ownership could not be resolved.
  const onTheClockPick =
    derived.onTheClockPickNo > 0
      ? (currentPicks.find((p) => p.overall === derived.onTheClockPickNo) ??
        null)
      : null;
  const onTheClockOwnerRosterId = onTheClockPick?.currentOwnerRosterId ?? null;

  // It's your turn when YOU currently own the on-the-clock pick (so a pick you
  // traded for makes it your turn, and a pick you traded away does not). Falls back
  // to the seat match only when ownership or your roster is unknown.
  const myPickIsNext =
    onTheClockOwnerRosterId !== null && derived.myRosterId !== null
      ? onTheClockOwnerRosterId === derived.myRosterId
      : derived.mySlot > 0 && derived.onTheClockSlot === derived.mySlot;
  // A seat is named before the start, in a pause and in an auction, where it is
  // nobody's turn.
  const phase = turnPhase(draftCache.draft);
  const isYourTurn = phase === "live" && myPickIsNext;
  const onTheClockTeam =
    derived.onTheClockSlot > 0
      ? onTheClockOwnerRosterId !== null
        ? teamNameForRoster(draftCache, onTheClockOwnerRosterId)
        : teamNameForSeat(draftCache, derived.onTheClockSlot)
      : "Draft complete";
  const onTheClockPickLabel =
    derived.onTheClockPickNo > 0
      ? `pick ${derived.onTheClockPickNo} overall, R${derived.onTheClockRound}.${derived.onTheClockPickInRound}`
      : "no picks remaining";
  const yourSeatLabel =
    derived.mySlot > 0 ? `You, Seat ${derived.mySlot}` : "Team not detected";

  const modeNotice = modeSelectable
    ? null
    : isDynasty
      ? "Rookie draft, so the board blends value and lineup impact."
      : "Redraft league: every recommendation here is win-now.";

  const bestCard = rec.best;
  const needCard = rec.need;
  const recommendationsAlign = rec.aligned;

  // Trade Builder catalog (Phase 6C / 6C.1): values every asset from the board the
  // client already holds. mode follows the pool (Everyone = startup, Rookies = rookie).
  // poolBoard is the pre-exclusion pool board (future picks project from a board not
  // depleted by the current draft); `available` is post-exclusion for upcoming picks;
  // boardPlayers (full, all positions) values already-made picks.
  //
  // Only while the Trade Builder is open. The catalog walks every pick in the
  // draft plus the future buckets, and it was being rebuilt on every realtime
  // pick for viewers who were looking at a different view entirely.
  const tradeGroups =
    heavyEngines && tradeReady && view === "trade"
      ? heavyEngines.buildTradeCatalog({
          mode: pool === "rookies" ? "rookie" : "startup",
          pool,
          available,
          poolBoard: filterPool(boardPlayers, pool),
          valueBoard: boardPlayers,
          currentPicks,
          tradedFuturePicks,
          futurePickValues: activeBoard?.pickValues ?? [],
          teamNameByRosterId,
          myRosterId: derived.myRosterId,
          draftSettings: draftCache.draft.settings,
          currentSeason: tradeSeason,
          simulated: simulatedRemaining,
        })
      : NO_TRADE_GROUPS;

  // Board view (Drafted -> Board): only the board breaks out to the full viewport; the
  // supporting rows above it stay inside the container.
  const boardFull = view === "drafted" && draftedMode === "board";

  const draftInProgress = draftCache.draft.draftStatus !== "complete";
  // Grades are read on the Grades tab and on the completion screen, which is the
  // pick view of a finished draft. Everything they are built from uses this flag.
  const gradesNeeded = view === "grades" || (view === "pick" && !draftInProgress);

  // Rosters & Rankings rollups: per-team drafted-player value + future-pick value,
  // ranked by total. Computed only while a view that reads them is open and the
  // board is ready, so the realtime re-render on every pick stays cheap.
  //
  // The board view is not in that list. It was, for the "Your draft" row that
  // used to sit above the board and has been removed; nothing on the board reads
  // a rollup now, so building them there was work thrown away on every pick.
  //
  // GRADES BELONGS IN THIS LIST. It was missing, and computeDraftGrades returns
  // an empty array for empty rollups, so every LIVE draft showed no grades at
  // all: the tab rendered its "nothing to grade yet" state forever. Snapshot
  // mode hid it, because a version 2 snapshot serves frozen grades and never
  // reaches this. computeDraftAwards and tradeHistoryContext were both extended
  // for the grades tab; this one was not.
  const teamRollups =
    heavyEngines &&
    (view === "rosters" ||
      view === "rankings" ||
      gradesNeeded ||
      view === "pulse") &&
    tradeReady
      ? heavyEngines.buildTeamRollups({
          rosters: draftCache.rosters,
          picks: draftCache.picks,
          tradedPicks,
          valueBoard: boardPlayers,
          futurePickValues: activeBoard?.pickValues ?? [],
          ownerNameByRosterId: rollupOwnerNameByRosterId,
          teamNameByRosterId: rollupTeamNameByRosterId,
          myRosterId: derived.myRosterId,
          draftSettings: draftCache.draft.settings,
          draftSeason: tradeSeason,
        })
      : NO_ROLLUPS;

  // Trade History context: values every trade against the FULL board (independent of
  // the room's pool toggle, since a trade can involve any player or pick). Made picks
  // use the player taken; upcoming picks project from the post-draft board; future
  // picks are discounted projections. Built only while the tab is open so the
  // realtime re-render on every pick stays cheap elsewhere.
  const tradeHistoryContext: TradeHistoryContext | null =
    (view === "history" || view === "rankings" || gradesNeeded) &&
    tradeReady
      ? {
          valueBoard: boardPlayers,
          available: excludeDrafted(boardPlayers, draftCache.picks),
          poolBoard: boardPlayers,
          futurePickValues: activeBoard?.pickValues ?? [],
          currentPicks,
          teamNameByRosterId,
          myRosterId: derived.myRosterId,
          teams: Number(draftCache.draft.settings.teams ?? 0),
          currentSeason: tradeSeason,
          // One simulation for the whole room. Without this, a trade card and
          // the trade builder priced the same unmade pick differently.
          simulated: simulatedRemaining,
        }
      : null;

  // Rankings & Awards. Snapshot mode uses the awards LOCKED at finalize (they can
  // never drift). Live mode recomputes on every sync from the rollups, the
  // league's trades, the made picks, the ADP map, and the league's slot model.
  // Only while that tab is open (and the board is ready) so other tabs stay cheap.
  const pulseTeams = snapshotMode
    ? (snapshot.pulse?.teams ?? NO_PULSE_TEAMS)
    : (pulse?.teams ?? NO_PULSE_TEAMS);

  // Has anything actually happened? Awards, grades, and Draft Pulse all answer
  // questions about picks, and before the first one they produced a full page of
  // real-looking placeholders: every award "up for grabs", every grade a zero,
  // every team tied on points. Those read as verdicts rather than as an absence
  // of one, so each tab now says plainly that the draft has not started.
  //
  // Draft Pulse takes this flag but does not rely on it alone: a dynasty ROOKIE
  // draft projects real points off existing rosters before a single rookie is
  // taken, and a draft WITH picks can still have no projections at all. That
  // panel decides between three states from this plus its own data.
  const draftStarted = draftCache.picks.length > 0;

  const awards = snapshotMode
    ? snapshot.awards
    : heavyEngines && (view === "rankings" || view === "grades") && tradeReady
      ? heavyEngines.computeDraftAwards({
          rollups: teamRollups,
          avatarByRosterId,
          transactions: tradeHistory ?? [],
          tradeContext: tradeHistoryContext,
          picks: draftCache.picks,
          draftSettings: draftCache.draft.settings,
          settings,
          adpBySleeperId,
          board: boardPlayers,
          pulseTeams,
          isDynasty,
        })
      : NO_AWARDS;

  // ---- Draft grades. Frozen in snapshot mode; live mode recomputes while the
  // tab is open so the rest of the room stays cheap on every realtime pick. ----
  // A version 2 snapshot serves frozen grades and never reads this, so computing
  // it there walked the whole board and every pick on every render of a
  // completed draft and threw the result away.
  // `draftStarted` too: with no picks, DraftGrades renders its not-started card
  // and throws this away, after sorting the whole 800-player board to build a
  // market curve for nothing.
  const gradesNeedSurplus =
    gradesNeeded &&
    draftStarted &&
    !(snapshotMode && snapshot.snapshotVersion >= 2);
  const gradesContext =
    heavyEngines && gradesNeedSurplus && tradeReady
      ? (() => {
          const valueByPlayerId = new Map<string, number>();
          const valueBySleeperId = new Map<string, number>();
          for (const p of boardPlayers) {
            valueByPlayerId.set(p.playerId, p.value);
            if (p.sleeperId) valueBySleeperId.set(p.sleeperId, p.value);
          }
          return heavyEngines.computePickSurplus({
            picks: draftCache.picks,
            valueByPlayerId,
            valueBySleeperId,
            curve: heavyEngines.buildMarketCurve(boardPlayers),
          });
        })()
      : NO_SURPLUS;

  const grades =
    snapshotMode && snapshot.snapshotVersion >= 2
      ? snapshot.grades
      : // Gated on tradeReady, so it never grades a half-loaded room.
        heavyEngines &&
          gradesNeeded &&
          tradeReady &&
          settings.grades.enabled
        ? heavyEngines.computeDraftGrades({
            rollups: teamRollups,
            pulseTeams,
            pickSurpluses: gradesContext,
            tradeMarginByRoster: heavyEngines.tradeMarginsFor(
              tradeHistory ?? [],
              tradeHistoryContext,
            ),
            startingSlotCount: pulse?.slots.length ?? 0,
            isDynasty,
            settings: settings.grades,
            picks: draftCache.picks,
            inProgress: draftInProgress,
          })
        : NO_GRADES;

  // What each of your picks cost you against the board. Only computed on the
  // grades tab, where it is read.
  const passedOn =
    heavyEngines &&
    view === "grades" &&
    tradeReady &&
    derived.myRosterId !== null
      ? heavyEngines.computePassedOn({
          rosterId: derived.myRosterId,
          picks: draftCache.picks,
          board: boardPlayers,
        }).slice(0, 8)
      : NO_PASSED_ON;
  // An empty list is praise only when at least one of the reader's own picks
  // could be priced. Otherwise it says why there is nothing to compare.
  const passedOnStatus: PassedOnStatus =
    !heavyEngines || activeBoardLoading
      ? "loading"
      : !tradeReady
        ? "no-values"
        : !draftCache.picks.some((p) => p.rosterId === derived.myRosterId && !p.isKeeper)
          ? "no-picks"
          : !draftCache.picks.some(
                (p) =>
                  p.rosterId === derived.myRosterId &&
                  !p.isKeeper &&
                  boardPlayers.some(
                    (b) =>
                      (p.playerId !== null && b.playerId === p.playerId) ||
                      (p.sleeperPlayerId !== null && b.sleeperId === p.sleeperPlayerId),
                  ),
              )
            ? "unpriced"
            : "ready";

  const recapText =
    heavyEngines && view === "grades"
      ? heavyEngines.buildRecapText({
          leagueName: league?.name ?? "This league",
          season: league?.season ?? draftCache.draft.season,
          awards,
          grades,
          inProgress: draftInProgress,
        })
      : "";

  // Everything the trade builder needs to turn a board click into a real asset.
  // Gated on heavyEngines, same as tradeGroups above: this is Trade Builder
  // data, and the module that builds it is not loaded until that view opens.
  const futurePickLookup = heavyEngines
    ? heavyEngines.buildPickValueLookup(activeBoard?.pickValues ?? [])
    : null;
  const tradeResolveContext: ResolveContext | null =
    heavyEngines && tradeReady && futurePickLookup
      ? {
          currentPicks,
          simulated: simulatedRemaining,
          valueBoard: boardPlayers,
          pickValueFor: (season, round, bucket) =>
            heavyEngines.lookupPickValue(
              futurePickLookup,
              season,
              round,
              bucket,
            ),
          teamNameByRosterId,
          myRosterId: derived.myRosterId,
          adpKey: activeBoard?.adpFormatKey ?? null,
        }
      : null;

  // Snapshot provenance line shown in the command bar (snapshot mode only).
  const snapshotNotice = snapshotMode ? buildSnapshotNotice(snapshot) : null;

  // Whether the room is currently refreshing itself. Read by the sync panel and
  // by the note that appears when Realtime drops, which would otherwise tell a
  // reader to press Sync for updates the room is already fetching.
  const autoRefreshActive =
    autoRefreshEnabled &&
    !syncClock.autoStopped &&
    !draftComplete &&
    !signedOut;

  // Format/source chips: source is ALWAYS FF Beacon (forced); format is auto-detected
  // from the Sleeper league. Use the league's detected label until the board confirms it.
  const formatLabel =
    activeBoard?.formatLabel ?? league?.formatLabel ?? "Detecting...";
  const formatIsClosest = league?.formatIsClosest ?? false;
  const sourceActive = activeBoard ? activeBoard.sourceActive : true;

  // Context for the "report incorrect format" dialog: the searched Sleeper handle
  // plus the league identity and detected-vs-derived format. Only meaningful once
  // a league is open (the dialog is reached from the in-room pool notice).
  const reportContext: FormatReportContext | null = league
    ? {
        // No lookup runs in an embedded room, so the handle comes from the page.
        sleeperUsername:
          lookupRef.current.username ||
          (embedded ? actingUsername : "") ||
          "Unknown",
        leagueName: league.name,
        leagueId: league.leagueId,
        draftId: league.draftId,
        season: league.season,
        totalRosters: league.totalRosters ?? null,
        draftStatus: league.draftStatus ?? null,
        assignedFormatLabel: formatLabel,
        assignedFormatSlug:
          activeBoard?.formatSlug ??
          league.formatSlug ??
          (snapshotMode ? snapshot.formatSlug : null),
        derivedFormatLabel: league.formatDerivedLabel ?? null,
        isClosestMatch: formatIsClosest,
      }
    : null;

  /**
   * The spoken summary. Built on demand rather than on every render, because it
   * is only ever needed when someone asks for it.
   */
  const buildRoomSummary = () =>
    [
      phase !== "live" && derived.onTheClockPickNo > 0
        ? waitingSentence(phase, {
            mine: myPickIsNext,
            team: onTheClockTeam,
            pickLabel: onTheClockPickLabel,
          })
        : isYourTurn
          ? "You are on the clock."
          : `${onTheClockTeam} is on the clock at ${onTheClockPickLabel}.`,
      phase !== "auction" && picksUntilNext !== null && picksUntilNext > 0
        ? `${picksUntilNext} ${picksUntilNext === 1 ? "pick" : "picks"} until you are up.`
        : "",
      needCard.player
        ? `Our pick for you is ${needCard.player.name}, ${needCard.player.position}. ${needCard.reason}`
        : "",
      alerts.length > 0 ? alerts.map((a) => a.message).join(" ") : "",
      derived.lastPick
        ? `Last pick: ${lastPickLabelFor(derived.lastPick)}.`
        : "",
    ]
      .filter(Boolean)
      .join(" ");

  // The four supporting panels (room status, radar, best remaining, your draft).
  //
  // A function of the heading level rather than a const, because these render in
  // two places that sit at different depths: the desktop rail, where they are
  // top-level panels, and the mobile Quick info dialog, where they sit under the
  // dialog's own h2 and would otherwise read as five peers instead of a
  // container with four panels inside it.
  const renderSidebarPanels = (headingLevel: 2 | 3) => (
    <>
      {/* Who is on the clock leads the rail, on every view. It is the one thing a
          drafter checks constantly, so it goes first by eye and first by tab
          order; the radar's "what is happening" is the follow-up question. */}
      <DraftRoomStatus
        draft={draftCache.draft}
        onTheClockTeam={onTheClockTeam}
        onTheClockRound={derived.onTheClockRound}
        onTheClockPickInRound={derived.onTheClockPickInRound}
        onTheClockOverallPickNo={derived.onTheClockPickNo}
        isYourTurn={isYourTurn}
        turnPhase={phase}
        myPickIsNext={myPickIsNext}
        lastPickLabel={lastPickLabelFor(derived.lastPick)}
        headingLevel={headingLevel}
      />
      <DraftRadar
        adpKey={activeBoard?.adpFormatKey ?? null}
        alerts={alerts}
        picksUntilNext={picksUntilNext}
        turnPhase={phase}
        nextPickLabel={
          myNextPick
            ? `R${myNextPick.round}.${String(myNextPick.pickInRound).padStart(2, "0")}, pick ${myNextPick.overall} overall`
            : null
        }
        goneBefore={goneList}
        boardReady={tradeReady}
        headingLevel={headingLevel}
      />
      <BestRemainingByPosition
        players={available}
        headingLevel={headingLevel}
      />
      <Panel eyebrow="Your team" title="Your draft" headingLevel={headingLevel}>
        <MyDraft
          picks={draftCache.picks}
          connectedUserId={myUserId ?? ""}
          connectedUserSlot={derived.mySlot}
          connectedUserRosterId={derived.myRosterId}
        />
      </Panel>
    </>
  );

  return (
    <div
      id={ROOM_ID}
      role="region"
      aria-label={roomLabel}
      className={`scroll-mt-24 ${
        boardFull ? "" : "overflow-hidden"
      }`}
    >
      {/* The room's views go into the site rail, opened, rather than into a
          strip across the top of the room. Registered here rather than higher
          up so it only exists once a draft is actually open: the connect and
          league-picker steps return before this and have no views. */}
      {rail === "own" && (
        <DraftRoomRail
          views={VIEWS}
          activeView={view}
          onSelect={selectView}
          leagueName={league?.name ?? null}
        />
      )}
      {viewIsControlled && (
        <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {viewAnnouncement}
        </p>
      )}
      <SignedOutContext.Provider value={signedOut}>
        <SignedOutTargetContext.Provider value={signedOutTarget}>
          <CommandHeader
            leagueName={league?.name ?? "League"}
            viewLabel={viewLabels[view]}
            draft={draftCache.draft}
            formatLabel={formatLabel}
            formatIsClosest={formatIsClosest}
            pool={pool}
            onTheClockTeam={onTheClockTeam}
            onTheClockPickLabel={onTheClockPickLabel}
            isYourTurn={isYourTurn}
            waitingLine={
              phase !== "live" && derived.onTheClockPickNo > 0
                ? waitingSentence(phase, {
                    mine: myPickIsNext,
                    team: onTheClockTeam,
                    pickLabel: onTheClockPickLabel,
                  })
                : null
            }
            yourSeatLabel={yourSeatLabel}
            onBack={roomExit === "button" ? backToLeagues : undefined}
            backHref={backHref}
            ownsPageTitle={!embedded}
            sync={
              // Gone the moment the draft reports complete, not merely dimmed. The
              // clock stops at the same instant, so a control left on screen here
              // would be one that looks pressable and answers nothing.
              snapshotMode || draftComplete
                ? null
                : {
                    syncing: syncClock.syncing,
                    manualReadyAt: signedOut ? 0 : syncClock.manualReadyAt,
                    autoDueAt: syncClock.autoDueAt,
                    autoRefreshSeconds: autoSeconds,
                    autoPaused: syncClock.autoPaused,
                    autoAvailable: autoRefreshActive,
                    statusMessage: syncMessage,
                    onSync: signedOut
                      ? () => retrySync("manual")
                      : syncClock.syncNow,
                  }
            }
            snapshotNotice={snapshotNotice}
          />
        </SignedOutTargetContext.Provider>
      </SignedOutContext.Provider>

      {/* One-time explanation of the auto-detected player pool. */}
      <PoolNotice
        open={poolNoticeOpen}
        pool={pool}
        message={describeInferredPool({
          // In snapshot mode the message describes the format the FINALIZER
          // resolved (the pool it recorded), not the league card's live hint.
          formatSlug: snapshotMode ? snapshot.formatSlug : league?.formatSlug,
          rounds: draftRounds,
          pool,
        })}
        formatLabel={formatLabel}
        fallbackFocusId={`otc-view-${view}`}
        onClose={() => {
          setPoolNoticeOpen(false);
          if (league) markPoolNoticeSeen(league.draftId);
        }}
        onReportFormat={
          reportContext
            ? () => {
                // Dismiss the notice (single modal at a time) and open the report.
                setPoolNoticeOpen(false);
                if (league) markPoolNoticeSeen(league.draftId);
                setReportOpen(true);
              }
            : undefined
        }
      />

      {/* Report-an-incorrect-format dialog, reached from the pool notice. Keyed by
          league so switching leagues remounts it fresh (no carried-over input). */}
      {reportContext && (
        <ReportFormatDialog
          key={reportContext.leagueId}
          open={reportOpen}
          context={reportContext}
          onClose={() => setReportOpen(false)}
          onSignedOut={noteSignedOut}
        />
      )}

      <div className="py-5 sm:py-6">
        {/* The whole state of the room in one keystroke. Mounted HERE, in the
            room itself: every value it reads is declared below the loading
            early-return, so a copy up there would throw the moment it ran and
            would vanish the instant the room actually appeared. Back to leagues
            used to share this row and now sits above the title, in the header. */}
        <RoomSummary build={buildRoomSummary} />

        {/* The room's ONE alert announcer. It has to live out here, above the
            tabs: the draft radar panel that used to own it unmounts on the
            Rosters tab and on the full-width board view, so runs and tier
            cliffs that fired while a user was parked there were never
            spoken. */}
        <DraftAlertAnnouncer alerts={alerts} />

        {/* Snapshot fallback warning: a completed draft that could not lock its
            results yet is temporarily showing live values. */}
        {snapshotWarning && (
          <p
            role="status"
            aria-live="polite"
            className="mt-3 border-l-2 border-signal-warning py-3 pl-3 text-sm text-ink"
          >
            {snapshotWarning}
          </p>
        )}
        {signedOut && draftComplete && !snapshotMode && (
          <SignedOutTargetContext.Provider value={signedOutTarget}>
            <SignedOutNotice
              onFocusLost={() =>
                document
                  .getElementById(`otc-view-${view}`)
                  ?.focus({ preventScroll: true })
              }
            />
          </SignedOutTargetContext.Provider>
        )}

        {/* Realtime fallback note: subtle, never blocks the room. Irrelevant for a
            finalized snapshot, whose data can never change. */}
        {!snapshotMode && liveStatus !== "live" && (
          <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-ink-subtle">
            <WifiOff aria-hidden="true" className="h-3.5 w-3.5" />
            {liveStatus === "connecting"
              ? "Connecting live updates..."
              : autoRefreshActive
                ? `Live updates between viewers are unavailable. The room still refreshes itself every ${autoSeconds} seconds.`
                : signedOut
                  ? "Live updates unavailable. Sign in to continue."
                  : "Live updates unavailable. Use Sync draft to refresh."}
          </p>
        )}

        {/* Admin note: FF Beacon values are loading but the source is not publicly
            active yet. Dev/admin-facing; the board still renders. */}
        {activeBoard && !sourceActive && (
          <p className="mt-2 border-t border-dashed border-line py-2 text-sm text-ink-muted">
            Admin: FF Beacon values are not marked active in the source registry
            yet. On The Clock is showing them anyway because it forces FF
            Beacon.
          </p>
        )}

        {/* Rosters & Rankings (and the full-width board view) stretch to the full
            container width: the right rail is hidden so the content has room. */}
        <div
          className={`mt-4 grid gap-6 ${
            view === "rosters" || boardFull
              ? ""
              : "xl:grid-cols-[minmax(0,1fr)_360px]"
          }`}
        >
          {/* ---- Main content area: switches between views ---- */}
          <div className="min-w-0 space-y-6">
            {/* The side rail, on anything narrower than xl. It leads the
                content column on EVERY view, including the two that hide the
                desktop rail, because "who is on the clock" is worth the same on
                the rosters view as it is anywhere else. */}
            {railInSheet && (
              <SidebarSheet
                label="Quick info"
                summary="Who is on the clock, the radar, best remaining, and your draft."
                // Below lg there is no navigation rail, so the room carries its
                // own view switcher rather than sending a drafter through the
                // site drawer mid-clock. It rides in this bar so the two share
                // one docked position instead of covering each other.
                leading={
                  <DraftViewSheet
                    views={
                      !embedded ? VIEWS : draftComplete ? EMBEDDED_RESULT_VIEWS : EMBEDDED_VIEWS
                    }
                    activeView={view}
                    onSelect={selectView}
                  />
                }
              >
                {renderSidebarPanels(3)}
              </SidebarSheet>
            )}

            {/* View: Who to pick */}
            <div
              role="region"
              id="otc-view-pick"
              aria-labelledby="otc-view-pick-title"
              tabIndex={0}
              hidden={view !== "pick"}
              className="xl:scroll-mt-24 space-y-6 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              {/* The region's accessible name, and the only one a screen
                  reader gets. It has to stop saying "Who to pick" the moment
                  there is nobody left to pick: the sighted reader sees the new
                  heading and the label is invisible to them, so a stale string
                  here is a defect only the screen reader user ever meets. The
                  completion screen supplies its own visible h2, so this one is
                  suppressed rather than duplicated. */}
              <h2 id="otc-view-pick-title" className="sr-only">
                {draftInProgress ? viewLabels.pick : "Draft complete"}
              </h2>
              {/* Once there is nobody left to pick, this view stops being a
                  recommendation surface and becomes the handoff into League
                  Pulse. Two spotlight cards reasoning about an empty board under
                  a heading that says "Who to pick right now" reads as broken,
                  and it leaves the reader at a dead end at the moment they care
                  most about the team they just built. */}
              {!draftInProgress ? (
                <DraftComplete
                  leagueName={league?.name ?? "This league"}
                  myTeamHref={myTeamHref}
                  season={draftCache.draft.season}
                  sleeperLeagueId={draftCache.draft.sleeperLeagueId}
                  // Same signal as the other five heavy-engines panels: the
                  // grade shown here comes from heavyEngines.computeDraftGrades,
                  // so a room opened directly on an already-finished draft can
                  // reach this screen before that chunk has loaded. Without
                  // this, the grade, best pick, worst pick and biggest hole
                  // tiles used to pop in with no warning once it arrived.
                  enginesLoading={!heavyEngines || tradeHistoryLoading}
                  gradesUnavailable={
                    heavyEngines !== null &&
                    !tradeHistoryLoading &&
                    !snapshotLoading &&
                    !boardLoading &&
                    grades.length === 0
                  }
                  myGrade={
                    derived.myRosterId === null
                      ? null
                      : (grades.find(
                          (g) => g.rosterId === derived.myRosterId,
                        ) ?? null)
                  }
                  myPulse={
                    derived.myRosterId === null
                      ? null
                      : (pulseTeams.find(
                          (t) => t.rosterId === derived.myRosterId,
                        ) ?? null)
                  }
                  // draftCache.rosters, not teamRollups.length: the completion
                  // screen can render before heavyEngines has loaded (a room
                  // opened on an already-finished draft asks for it on first
                  // paint), and the roster count does not need that engine.
                  teamCount={draftCache.rosters.length}
                  onGoToView={selectView}
                  reviewOffer={reviewOffer}
                  myRosterId={derived.myRosterId}
                  linkUsername={actingUsername || null}
                  changedSinceDraft={countChangedForRoster(
                    snapshot?.cache.picks ?? [],
                    derived.myRosterId,
                    snapshot?.injuryChangedSleeperIds,
                  )}
                />
              ) : (
                <section aria-labelledby="draft-signal-title">
                  <div className="mb-3">
                    <h2
                      id="draft-signal-title"
                      className="ss-display text-[32px] text-ink sm:text-[40px]"
                    >
                      Draft signal
                    </h2>
                    <p className="mt-1 text-sm text-ink-muted">
                      Who to pick right now.{" "}
                      <span className="font-medium text-ink">
                        Best Available
                      </span>{" "}
                      is the highest FF Beacon value left on your real board.{" "}
                      <span className="font-medium text-ink">Team Need</span>{" "}
                      weighs that value against the holes in your lineup and
                      your league format.
                    </p>
                  </div>
                  <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                    {modeSelectable ? (
                      <BuildModeSelector
                        mode={buildMode}
                        onChange={(next) => {
                          setBuildMode(next);
                          if (league) writeBuildMode(league.draftId, next);
                        }}
                      />
                    ) : (
                      <BuildModeNotice reason={modeNotice ?? ""} />
                    )}
                    {/* Which engine answered, stated rather than implied. A room
                      reasoning from value alone should say so. */}
                    <p className="text-xs text-ink-subtle">
                      {rec.engine === "points"
                        ? `Weighing projected points and FF Beacon value${
                            rec.pointsWeight > 0
                              ? `, ${Math.round(rec.pointsWeight * 100)}% on points right now`
                              : ""
                          }.`
                        : pulseLoading
                          ? "Loading weekly projections..."
                          : "No weekly projections, so this is value and scarcity only."}
                    </p>
                  </div>
                  {recommendationsAlign && bestCard.player ? (
                    // Value and need point at the same player: show one aligned card,
                    // never demote the user to a worse runner-up.
                    <PlayerSpotlight
                      adpKey={activeBoard?.adpFormatKey ?? null}
                      data={needCard}
                      variant="aligned"
                      {...spotlightExtras.need}
                    />
                  ) : (
                    // Two full peers, not a hero and a footnote. Team Need is the
                    // card most drafters act on, and it used to be a single line of
                    // name and value with no reasoning attached to it at all.
                    <div className="space-y-4">
                      <PlayerSpotlight
                        adpKey={activeBoard?.adpFormatKey ?? null}
                        data={bestCard}
                        variant="best"
                        {...spotlightExtras.best}
                      />
                      <PlayerSpotlight
                        adpKey={activeBoard?.adpFormatKey ?? null}
                        data={needCard}
                        variant="need"
                        {...spotlightExtras.need}
                      />
                    </div>
                  )}
                </section>
              )}

              {/* The pool of available players belongs to a draft in progress.
                  After the last pick there is nothing to draft them into, and
                  leaving it under "Your draft is complete" is the same dead end
                  the completion screen exists to remove. */}
              {draftInProgress ? (
                <Panel
                  eyebrow="The pool"
                  title="Available players"
                  helper="Sorted by FF Beacon value. Drafted players drop off automatically."
                >
                  {activeBoardLoading ? (
                    <LoadingCard label="Loading the FF Beacon board..." />
                  ) : activeBoardError ? (
                    <ErrorCard message={activeBoardError} />
                  ) : !activeBoard ||
                    activeBoard.status === "source-unavailable" ? (
                    <EmptyCard
                      title="FF Beacon values are not set up."
                      body="Admin: the FF Beacon source row is missing from the source registry."
                    />
                  ) : activeBoard.status !== "ok" ? (
                    <EmptyCard
                      title={`No FF Beacon rankings for ${activeBoard.formatLabel} yet.`}
                      body="The board and picks still work. Values appear once this format's FF Beacon rankings publish."
                    />
                  ) : available.length === 0 ? (
                    <EmptyCard
                      title={
                        pool === "rookies"
                          ? "No rookies available."
                          : "No players available."
                      }
                      body={
                        pool === "rookies"
                          ? "No ranked first-year players for this format yet. Check back once rookie values publish."
                          : "Every ranked player in this pool has been drafted."
                      }
                    />
                  ) : (
                    <AvailableList
                      players={available}
                      adpThreshold={adpThreshold}
                      adpAvailable={Boolean(activeBoard?.adpFormatKey)}
                      adpKey={activeBoard?.adpFormatKey ?? null}
                      orderScore={rec.orderScore}
                      mode={effectiveMode}
                      projectionsAvailable={pulse !== null}
                      watchlist={watchlist}
                      onToggleWatch={onToggleWatch}
                    />
                  )}
                </Panel>
              ) : null}
            </div>

            {/* View: Drafted players (LIVE from the synced cache) */}
            <div
              role="region"
              id="otc-view-drafted"
              aria-labelledby="otc-view-drafted-title"
              tabIndex={0}
              hidden={view !== "drafted"}
              className="xl:scroll-mt-24 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <h2 id="otc-view-drafted-title" className="sr-only">
                {viewLabels.drafted}
              </h2>
              {/* The ONLY view whose body is gated on being open. The region
                  element itself stays mounted, because it is what the rail row
                  points at and what the reader is returned to.
                  A hidden panel is not painted but is still reconciled, and this
                  one is 400-odd cells with a headshot in each, on every realtime
                  pick, for every viewer who is looking at something else. It is
                  also the only panel that holds no state worth keeping: the
                  board/list toggle lives in the room, and the two children are
                  stateless. Every other panel stays mounted, because unmounting
                  them threw away a search box, a sort, a half-built trade, and
                  every open grade card the moment a user changed tabs. */}
              {view === "drafted" && (
                <>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="ss-display text-[32px] text-ink sm:text-[40px]">
                        Drafted players
                      </h2>
                      <p className="mt-1 text-sm text-ink-muted">
                        Everyone taken so far, live from the draft. View it as a
                        board or as a list.
                      </p>
                    </div>
                    <div
                      role="group"
                      aria-label="Drafted players layout"
                      className="inline-flex"
                    >
                      {(
                        [
                          { id: "board", label: "Board", icon: LayoutGrid },
                          { id: "list", label: "List", icon: List },
                        ] as Array<{
                          id: DraftedMode;
                          label: string;
                          icon: typeof LayoutGrid;
                        }>
                      ).map(({ id, label, icon: Icon }) => {
                        const active = draftedMode === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setDraftedMode(id)}
                            className={`ss-seg gap-1.5 ${
                              id === "list" ? "-ml-0.5" : ""
                            }`}
                          >
                            <Icon aria-hidden="true" className="h-3.5 w-3.5" />
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {draftedMode === "board" ? (
                    <>
                      {/* Row 1 stays within the container; only the board (Row 2)
                      breaks out to the full viewport width. */}
                      {/* Row 1: room status (1/3) beside best remaining (2/3, two-column). */}
                      <div className="mb-6 grid gap-6 lg:grid-cols-3">
                        <div className="lg:col-span-1">
                          <DraftRoomStatus
                            instanceId="room-status-board"
                            draft={draftCache.draft}
                            onTheClockTeam={onTheClockTeam}
                            onTheClockRound={derived.onTheClockRound}
                            onTheClockPickInRound={
                              derived.onTheClockPickInRound
                            }
                            onTheClockOverallPickNo={derived.onTheClockPickNo}
                            isYourTurn={isYourTurn}
                            turnPhase={phase}
                            myPickIsNext={myPickIsNext}
                            lastPickLabel={lastPickLabelFor(derived.lastPick)}
                          />
                        </div>
                        <div className="lg:col-span-2">
                          {/* Its own id: below xl the Quick info sheet holds a
                          second copy of this panel, and two elements cannot
                          share one. */}
                          <BestRemainingByPosition
                            players={available}
                            columns={2}
                            instanceId="otc-best-remaining-board"
                          />
                        </div>
                      </div>

                      {/* Row 2: the board, the full width of the page column. It used to
                          break out to the viewport width, which pushed the page
                          sideways once the page had a sidebar and a width tier. The
                          board scrolls inside its own box instead. */}
                      <div className="min-w-0">
                        <Panel
                          eyebrow="Every seat"
                          title="Draft board"
                          helper="Seats across, rounds down. Each cell shows the pick and who was taken."
                          bodyClassName="px-0 sm:px-0"
                        >
                          <DraftBoard
                            draft={draftCache.draft}
                            picks={draftCache.picks}
                            currentPicks={currentPicks}
                            teamNameByRosterId={teamNameByRosterId}
                            connectedUserSlot={derived.mySlot}
                            // No cell is "on the clock" outside a live turn.
                            onTheClockPickNo={phase === "live" ? derived.onTheClockPickNo : 0}
                            lastPickNo={derived.lastPick?.pickNo ?? 0}
                            adpBySleeperId={adpBySleeperId}
                            adpThreshold={adpThreshold}
                            adpKey={activeBoard?.adpFormatKey ?? null}
                          />
                        </Panel>
                      </div>
                    </>
                  ) : (
                    <Panel
                      eyebrow="History"
                      title="All picks"
                      helper="Every pick in order."
                    >
                      <PickList
                        picks={draftCache.picks}
                        users={draftCache.users}
                        draft={draftCache.draft}
                        teamNameByRosterId={teamNameByRosterId}
                        connectedUserId={myUserId ?? ""}
                        connectedUserRosterId={derived.myRosterId}
                        connectedUserSlot={derived.mySlot}
                        adpBySleeperId={adpBySleeperId}
                        adpThreshold={adpThreshold}
                        adpKey={activeBoard?.adpFormatKey ?? null}
                      />
                    </Panel>
                  )}
                </>
              )}
            </div>

            {/* View: Rosters & Rankings (full width; right rail hidden) */}
            <div
              role="region"
              id="otc-view-rosters"
              aria-labelledby="otc-view-rosters-title"
              tabIndex={0}
              hidden={view !== "rosters"}
              className="xl:scroll-mt-24 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <h2 id="otc-view-rosters-title" className="sr-only">
                {viewLabels.rosters}
              </h2>
              <RostersRankings
                teams={teamRollups}
                myRosterId={derived.myRosterId}
                boardReady={tradeReady}
                enginesLoading={!heavyEngines}
                pulseTeams={pulseTeams}
                isDynasty={isDynasty}
                playoffTeams={leaguePlayoffTeams}
                sortBy={rosterSort}
                onSortChange={setRosterSort}
              />
            </div>

            {/* View: Draft Pulse (points ranking beside the value ranking) */}
            <div
              role="region"
              id="otc-view-pulse"
              // The panel's own heading names it. The label stands in while the
              // panel loads, or has nothing to show and so no such heading.
              aria-labelledby="otc-view-pulse-title"
              aria-label={viewLabels.pulse}
              tabIndex={0}
              hidden={view !== "pulse"}
              className="xl:scroll-mt-24 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <DraftPulseBoard
                teams={teamRollups}
                pulseTeams={pulseTeams}
                myRosterId={derived.myRosterId}
                boardReady={tradeReady}
                enginesLoading={!heavyEngines}
                draftStarted={draftStarted}
                minReliabilityWeeks={settings.awards.minAccuracyWeeks}
                isDynasty={isDynasty}
                playoffTeams={leaguePlayoffTeams}
                weeks={
                  snapshotMode
                    ? (snapshot.pulse?.weeks.length ?? 0)
                    : (pulse?.weeks.length ?? 0)
                }
                slotsEstimated={
                  snapshotMode
                    ? (snapshot.pulse?.slotsEstimated ?? false)
                    : (pulse?.slotsEstimated ?? false)
                }
                scoringEstimated={
                  snapshotMode ? false : (pulse?.scoringEstimated ?? false)
                }
                pulseLoading={pulseLoading}
              />
            </div>

            {/* View: Trade History (mini Signal Check per trade; keeps the right rail) */}
            <div
              role="region"
              id="otc-view-history"
              aria-labelledby="otc-view-history-title"
              aria-label={viewLabels.history}
              tabIndex={0}
              hidden={view !== "history"}
              className="xl:scroll-mt-24 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <TradeHistory
                key={league?.draftId ?? "none"}
                title={embedded ? viewLabels.history : undefined}
                transactions={tradeHistory ?? []}
                context={tradeHistoryContext}
                loading={tradeHistoryLoading}
                error={tradeHistoryError}
                boardReady={tradeReady}
                formatLabel={formatLabel}
                truncated={tradeHistoryTruncated}
                onRefresh={() => {
                  // Snapshot mode never refetches: the trades are frozen.
                  if (league && !snapshotMode)
                    void loadTradeHistory(league.leagueId);
                }}
              />
            </div>

            {/* View: Trade Builder (LIVE Phase 6C; pool-aware value check) */}
            <div
              role="region"
              id="otc-view-trade"
              aria-labelledby="otc-view-trade-title"
              aria-label={viewLabels.trade}
              tabIndex={0}
              hidden={view !== "trade"}
              className="xl:scroll-mt-24 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              {/* Keyed on draft + pool so switching leagues OR Everyone <-> Rookies
                  remounts the builder and clears both sides (no carryover).
                  Deliberately NOT gated on the active tab: unmounting it would
                  throw away a half-built trade every time someone checked the
                  board for who is still available, which is the most natural
                  thing to do in the middle of building one. */}
              <DecisionValuesAnnouncement
                sentence={decisionValuesSentence(
                  decisionSourceName ?? "FF Beacon",
                  readerSourceName,
                )}
              >
              <TradeAnalyzer
                title={viewLabels.trade}
                key={`${league?.draftId ?? "none"}-${pool}`}
                pool={pool}
                groups={tradeGroups}
                boardReady={tradeReady}
                enginesLoading={!heavyEngines}
                resolveContext={tradeResolveContext}
                draftId={league?.draftId ?? ""}
                draftCache={draftCache}
                currentPicks={currentPicks}
                teamNameByRosterId={teamNameByRosterId}
                myRosterId={derived.myRosterId}
                connectedUserSlot={derived.mySlot}
                onTheClockPickNo={phase === "live" ? derived.onTheClockPickNo : 0}
                lastPickNo={derived.lastPick?.pickNo ?? 0}
                adpBySleeperId={adpBySleeperId}
                adpThreshold={adpThreshold}
                adpKey={activeBoard?.adpFormatKey ?? null}
                onSignedOut={noteSignedOut}
              />
              </DecisionValuesAnnouncement>
            </div>

            {/* View: Rankings & Awards (live awards + condensed power rankings table) */}
            <div
              role="region"
              id="otc-view-rankings"
              aria-labelledby="otc-view-rankings-title"
              tabIndex={0}
              hidden={view !== "rankings"}
              className="xl:scroll-mt-24 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <h2 id="otc-view-rankings-title" className="sr-only">
                {viewLabels.rankings}
              </h2>
              <RankingsAwards
                awards={awards}
                boardReady={tradeReady}
                // Frozen in snapshot mode (snapshot.awards), so the heavy
                // engines are never in this panel's way there.
                enginesLoading={!snapshotMode && !heavyEngines}
                draftStarted={draftStarted}
                tradesLoading={tradeHistoryLoading}
                tradesError={tradeHistoryError}
                onRetryTrades={() => {
                  if (league && !snapshotMode)
                    void loadTradeHistory(league.leagueId);
                }}
              />
            </div>

            {/* View: Draft grades */}
            <div
              role="region"
              id="otc-view-grades"
              aria-labelledby="otc-view-grades-title"
              tabIndex={0}
              hidden={view !== "grades"}
              className="xl:scroll-mt-24 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <h2 id="otc-view-grades-title" className="sr-only">
                {viewLabels.grades}
              </h2>
              {snapshotMode && snapshot.snapshotVersion < 2 ? (
                <EmptyCard
                  title="This draft was locked before grades existed."
                  body="Its results are frozen as computed, so it will not be regraded. New drafts are graded automatically."
                />
              ) : (
                <div className="space-y-6">
                  <DraftGrades
                    grades={grades}
                    inProgress={draftInProgress}
                    boardReady={tradeReady}
                    // Frozen in a version-2 snapshot (snapshot.grades), so the
                    // heavy engines are never in this panel's way there.
                    enginesLoading={
                      !(snapshotMode && snapshot.snapshotVersion >= 2) &&
                      !heavyEngines
                    }
                    draftStarted={draftStarted}
                    pulseAvailable={pulseTeams.length > 0}
                  />

                  {derived.myRosterId !== null && (
                    <section aria-labelledby="otc-passed-on-title">
                      {/* h2. These two sections are PEERS of the grade list, not
                          children of it; leaving them at h3 while DraftGrades
                          moved to h2 made the recap read as part of the grades. */}
                      <h2
                        id="otc-passed-on-title"
                        className="ss-display text-[28px] text-ink sm:text-[32px]"
                      >
                        What your picks cost you
                      </h2>
                      <p className="mb-6 mt-4 max-w-2xl text-sm leading-relaxed text-ink-muted">
                        Every pick of yours where a more valuable player was
                        still sitting there, measured at the values this draft
                        is graded against. Most drafts have several; the number
                        worth arguing about is the size of the gap.
                      </p>
                      <PassedOnPanel entries={passedOn} status={passedOnStatus} />
                    </section>
                  )}

                  <section aria-labelledby="otc-recap-title">
                    <h2
                      id="otc-recap-title"
                      className="ss-display text-[28px] text-ink sm:text-[32px]"
                    >
                      Recap for the league chat
                    </h2>
                    <p className="mb-6 mt-4 max-w-2xl text-sm leading-relaxed text-ink-muted">
                      Plain text, sized for a message box.
                    </p>
                    <RecapBox text={recapText} />
                  </section>
                </div>
              )}
            </div>

            {/* Once, under whichever view's grades are showing. */}
            {decisionSourceName ? (
              <DecisionValuesNotice
                decisionSourceName={decisionSourceName}
                readerSourceName={readerSourceName}
                className="mt-6"
              />
            ) : null}
          </div>

          {/* ---- Persistent right rail (hidden on the full-width Rosters tab and on
              the full-width board view, where the panels move to a top bar).
              Below xl this does not render at all: the same panels are inside
              the Quick info sheet above, and rendering both would put two
              copies of every panel id in the document. ---- */}
          {!railInSheet && view !== "rosters" && !boardFull && (
            <aside
              aria-label="Draft room panels"
              className="space-y-6 xl:sticky xl:top-4 xl:self-start"
            >
              {renderSidebarPanels(2)}
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Plain-language provenance line for the command bar's snapshot-mode banner.
 * Timestamps render in Eastern time per the site-wide display rule. The ADP
 * partition date is anchored to UTC noon before formatting so a date-only value
 * cannot roll back a day in Eastern time.
 */
function buildSnapshotNotice(s: DraftSnapshotPayload): string {
  const bits: string[] = [`Locked ${formatEastern(s.finalizedAt)}.`];
  if (s.valueSnapshotDate) {
    bits.push(
      `FF Beacon values from ${formatEasternDate(s.valueSnapshotDate)}.`,
    );
  }
  if (s.adpSnapshotDate) {
    bits.push(
      `${adpNaming(s.adpFormatKey).full} from ${formatEasternDate(`${s.adpSnapshotDate}T12:00:00.000Z`)}.`,
    );
  }
  if (s.confidence === "low") {
    bits.push(
      "Limited history, so these are estimated from the nearest snapshots.",
    );
  } else if (
    s.valueSnapshotSource === "next_available" ||
    s.adpSnapshotSource === "next_available"
  ) {
    bits.push(
      "Some inputs use the nearest snapshot after the draft (estimated).",
    );
  }
  return bits.join(" ");
}

function BackToLeagues({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
      Back to leagues
    </button>
  );
}

/**
 * How many survivors to send per position.
 *
 * The server only reads the BEST projected survivor at each position, and it
 * reads it to answer "what will still be here at my next pick". Sending the
 * whole survivor list meant roughly 600 ids (about 23 KB) on every request, and
 * the route's flat 800 cap then truncated in BOARD order, so a position that
 * ranks low as a group (kickers, defenses) could be cut out entirely and then
 * read as maximal scarcity.
 *
 * Per position, top by value, means every position is always represented and
 * the payload drops to about a quarter of its size. The best survivor by
 * projected points is not always the best by value, but across the top twenty
 * five at a position it is there.
 */
const SURVIVORS_PER_POSITION = 25;

/**
 * Everything the Draft Pulse request needs, from values the room has already
 * derived. It takes the ADP simulation rather than running its own: the radar,
 * the dropoff term in Team Need, and the trade builder all read one simulation,
 * so they cannot disagree, and the sort only happens once.
 *
 * Returns null until there is a synced draft, which is the state every caller
 * already handles.
 */
function derivePulseInputs(args: {
  cache: ShapedDraftCache | null;
  derivedState: ReturnType<typeof deriveDraftState> | null;
  /** The pool-filtered, undrafted board. Empty until values load. */
  available: RankedPlayer[];
  simulated: Map<number, SimulatedPick>;
  myNextPick: CurrentDraftPick | null;
  pool: PlayerPool;
  isDynastyFormat: boolean;
  settings: OnTheClockSettings;
}): {
  includePreDraftRoster: boolean;
  myRosterId: number | null;
  candidateIds: string[];
  survivorIds: string[] | null;
  nextPickNo: number | null;
  picksUntilNext: number | null;
} | null {
  const {
    cache,
    derivedState,
    available,
    simulated,
    myNextPick,
    pool,
    settings,
  } = args;
  if (!cache || !derivedState) return null;

  const picksUntilNext =
    myNextPick && derivedState.onTheClockPickNo > 0
      ? Math.max(0, myNextPick.overall - derivedState.onTheClockPickNo)
      : null;

  let candidateIds: string[] = [];
  let survivorIds: string[] | null = null;
  if (available.length > 0) {
    // The candidate list is the top of the available board by value. Capped,
    // because each candidate costs a seat probe for every remaining week on the
    // server; the cap is admin-tunable and surfaced in the payload.
    candidateIds = available
      .slice()
      .sort((a, b) => b.value - a.value)
      .slice(0, settings.marginal.maxCandidates)
      .map((p) => p.playerId);

    if (myNextPick) {
      const perPosition = new Map<string, number>();
      survivorIds = [];
      for (const p of survivorsAt(available, simulated, myNextPick.overall)) {
        const taken = perPosition.get(p.position) ?? 0;
        if (taken >= SURVIVORS_PER_POSITION) continue;
        perPosition.set(p.position, taken + 1);
        survivorIds.push(p.playerId);
      }
    }
  }

  return {
    includePreDraftRoster: args.isDynastyFormat && pool === "rookies",
    myRosterId: derivedState.myRosterId,
    candidateIds,
    survivorIds,
    nextPickNo: myNextPick?.overall ?? null,
    picksUntilNext,
  };
}
