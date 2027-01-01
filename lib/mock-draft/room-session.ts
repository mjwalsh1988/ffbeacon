/**
 * One open mock draft room in one browser tab (plan 7.2 to 7.4).
 *
 * Owns when the room is read and when the server is nudged: the first read, the
 * live channel, polling while there is none, the heartbeat, the player list and
 * the clock tick. The rules for changing the held copy are in room-store.ts. A
 * failed read keeps the last good copy and says so. Framework free, so the timing
 * can be tested without a page.
 */

import { chatClosesAt } from "./chat-window";
import { openRoomChannel, type RoomChannel } from "./room-channel";
import type { ApiRefusal, ApiResult, RoomApi } from "./room-api";
import {
  addChatLine,
  applyEvent,
  applySnapshot,
  indexEntries,
  keepSame,
  type HeldChatLine,
  type HeldMe,
  type RoomState,
} from "./room-store";
import type { MemberView } from "./server/member-view";
import type { RoomSnapshot } from "./server/read-room";
import type { RoomChange, RoomFigures } from "./server/results";
import type { PoolEntry, PoolSnapshot, RoomEvent } from "./types";

export type RoomPhase = "loading" | "failed" | "ready" | "closed" | "signed_out" | "suspended";

/**
 * "joining": the first join is still running, so nothing is wrong yet.
 * "live": events arrive. "reconnecting": they do not, and the room is read on a
 * timer. "offline": reading fails too. "polling": this reader may not listen, so
 * reading on a timer is how it always works for them.
 */
export type RoomConnection = "joining" | "live" | "reconnecting" | "offline" | "polling";

export interface SessionView {
  phase: RoomPhase;
  state: RoomState | null;
  /** The reader's own order, queue and settings. */
  view: MemberView | null;
  pool: PoolSnapshot | null;
  poolFailed: boolean;
  /** The server's own words for a first read it refused. Null when it gave none worth showing. */
  problem: string | null;
  connection: RoomConnection;
  /** Server time minus this browser's time, in ms. */
  serverOffsetMs: number;
}

export interface SessionHandlers {
  /** Called before the new copy is shown. */
  onEvent(event: RoomEvent, before: RoomState, after: RoomState): void;
  /** `before` is null on the first read. */
  onRead(before: RoomState | null, after: RoomState): void;
}

export interface RoomSession {
  getView(): SessionView;
  subscribe(listener: () => void): () => void;
  start(): void;
  stop(): void;
  /** Reads the room again, or for the first time after a failure. */
  retry(): void;
  retryPool(): void;
  /**
   * Resolves once the room holds what a successful change made, or after a short
   * wait. Pass the change's own answer.
   */
  caughtUp(change: Pick<RoomFigures, "version">): Promise<void>;
  /** Looks at a refusal: leaves the room if it is gone, reads it if it moved on. */
  noteRefusal(refusal: ApiRefusal): void;
  /** Reads the room now and resolves when that read is done. */
  readNow(): Promise<void>;
  /** Changes the reader's own view here. Reads that began earlier cannot undo it. */
  editView(edit: (view: MemberView) => MemberView): void;
  /** While a change to the view is being saved, reads leave the view alone. Call the answer when done. */
  holdView(): () => void;
  /** Shows a line the server just saved, unless its event came first. */
  addSentLine(line: HeldChatLine): void;
  editMe(edit: Partial<HeldMe>): void;
  ownMessageIds: Set<string>;
}

export const POLL_MS = 3000;
const POLL_HIDDEN_MS = 15_000;
/** Once the draft is over only the chat can still change. */
export const POLL_FINISHED_MS = 60_000;
/** While that chat is still open, so replies are not a minute behind. */
export const POLL_FINISHED_CHAT_MS = 10_000;
const MAX_WAIT_MS = 30_000;
export const HEARTBEAT_MS = 30_000;
/** Two events of one team swap arrive together and need one read. */
export const READ_SOON_MS = 150;
const TICK_SPREAD_MS = 500;
const TICK_LIMITED_MS = 10_000;
/** This many failed nudges in a row count as an outage, and the next ones wait longer. */
const TICK_FAILURES = 5;
const CATCH_UP_MS = 1500;
/** Smaller moves of the clock correction are only the network. */
const OFFSET_NOISE_MS = 250;
/** setTimeout cannot hold a longer wait. */
const MAX_TIMEOUT_MS = 2_000_000_000;

interface TickAnswer {
  outcome: "not_live" | "busy" | "waiting" | "more" | "complete" | "stuck" | "failed";
  picksMade: number;
  dueAt: string | null;
}

type Timer = ReturnType<typeof setTimeout> | undefined;

/** The database and the server write the same moment in different forms. */
const sameTime = (a: string | null, b: string | null) =>
  a === b || (a !== null && b !== null && Date.parse(a) === Date.parse(b));

export function createRoomSession(
  api: RoomApi,
  handlers: SessionHandlers,
  openChannel: typeof openRoomChannel = openRoomChannel,
): RoomSession {
  let view: SessionView = {
    phase: "loading",
    state: null,
    view: null,
    pool: null,
    poolFailed: false,
    problem: null,
    connection: "joining",
    serverOffsetMs: 0,
  };
  let entries: ReadonlyMap<string, PoolEntry> | null = null;
  const listeners = new Set<() => void>();
  const ownMessageIds = new Set<string>();
  /** Events that arrived ahead of the state they follow. */
  let waiting: RoomEvent[] = [];
  let running = false;

  let channel: RoomChannel | null = null;
  let topic: string | null = null;
  let channelUp = false;
  let channelDown = false;

  let reading: Promise<void> | null = null;
  /** How soon to read again once the running read is done. Null for not at all. */
  let nextRead: number | null = null;
  let readFailures = 0;
  /** The lowest version a read must reach before the held copy counts as whole. */
  let wantedVersion = 0;
  let readTimer: Timer;
  let pollTimer: Timer;
  let beatTimer: Timer;
  let catchUpTimer: Timer;
  /** The version the catch-up timer waits for. */
  let catchUpTo = 0;
  let poolTimer: Timer;
  let poolLoading = false;
  let poolFailures = 0;
  let viewEdits = 0;
  let viewSaves = 0;

  let tickTimer: Timer;
  /** The deadline the tick timer was set for. */
  let tickFor: string | null = null;
  let ticking = false;
  let tickNotBefore = 0;
  let tickFailures = 0;

  const hidden = () => document.visibilityState === "hidden";
  const version = () => view.state?.room.version ?? 0;

  const set = (over: Partial<SessionView>) => {
    view = { ...view, ...over };
    for (const listener of listeners) listener();
  };

  const connectionNow = (): RoomConnection => {
    if (readFailures > 1 || navigator.onLine === false) return "offline";
    if (view.state && topic === null) return "polling";
    if (channelUp) return "live";
    return channelDown ? "reconnecting" : "joining";
  };
  const showConnection = () => {
    const connection = connectionNow();
    if (connection !== view.connection) set({ connection });
  };

  // ---- Leaving -------------------------------------------------------------

  const leaveChannel = () => {
    channel?.close();
    channel = null;
    topic = null;
    channelUp = false;
    channelDown = false;
  };

  const stopTimers = () => {
    for (const timer of [readTimer, pollTimer, beatTimer, poolTimer, tickTimer, catchUpTimer]) clearTimeout(timer);
    readTimer = pollTimer = beatTimer = poolTimer = tickTimer = catchUpTimer = undefined;
    tickFor = null;
    catchUpTo = 0;
  };

  /**
   * The room is over for this browser. Nothing is asked again. `last` is the room
   * as it closed, so the notice can tell a closing from a refusal.
   */
  const end = (phase: "closed" | "signed_out" | "suspended", last = view.state) => {
    running = false;
    stopTimers();
    leaveChannel();
    waiting = [];
    // A person who signed out, or lost the room, keeps none of it on screen.
    set({ phase, state: phase === "closed" ? last : null, view: null, pool: null });
  };

  /** True when the answer means this browser has to leave. */
  const endFor = (refusal: ApiRefusal): boolean => {
    if (refusal.code === "room_closed") end("closed");
    else if (refusal.code === "signed_out") end("signed_out");
    else if (refusal.code === "suspended") end("suspended");
    else return false;
    return true;
  };

  // ---- Reading the room ----------------------------------------------------

  const readSoon = (delay = 0) => {
    if (!running) return;
    if (reading) {
      nextRead = Math.min(nextRead ?? delay, delay);
      return;
    }
    if (readTimer !== undefined && delay > 0) return;
    clearTimeout(readTimer);
    readTimer = setTimeout(() => void read(), delay);
  };

  /**
   * Reads the room after a short wait, unless the live events have brought it to
   * `version` by then. Without a channel nothing else brings it, so it is read now.
   */
  const readUnlessReached = (wanted: number) => {
    if (!channelUp) return readSoon();
    if (version() >= wanted) return;
    catchUpTo = Math.max(catchUpTo, wanted);
    catchUpTimer ??= setTimeout(() => {
      catchUpTimer = undefined;
      const target = catchUpTo;
      catchUpTo = 0;
      if (version() < target) readSoon();
    }, CATCH_UP_MS);
  };

  /** Applies waiting events that now fit, and forgets the ones already covered. */
  const applyWaiting = () => {
    waiting.sort((a, b) => a.payload.v - b.payload.v);
    while (running && waiting.length > 0) {
      const event = waiting[0];
      if (event.payload.v > version() + 1) break;
      waiting.shift();
      if (event.payload.v > version()) apply(event);
    }
    if (waiting.length > 0) readSoon(READ_SOON_MS);
  };

  const readOnce = async () => {
    const editsBefore = viewEdits;
    const askedAt = Date.now();
    const answer: ApiResult<RoomSnapshot> = await api.get<RoomSnapshot>();
    if (!running) return;
    if (!answer.ok) {
      if (endFor(answer)) return;
      readFailures += 1;
      if (!view.state) {
        // The reader is asked to try again, so nothing changes under their finger.
        set({ phase: "failed", problem: answer.status === 429 ? answer.message : null });
        return;
      }
      nextRead = null;
      // Without a live channel the poll asks again by itself.
      if (!pollingNow()) readLater();
      showConnection();
      return;
    }
    readFailures = 0;
    const snapshot = answer.data;
    const state = applySnapshot(view.state, snapshot);
    if (!state) {
      // An answer older than what is held does not end a catch-up.
      if (version() < wantedVersion) readLater();
      showConnection();
      return;
    }
    const before = view.state;
    // Half the round trip is the best guess at when the server read its clock.
    const offset = Date.parse(snapshot.serverNow) - (askedAt + Date.now()) / 2;
    const offsetMoved = before === null || Math.abs(offset - view.serverOffsetMs) > OFFSET_NOISE_MS;
    if (state.room.status === "closed") return end("closed", state);
    handlers.onRead(before, state);
    set({
      phase: "ready",
      state,
      view: view.view === null || (viewEdits === editsBefore && viewSaves === 0) ? keepSame(view.view, snapshot.me.view) : view.view,
      serverOffsetMs: offsetMoved ? offset : view.serverOffsetMs,
    });
    if (state.me.channel !== topic) joinChannel(state.me.channel);
    else if (topic === null && pollTimer === undefined) poll();
    loadPool();
    planTick();
    applyWaiting();
    if (version() < wantedVersion) readLater();
    showConnection();
  };

  /** Overrides any sooner wish, so a failing read is never asked in a tight loop. */
  const readLater = () => {
    nextRead = Math.min(MAX_WAIT_MS, 1000 * 2 ** Math.max(1, readFailures));
  };

  const read = (): Promise<void> => {
    if (reading) {
      nextRead = 0;
      return reading;
    }
    clearTimeout(readTimer);
    readTimer = undefined;
    reading = readOnce().finally(() => {
      reading = null;
      const wait = nextRead;
      nextRead = null;
      if (wait !== null) readSoon(wait);
    });
    return reading;
  };

  // ---- Events --------------------------------------------------------------

  const apply = (event: RoomEvent) => {
    const before = view.state;
    if (!before) return;
    const result = applyEvent(before, event, {
      entries,
      myKey: view.view?.memberKey ?? null,
      ownMessageIds,
    });
    if (result.kind === "stale") return;
    if (result.kind === "read") {
      wantedVersion = Math.max(wantedVersion, event.payload.v);
      // Kept, because the read may come back older than this event.
      if (event.payload.v > before.room.version + 1) waiting.push(event);
      readSoon(READ_SOON_MS);
      return;
    }
    handlers.onEvent(event, before, result.state);
    if (result.state.room.status === "closed") return end("closed", result.state);
    // The server refuses them from here on, so the live channel is left at once. Staff
    // may stay to moderate, and the read below takes the channel away from them.
    const { removed, canManage, canModerate } = result.state.me;
    if (removed && !canManage && !canModerate) return end("closed", result.state);
    set({ state: result.state });
    if (result.read) readSoon(READ_SOON_MS);
    planTick();
  };

  const onEvent = (event: RoomEvent) => {
    if (!running) return;
    if (!view.state) {
      waiting.push(event);
      return;
    }
    apply(event);
    applyWaiting();
  };

  // ---- The live channel, and polling without it ----------------------------

  const pollingNow = () => running && !channelUp && view.state !== null && (topic === null || channelDown);

  const poll = () => {
    clearTimeout(pollTimer);
    pollTimer = undefined;
    if (!pollingNow()) return;
    const room = view.state?.room;
    let base = hidden() ? POLL_HIDDEN_MS : POLL_MS;
    if (room?.status === "complete") {
      const closesAt = chatClosesAt(room.completedAt, room.chatAfterFinishMinutes);
      const open = room.settings.chat && closesAt !== null && closesAt > Date.now() + view.serverOffsetMs;
      base = !open ? POLL_FINISHED_MS : hidden() ? POLL_HIDDEN_MS : POLL_FINISHED_CHAT_MS;
    }
    pollTimer = setTimeout(
      () => void read().finally(poll),
      Math.min(Math.max(MAX_WAIT_MS, base), base * 2 ** Math.min(readFailures, 4)),
    );
  };

  const joinChannel = (next: string | null) => {
    leaveChannel();
    topic = next;
    if (next === null) return poll();
    channel = openChannel(next, {
      onEvent,
      onJoined: () => {
        channelUp = true;
        channelDown = false;
        clearTimeout(pollTimer);
        pollTimer = undefined;
        showConnection();
        readSoon();
        tickIfDue();
      },
      onDown: () => {
        channelUp = false;
        channelDown = true;
        showConnection();
        if (pollTimer === undefined) poll();
      },
      onSignedOut: () => {
        if (running) end("signed_out");
      },
    });
  };

  const beat = () => {
    clearTimeout(beatTimer);
    if (!running) return;
    beatTimer = setTimeout(() => {
      beat();
      if (view.state) void sendBeat();
    }, HEARTBEAT_MS);
  };

  const sendBeat = async () => {
    const answer = await api.post<RoomChange & { muted: boolean }>("/heartbeat");
    if (!running || !view.state) return;
    if (!answer.ok) {
      endFor(answer);
      return;
    }
    const { muted } = answer.data;
    if (muted !== view.state.me.muted) editMe({ muted });
    if (answer.data.version > version()) readSoon();
  };

  // ---- The player list -----------------------------------------------------

  const loadPool = () => {
    const status = view.state?.room.status;
    // While a retry is waiting, a room read does not jump ahead of it.
    if (view.pool || poolLoading || poolTimer !== undefined || !running || (status !== "live" && status !== "paused")) return;
    poolLoading = true;
    void api.get<PoolSnapshot>("/pool").then((answer) => {
      poolLoading = false;
      if (!running) return;
      if (answer.ok) {
        poolFailures = 0;
        entries = indexEntries(answer.data.entries);
        set({ pool: answer.data, poolFailed: false });
        return;
      }
      if (endFor(answer)) return;
      poolFailures += 1;
      set({ poolFailed: true });
      poolTimer = setTimeout(retryPool, Math.min(MAX_WAIT_MS, 3000 * 2 ** poolFailures));
    });
  };

  const retryPool = () => {
    clearTimeout(poolTimer);
    poolTimer = undefined;
    loadPool();
  };

  // ---- Nudging the server when a clock runs out ----------------------------

  /** Ms until the deadline by the server's clock. Null with nothing to nudge. */
  const untilDeadline = (): number | null => {
    const room = view.state?.room;
    if (!running || room?.status !== "live" || room.deadlineAt === null) return null;
    const at = Date.parse(room.deadlineAt);
    return Number.isFinite(at) ? at - Date.now() - view.serverOffsetMs : null;
  };

  const planTick = (again = false) => {
    const deadline = view.state?.room.deadlineAt ?? null;
    const left = untilDeadline();
    again &&= left !== null && left <= 0;
    if (left === null) {
      clearTimeout(tickTimer);
      tickFor = null;
      return;
    }
    // The same deadline keeps its timer, so a read does not put the nudge off.
    if (!again && deadline === tickFor) return;
    clearTimeout(tickTimer);
    tickFor = deadline;
    const wait = again ? 2000 + Math.random() * 1000 : Math.max(0, left) + Math.random() * TICK_SPREAD_MS;
    tickTimer = setTimeout(
      () => void tick(),
      Math.min(MAX_TIMEOUT_MS, Math.max(wait, tickNotBefore - Date.now())),
    );
  };

  const tick = async () => {
    const left = untilDeadline();
    if (left === null || ticking) return;
    if (left > 0) {
      // The clock correction moved, or the wait was cut short.
      tickFor = null;
      return planTick();
    }
    ticking = true;
    const heldBefore = version();
    const answer = await api.post<TickAnswer>("/tick");
    ticking = false;
    tickFor = null;
    if (!running) return;
    if (!answer.ok) {
      if (endFor(answer)) return;
      const limited = answer.code === "rate_limited";
      tickFailures = limited ? 0 : tickFailures + 1;
      if (limited || tickFailures >= TICK_FAILURES) tickNotBefore = Date.now() + TICK_LIMITED_MS;
      return planTick(true);
    }
    tickFailures = 0;
    const { outcome, picksMade, dueAt } = answer.data;
    if (outcome === "stuck") tickNotBefore = Date.now() + TICK_LIMITED_MS;
    // The answer says the room moved. With a live channel the events say how.
    const moved =
      picksMade > 0 ||
      outcome === "complete" ||
      outcome === "not_live" ||
      (outcome === "waiting" && !sameTime(dueAt, view.state?.room.deadlineAt ?? null));
    // Every pick is at least one version. Its event often beats this answer, so the
    // count starts from what was held when the server was asked.
    if (moved) readUnlessReached(heldBefore + Math.max(1, picksMade));
    planTick(true);
  };

  const tickIfDue = () => {
    const left = untilDeadline();
    if (left === null || left > 0 || Date.now() < tickNotBefore) return;
    clearTimeout(tickTimer);
    tickFor = view.state?.room.deadlineAt ?? null;
    void tick();
  };

  // ---- The page itself -----------------------------------------------------

  const onVisible = () => {
    if (!running) return;
    // Polling slows down in a hidden tab, so its timer starts over either way.
    if (pollTimer !== undefined) poll();
    if (hidden() || !view.state) return;
    // An outage may have ended while the tab was away. A told wait still holds.
    if (tickFailures >= TICK_FAILURES) tickNotBefore = 0;
    tickFailures = 0;
    channel?.wake();
    readSoon();
    tickIfDue();
  };
  const onOnline = () => {
    if (!running) return;
    readFailures = 0;
    showConnection();
    if (!view.state) return;
    channel?.wake();
    readSoon();
  };

  const readNow = async () => {
    // A read already running may have started before the change it is for.
    if (reading) await reading;
    if (running) await read();
  };

  const editMe = (edit: Partial<HeldMe>) => {
    if (view.state) set({ state: { ...view.state, me: { ...view.state.me, ...edit } } });
  };

  return {
    getView: () => view,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start() {
      if (running) return;
      running = true;
      document.addEventListener("visibilitychange", onVisible);
      window.addEventListener("online", onOnline);
      window.addEventListener("offline", showConnection);
      beat();
      void read();
    },
    stop() {
      running = false;
      stopTimers();
      leaveChannel();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", showConnection);
    },
    retry() {
      if (view.phase !== "failed") return readSoon();
      readFailures = 0;
      set({ phase: "loading", problem: null });
      void read();
    },
    retryPool() {
      poolFailures = 0;
      set({ poolFailed: false });
      retryPool();
    },
    async caughtUp(change) {
      const until = Date.now() + CATCH_UP_MS;
      // With a live channel the event is on its way and says more than a read.
      while (running && channelUp && version() < change.version && Date.now() < until) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      if (!running || version() >= change.version) return;
      wantedVersion = Math.max(wantedVersion, change.version);
      await readNow();
    },
    noteRefusal(refusal) {
      if (endFor(refusal)) return;
      if (refusal.room && refusal.room.version > version()) readUnlessReached(refusal.room.version);
    },
    readNow,
    editView(edit) {
      if (!view.view) return;
      viewEdits += 1;
      set({ view: edit(view.view) });
    },
    holdView() {
      viewSaves += 1;
      viewEdits += 1;
      return () => {
        viewSaves -= 1;
        viewEdits += 1;
      };
    },
    addSentLine(line) {
      if (view.state) set({ state: addChatLine(view.state, line) });
    },
    editMe,
    ownMessageIds,
  };
}
