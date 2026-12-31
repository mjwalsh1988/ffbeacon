/**
 * The Decisions page's derived sync, started once per view.
 *
 * `includeManagerLedger: false`: the page computes the ledger inside its own
 * Suspense boundary, so running it here would do the same season of reads twice.
 *
 * `movesStored` says whether the league's newest transactions and draft picks
 * are stored, which is what the ledger grades from. A caller that gets false
 * must not grade: the ledger would store short counts as if they were complete.
 * It never rejects.
 *
 * Only a view that resynced the league waits for the capture. A warm view is
 * answered at once from the capture record the page has already read, and never
 * waits for the pass.
 */

import { captureIsOwed, pulseLeagueDerived, readCaptureState } from "@/lib/league-pulse";

type ServiceClient = Parameters<typeof pulseLeagueDerived>[0];

/** The longest a reader waits for the capture before seeing what is stored. */
export const CAPTURE_WAIT_MS = 20_000;

/** The two columns of the capture record that say whether the moves came in. */
export type CaptureOutcome = { capture_error?: string | null; frozen_at: string | null };

/**
 * Whether the last capture failed on the transactions or the draft picks. The
 * other stages (the scores, the schedule before a draft, a bracket) do not count.
 */
function movesFailed(record: CaptureOutcome): boolean {
  return (
    !record.frozen_at &&
    /^incomplete:.*\b(transactions|draftSelections)\b/.test(record.capture_error ?? "")
  );
}

/**
 * What the league's own capture record says: false when the last capture failed
 * on the moves, or is still owed. A record that cannot be read says nothing, so
 * it does not stop the grading.
 */
export async function newestMovesAreStored(
  supabase: ServiceClient,
  leagueRowId: string,
): Promise<boolean> {
  const record = await readCaptureState(supabase, leagueRowId);
  if (!record) return true;
  return !movesFailed(record) && !captureIsOwed(record);
}

/** Whether a capture has landed in full since the league's last sync. */
async function captureHasLanded(supabase: ServiceClient, leagueRowId: string): Promise<boolean> {
  const record = await readCaptureState(supabase, leagueRowId);
  if (!record) return false;
  if (record.frozen_at) return true;
  return (
    record.capture_completed_at !== null &&
    record.last_pulsed_at !== null &&
    Date.parse(record.capture_completed_at) >= Date.parse(record.last_pulsed_at)
  );
}

export function startLedgerDerivedPass(
  supabase: ServiceClient,
  leagueRowId: string,
  /** `capture` is the league row the page read before this pass started. */
  { resynced, capture }: { resynced: boolean; capture: CaptureOutcome },
): { movesStored: Promise<boolean>; done: Promise<unknown> } {
  const options = { resynced, includePositionalWar: false, includeManagerLedger: false };

  if (!resynced) {
    const done = pulseLeagueDerived(supabase, leagueRowId, options);
    // The page awaits `done` later, in its own boundary. A failure before then
    // must not count as unhandled.
    done.catch(() => undefined);
    return { movesStored: Promise.resolve(!movesFailed(capture)), done };
  }

  let settle!: (stored: boolean | Promise<boolean>) => void;
  const movesStored = new Promise<boolean>((resolve) => {
    settle = resolve;
  });
  // A pass that pulled nothing, or one this view only joined, gives no answer of
  // its own, so the record decides.
  const askRecord = () => settle(newestMovesAreStored(supabase, leagueRowId));

  const done = pulseLeagueDerived(supabase, leagueRowId, {
    ...options,
    onCaptured: (moves) => (moves === "not_pulled" ? askRecord() : settle(moves === "ok")),
  });
  done.then(askRecord, () => settle(false));

  // Out of time: the capture is still running, unless this view joined a pass
  // whose capture has landed and is only waiting on the rest of it. A capture
  // that is still running has no completed stamp newer than the sync.
  const timer = setTimeout(
    () => settle(captureHasLanded(supabase, leagueRowId)),
    CAPTURE_WAIT_MS,
  );
  const stopTimer = () => clearTimeout(timer);
  movesStored.then(stopTimer, stopTimer);

  return { movesStored, done };
}
