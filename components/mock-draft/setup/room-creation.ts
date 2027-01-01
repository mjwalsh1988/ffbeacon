/**
 * Where the making of a new room has got to, from "Create the room" until its lobby
 * is on screen. The form writes it and the mock draft layout draws it, so it lives
 * outside both pages.
 *
 * A step is only ever one the browser can see happen. There is no timer that moves
 * the bar. Also owns the session note that a room was asked for, so that a reload
 * of the form can warn before a second one is made. Safe in the browser only.
 */

export type CreationStep = "create" | "order" | "open" | "lobby";

export const STEP_WORDS: Record<CreationStep, string> = {
  create: "Creating your room and its teams",
  order: "Saving your list order",
  open: "Opening your room",
  lobby: "Loading the lobby",
};

/** The heading of the room page while it reads the room (room/room-notices.tsx). */
export const ROOM_LOADING_HEADING = "Loading the room";

/** A quicker answer than this shows no loading page. The button already says it is working. */
export const SHOW_AFTER_MS = 1000;
/** A room that is made but has not opened by now gets a way out. */
export const SLOW_AFTER_MS = 30_000;
/** This long on one step, and the page says it is still working. */
export const LONG_AFTER_MS = 10_000;
/** How long a reloaded form warns that a room may already have been made. */
export const NOTE_FRESH_MS = 120_000;
const NOTE_KEY = "ffb-mock-draft-creating";

export interface CreationFailure {
  /** "refused": nothing was made. "slow": made, but not open yet. */
  kind: "refused" | "slow";
  message: string;
  /** The server's code for a refusal. */
  code?: string;
}

export interface CreationState {
  phase: "idle" | "working" | "failed";
  /** True once the loading page is up. */
  shown: boolean;
  steps: readonly CreationStep[];
  step: CreationStep;
  code: string | null;
  /** The room was made, but its list order was not saved. */
  orderFailed: boolean;
  failure: CreationFailure | null;
}

const IDLE: CreationState = { phase: "idle", shown: false, steps: [], step: "create", code: null, orderFailed: false, failure: null };

let state = IDLE;
let run = 0;
let showTimer: ReturnType<typeof setTimeout> | undefined;
let slowTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(next: CreationState) {
  state = next;
  for (const listener of listeners) listener();
}

function stopTimers() {
  clearTimeout(showTimer);
  clearTimeout(slowTimer);
  slowTimer = undefined;
}

export const readCreation = (): CreationState => state;
/** The number of the try now running. */
export const readRun = (): number => run;
export const readCreationOnServer = (): CreationState => IDLE;

export function watchCreation(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Returns the number this try is known by, so an older one cannot move it. */
export function beginCreation(savesOrder: boolean): number {
  const shown = state.shown;
  stopTimers();
  run += 1;
  const steps: CreationStep[] = ["create", ...(savesOrder ? (["order"] as const) : []), "open", "lobby"];
  set({ ...IDLE, phase: "working", shown, steps, step: "create" });
  if (!shown) showTimer = setTimeout(() => set({ ...state, shown: true }), SHOW_AFTER_MS);
  return run;
}

export function reachStep(which: number, step: CreationStep, code?: string, orderFailed?: boolean): void {
  if (which !== run || state.phase !== "working") return;
  set({ ...state, step, code: code ?? state.code, orderFailed: orderFailed ?? state.orderFailed });
  if ((step === "open" || step === "lobby") && slowTimer === undefined) {
    slowTimer = setTimeout(
      () =>
        failCreation(which, {
          kind: "slow",
          message: "Your room was created, but it is taking a long time to open.",
        }),
      SLOW_AFTER_MS,
    );
  }
}

/**
 * With no loading page up yet, the form says what went wrong by itself. Signing in
 * is the exception: only the loading page has the link for it.
 */
export function failCreation(which: number, failure: CreationFailure): void {
  if (which !== run || state.phase !== "working") return;
  if (!state.shown && failure.kind !== "slow" && failure.code !== "signed_out") return endCreation(which);
  stopTimers();
  set({ ...state, phase: "failed", shown: true, failure });
}

/** Puts the page back. Leave `which` out to end whatever is running. */
export function endCreation(which: number = run): void {
  if (which !== run) return;
  stopTimers();
  if (state !== IDLE) set(IDLE);
}

/** Session storage can be missing or blocked, and then there is no note. */
function withNotes<T>(act: (notes: Storage) => T): T | null {
  try {
    return act(window.sessionStorage);
  } catch {
    return null;
  }
}

/** Notes that a room was asked for. Returns the note there was before. */
export function noteCreationStarted(): string | null {
  return withNotes((notes) => {
    const before = notes.getItem(NOTE_KEY);
    notes.setItem(NOTE_KEY, String(Date.now()));
    return before;
  });
}

/** Nothing was made this time, so the note goes back to what it was. */
export function putBackCreationNote(before: string | null): void {
  withNotes((notes) => (before === null ? notes.removeItem(NOTE_KEY) : notes.setItem(NOTE_KEY, before)));
}

export function clearCreationNote(): void {
  putBackCreationNote(null);
}

/** True when a room was asked for lately and its page has not been reached. */
export function hasFreshCreationNote(): boolean {
  const at = Number(withNotes((notes) => notes.getItem(NOTE_KEY)) ?? 0);
  return at > 0 && Date.now() - at < NOTE_FRESH_MS;
}
