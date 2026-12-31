"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Info, RefreshCw } from "lucide-react";
import { formatEastern } from "@/lib/datetime";
import { BULK_SYNC_MAX_LEAGUES, type BulkSyncState } from "@/lib/league-bulk-sync-types";
import { ProgressBar } from "@/components/manager-pulse/progress-bar";
import { ElapsedClock } from "@/components/manager-pulse/elapsed-clock";

/**
 * Sync all, on My Sleeper Leagues only.
 *
 * The per-row Sync button (components/league-sync-button.tsx) does one league and
 * makes the reader wait. That is right for the public tool, where a visitor is
 * looking at one league they care about. It is wrong for a dashboard where
 * somebody has fourteen leagues and wants all of them current, so this queues
 * them all in one press.
 *
 * WHAT PRESSING IT ACTUALLY DOES
 *   One POST that writes a row per league and returns. Nothing syncs in this
 *   browser and nothing depends on it staying open. That is the fact the notice
 *   leads with, because "you can leave" is only worth saying if it is true, and
 *   readers who have used a progress bar that dies on navigation will assume it
 *   is not.
 *
 * WHAT IT ANNOUNCES, AND WHAT IT DOES NOT
 *   Three announcements: it started, it finished, it failed to start. The
 *   progress line updates on a poll, and routing every poll through a live region
 *   would talk over the reader every few seconds to tell them a number moved by
 *   one. So the counts live in the notice, readable whenever the reader wants
 *   them, and the live region carries only the transitions worth interrupting for.
 *
 * The button uses aria-disabled rather than the disabled attribute, so a reader
 * can still reach it and hear why it is unavailable. That is the same reasoning,
 * and the same choice, as the per-row button.
 */

/**
 * How often to ask the server how far the queue got, while one is running,
 * when the caller does not pass its own `pollIntervalMs`.
 */
const DEFAULT_POLL_INTERVAL_MS = 2_000;

/**
 * Floor between page refreshes while a batch runs.
 *
 * Standings come from the server render, so seeing a league fill in means asking
 * for a new one. Each one is a full page render with its database reads, so
 * refreshing on every completed job would be a lot of work to watch a list
 * update. Once every half minute keeps it moving without that.
 */
const REFRESH_FLOOR_MS = 30_000;

type Notice = {
  tone: "info" | "success" | "warning" | "error";
  title: string;
  body: string;
};

export function LeagueSyncAll({
  initialState,
  leagueCount,
  onStateChange,
  pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
}: {
  initialState: BulkSyncState;
  /** Leagues on the page right now, for the button's accessible name. */
  leagueCount: number;
  /** Lets the surrounding list mark its rows queued the moment this returns. */
  onStateChange?: (state: BulkSyncState) => void;
  /** How often to poll while a batch runs. Defaults to 2000ms. */
  pollIntervalMs?: number;
}) {
  const router = useRouter();
  const [state, setState] = useState<BulkSyncState>(initialState);
  const [submitting, setSubmitting] = useState(false);
  // Leagues past the most one press queues. Worked out from the list on the page,
  // so it survives a reload; the server's own count is used right after a press.
  const leftOut = Math.max(0, leagueCount - BULK_SYNC_MAX_LEAGUES);
  const [notice, setNotice] = useState<Notice | null>(() =>
    initialState.active ? inProgressNotice(initialState, leftOut) : null,
  );
  const [announcement, setAnnouncement] = useState("");
  const noticeId = useId();
  const lastRefreshRef = useRef(0);
  const onStateChangeRef = useRef(onStateChange);
  onStateChangeRef.current = onStateChange;

  const publish = useCallback((next: BulkSyncState) => {
    setState(next);
    onStateChangeRef.current?.(next);
  }, []);

  // Poll only while something is queued. A page with nothing running ticks
  // nothing and makes no requests.
  useEffect(() => {
    if (!state.active) return;
    let canceled = false;

    const tick = async () => {
      try {
        const res = await fetch("/api/leagues/bulk-sync", {
          headers: { "x-requested-with": "ff-beacon" },
        });
        if (!res.ok) return;
        const body = (await res.json()) as { state?: BulkSyncState };
        if (canceled || !body.state) return;
        const next = body.state;
        publish(next);

        if (!next.active) {
          // Finished. Pull the render that has the new standings in it.
          lastRefreshRef.current = Date.now();
          router.refresh();
          setNotice(completedNotice(next, leftOut));
          setAnnouncement(completedAnnouncement(next, leftOut));
          return;
        }
        setNotice(inProgressNotice(next, leftOut));
        if (Date.now() - lastRefreshRef.current >= REFRESH_FLOOR_MS) {
          lastRefreshRef.current = Date.now();
          router.refresh();
        }
      } catch {
        // A dropped poll is not worth telling anyone about. The queue is on the
        // server and the next tick asks again.
      }
    };

    const id = setInterval(tick, pollIntervalMs);
    return () => {
      canceled = true;
      clearInterval(id);
    };
  }, [state.active, publish, router, pollIntervalMs, leftOut]);

  const start = async () => {
    if (submitting || state.active || !state.canStart) return;
    setSubmitting(true);
    setNotice(null);
    try {
      const res = await fetch("/api/leagues/bulk-sync", {
        method: "POST",
        headers: { "x-requested-with": "ff-beacon" },
      });
      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        queued?: number;
        leftOut?: number;
        state?: BulkSyncState;
      };

      if (body.state) publish(body.state);
      // Queued, but the server could not read the batch back. Start polling
      // anyway; the first good answer replaces these figures.
      else if (res.ok) {
        const count = body.queued ?? leagueCount;
        publish({
          ...state,
          active: true,
          total: count,
          pending: count,
          processing: 0,
          done: 0,
          failed: 0,
          requestedAt: null,
          canStart: false,
          jobStatuses: {},
        });
      }

      if (!res.ok) {
        setNotice({
          tone: res.status === 429 ? "warning" : "error",
          title: res.status === 429 ? "Not yet" : "That did not start",
          body:
            res.status === 429 && body.state?.nextAllowedAt
              ? `Sync all runs once every 12 hours. Yours is available again at ${formatEastern(body.state.nextAllowedAt)}.`
              : (body.error ??
                "We could not start that sync. Try again in a moment."),
        });
        setAnnouncement(
          body.error ?? "Sync all could not start. Try again in a moment.",
        );
        return;
      }

      const queued = body.queued ?? leagueCount;
      const notQueued = body.leftOut ?? leftOut;
      setNotice(inProgressNotice(body.state ?? state, notQueued, queued));
      setAnnouncement(
        `${queued} ${queued === 1 ? "league is" : "leagues are"} queued. They sync a few at a time and you do not need to stay on this page.${leftOutNote(notQueued)}`,
      );
      // The rows still say "Not yet synced" until the server render catches up,
      // so ask for one now rather than waiting out the first poll.
      lastRefreshRef.current = Date.now();
      router.refresh();
    } catch {
      setNotice({
        tone: "error",
        title: "That did not start",
        body: "The request did not go through. Check your connection and try again.",
      });
      setAnnouncement("Sync all could not start. Check your connection.");
    } finally {
      setSubmitting(false);
    }
  };

  const busy = submitting || state.active;
  const canPress = !busy && state.canStart;

  const label = submitting
    ? "Starting"
    : state.active
      ? `Syncing ${state.done + state.failed} of ${state.total}`
      : "Sync all leagues";

  const reason = state.active
    ? `Syncing your leagues. ${state.done + state.failed} of ${state.total} done so far.`
    : !state.canStart && state.nextAllowedAt
      ? `Not available yet. The next one is at ${formatEastern(state.nextAllowedAt)}.`
      : null;

  const ariaLabel = canPress
    ? leftOut > 0
      ? `Sync all leagues. Queues ${BULK_SYNC_MAX_LEAGUES} of your ${leagueCount}. Runs once every 12 hours.`
      : `Sync all leagues. ${leagueCount === 1 ? "Queues your 1 league" : `Queues all ${leagueCount}`}. Runs once every 12 hours.`
    : submitting
      ? "Starting your sync."
      : (reason ?? "Sync all leagues. Currently unavailable.");

  // The cooldown line is the only state with nothing else to say, so it stands in
  // for the notice rather than sitting under it as a second box.
  const cooldownLine =
    !state.active && !state.canStart && state.nextAllowedAt
      ? `Available again at ${formatEastern(state.nextAllowedAt)}.`
      : null;

  return (
    <div className="ss-rule-section mb-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <RefreshCw
            aria-hidden="true"
            className={`h-4 w-4 shrink-0 ${busy ? "animate-spin motion-reduce:animate-none" : ""}`}
          />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">Sync all leagues</p>
            <p className="text-xs text-ink-muted">
              {state.active
                ? `${state.done + state.failed} of ${state.total} done.`
                : (cooldownLine ??
                  (leftOut > 0
                    ? `Queues ${BULK_SYNC_MAX_LEAGUES} of your ${leagueCount} leagues at once. Once every 12 hours.`
                    : `Queues all ${leagueCount} ${leagueCount === 1 ? "league" : "leagues"} at once. Once every 12 hours.`))}
            </p>
          </div>
        </div>
        <button
          type="button"
          aria-disabled={!canPress}
          aria-label={ariaLabel}
          aria-describedby={notice ? noticeId : undefined}
          onClick={start}
          className={`ss-btn ss-btn-sm shrink-0 ${
            canPress || busy ? "ss-btn-violet" : "ss-btn-outline border-dashed text-ink-subtle"
          }`}
        >
          <RefreshCw
            aria-hidden="true"
            className={`h-3.5 w-3.5 shrink-0 ${busy ? "animate-spin motion-reduce:animate-none" : ""}`}
          />
          {label}
        </button>
      </div>

      {notice && (
        <NoticeBox id={noticeId} notice={notice} state={state} />
      )}

      {/* Start, finish, and failure only. Progress is in the notice above, where
          it can be read on demand instead of announced on a timer. */}
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}

/* ---------- Notice ---------- */

const TONE = {
  info: {
    box: "border-l border-line-soft",
    icon: "text-ink",
    Icon: Info,
  },
  success: {
    box: "border-l border-line-soft",
    icon: "text-ink",
    Icon: CheckCircle2,
  },
  warning: {
    box: "border-l-[3px] border-line",
    icon: "text-ink",
    Icon: AlertTriangle,
  },
  error: {
    box: "border-l-[3px] border-signal-danger",
    icon: "text-signal-danger",
    Icon: AlertTriangle,
  },
} as const;

/**
 * A titled box with an icon that says what it is.
 *
 * A plain region, not a live one: the live announcements are made by the caller
 * at the three moments worth interrupting for. Giving this box its own live
 * region would repeat them, and would also read the progress line aloud on every
 * poll.
 */
function NoticeBox({
  id,
  notice,
  state,
}: {
  id: string;
  notice: Notice;
  state: BulkSyncState;
}) {
  const tone = TONE[notice.tone];
  const Icon = tone.Icon;
  const showProgress = state.total > 0 && (state.active || state.done > 0);

  return (
    <div
      id={id}
      role="region"
      aria-label={notice.title}
      className={`mt-3 flex items-start gap-3 py-1 pl-3 ${tone.box}`}
    >
      <span aria-hidden="true" className={`mt-0.5 shrink-0 ${tone.icon}`}>
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-ink">{notice.title}</p>
        <p className="mt-1 text-xs leading-relaxed text-ink-muted">
          {notice.body}
        </p>
        {showProgress && (
          <div className="mt-2">
            <ProgressBar
              id={`${id}-bar`}
              done={state.done}
              failed={state.failed}
              total={state.total > 0 ? state.total : null}
              processing={state.processing}
              ariaLabelledBy={`${id}-count`}
            />
            <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2 font-mono text-xs tabular-nums text-ink-muted">
              <span id={`${id}-count`}>
                {state.done} of {state.total} synced
                {state.failed > 0 ? `, ${state.failed} failed` : ""}
              </span>
              {state.active && state.requestedAt ? (
                <ElapsedClock requestedAt={state.requestedAt} running={state.active} />
              ) : null}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- Copy ---------- */

/** Said wherever a batch is described, when the list was longer than one press takes. */
function leftOutNote(leftOut: number): string {
  if (leftOut <= 0) return "";
  return ` One press queues at most ${BULK_SYNC_MAX_LEAGUES} leagues, so ${leftOut} ${leftOut === 1 ? "was" : "were"} left out. Open a league and press Refresh from Sleeper to sync it by itself.`;
}

/**
 * The worker takes four or five leagues a minute (see MAX_JOBS_PER_RUN in
 * lib/league-bulk-sync.ts). Rather than quote a number that pretends to a
 * precision we do not have, say "a minute or two" for a normal list and "a few
 * minutes" once the list is long enough that a minute or two would be a lie.
 */
function inProgressNotice(
  state: BulkSyncState,
  leftOut: number,
  queuedOverride?: number,
): Notice {
  const n = queuedOverride ?? state.total;
  const howLong =
    n > 8 ? "expect a few minutes" : "most lists finish in a minute or two";
  return {
    tone: "info",
    title: "Syncing is under way",
    body: `${n} ${n === 1 ? "league is" : "leagues are"} in the queue. They sync a few at a time so we do not flood Sleeper, so ${howLong}. You can leave this page: the queue keeps running without you, and your standings will be here when you come back.${leftOutNote(leftOut)}`,
  };
}

function completedNotice(state: BulkSyncState, leftOut: number): Notice {
  if (state.failed > 0) {
    return {
      tone: "warning",
      title: "Synced, with some left over",
      body: `${state.done} of ${state.total} finished. ${state.failed} did not, usually because Sleeper was slow to answer. Press Sync on those rows to try them again.${leftOutNote(leftOut)}`,
    };
  }
  return {
    tone: "success",
    title: leftOut > 0 ? "The queued leagues are synced" : "Your leagues are synced",
    body:
      leftOut > 0
        ? `All ${state.total} in the queue finished.${leftOutNote(leftOut)}`
        : `All ${state.total} finished. Your leagues are up to date.`,
  };
}

function completedAnnouncement(state: BulkSyncState, leftOut: number): string {
  const result =
    state.failed > 0
      ? `Syncing finished. ${state.done} of ${state.total} leagues synced, ${state.failed} did not. Use the Sync button on those rows to try again.`
      : `Syncing finished. All ${state.total} ${leftOut > 0 ? "queued leagues" : "leagues"} are up to date. The list has been refreshed.`;
  return result + leftOutNote(leftOut);
}
