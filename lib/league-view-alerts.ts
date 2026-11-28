/**
 * Counting league page refusals, and deciding when they are worth an email.
 *
 * WHY
 *   lib/league-view-gate.ts refuses a reader when a cap is spent, and until now
 *   nothing wrote that down. A crawl that sat on a cap all day left no trace
 *   the owner could act on. recordLeagueViewRefusal adds one to an hourly
 *   counter (migration 0381), and the league-view-alerts cron reads those
 *   counters every 15 minutes and emails when one cap passes the threshold set
 *   at /admin/system/league-view-alerts.
 *
 * COUNTERS, NOT A LOG
 *   One row per (hour, reason, audience, league), incremented in place. The
 *   database function folds made-up or overflow league ids into one 'other'
 *   row, so a refusal can never cost more than an increment.
 *
 * THE LAST 60 MINUTES, FROM CLOCK-HOUR ROWS
 *   The rows are keyed by clock hour, and the job runs at any quarter hour. So
 *   the last 60 minutes is the whole of the current hour's rows plus the share
 *   of the previous hour's rows that falls inside the window, assuming those
 *   refusals were spread evenly over that hour. The same estimate a sliding
 *   window rate limiter makes. It is exact on the hour and within a few
 *   refusals otherwise, which is enough for a threshold.
 *
 * Everything below the recorder is pure, so the decision is tested without a
 * database.
 */

import {
  ANON_PER_IP_MAX,
  ANON_PER_LEAGUE_MAX,
  ANON_SITE_MAX,
  LEAGUE_VIEW_WINDOW_SECONDS,
  MEMBER_MAX,
  MEMBER_SITE_MAX,
  type LeagueViewRefusalReason,
} from "@/lib/league-view-gate";

/** How long the counter update may take before the page stops waiting. */
const RECORD_TIMEOUT_MS = 1_500;

/** The league id is reader input. This bounds the request body, nothing more. */
const LEAGUE_ID_MAX_CHARS = 64;

export type LeagueViewAudience = "anonymous" | "member";

/** How often one server instance may write its buffered refusals. */
const FLUSH_INTERVAL_MS = 5_000;
/** Distinct cap, audience and league keys held before the oldest is folded away. */
const MAX_BUFFERED_KEYS = 200;

type BufferedRefusal = {
  reason: Exclude<LeagueViewRefusalReason, "unavailable" | "suspended">;
  audience: LeagueViewAudience;
  sleeperLeagueId: string;
  count: number;
};

const buffered = new Map<string, BufferedRefusal>();
let lastFlushAt = 0;

/**
 * Count one refusal for this cap, audience and league.
 *
 * BUFFERED, NOT ONE WRITE PER REFUSAL. A crawl refuses hundreds of requests a
 * second, and every one of them landing an update on the same counter row is
 * the write pattern that took the database down on 2026-11-27. Refusals are
 * added up in this instance's memory and written at most once every
 * FLUSH_INTERVAL_MS, one call per key carrying its count. The first refusal
 * after a quiet spell is written at once, so a trickle is counted as it
 * happens. What is still in memory when an instance is recycled is lost, which
 * is a few seconds of an alert counter and never a reader's data.
 *
 * Never throws and never waits longer than RECORD_TIMEOUT_MS: the reader has
 * already been refused, and a counter that fails must not turn that short page
 * into an error or a hang. Plain fetch with a deadline for the same reason the
 * gate uses one (the shared Supabase client has none).
 *
 * Does nothing for "unavailable". That verdict means the database did not
 * answer, so there is nowhere to write and no cap was hit. Does nothing for
 * "suspended" either: that is an admin's decision about one account, not a cap.
 */
export async function recordLeagueViewRefusal(args: {
  reason: LeagueViewRefusalReason;
  sleeperLeagueId: string;
  signedIn: boolean;
}): Promise<void> {
  if (args.reason === "unavailable" || args.reason === "suspended") return;
  try {
    const audience: LeagueViewAudience = args.signedIn ? "member" : "anonymous";
    const sleeperLeagueId = String(args.sleeperLeagueId ?? "").slice(0, LEAGUE_ID_MAX_CHARS);
    const key = `${args.reason}:${audience}:${sleeperLeagueId}`;
    const held = buffered.get(key);
    if (held) {
      held.count += 1;
    } else {
      if (buffered.size >= MAX_BUFFERED_KEYS) {
        // A crawl walking league ids. Keep the count, drop the league.
        const otherKey = `${args.reason}:${audience}:${OTHER_LEAGUES_ID}`;
        const other = buffered.get(otherKey);
        if (other) other.count += 1;
        else {
          buffered.set(otherKey, {
            reason: args.reason,
            audience,
            sleeperLeagueId: OTHER_LEAGUES_ID,
            count: 1,
          });
        }
      } else {
        buffered.set(key, { reason: args.reason, audience, sleeperLeagueId, count: 1 });
      }
    }

    const now = Date.now();
    if (now - lastFlushAt < FLUSH_INTERVAL_MS) return;
    lastFlushAt = now;
    await flushLeagueViewRefusals();
  } catch (err) {
    console.warn(
      "[league-view-alerts] refusal not counted:",
      err instanceof Error ? err.message : String(err),
    );
  }
}

/** Write everything buffered, one call per key. Never throws. Exported for tests. */
export async function flushLeagueViewRefusals(): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  const batch = [...buffered.values()];
  buffered.clear();
  if (!url || !secret || batch.length === 0) return;
  await Promise.all(
    batch.map(async (entry) => {
      try {
        const response = await fetch(`${url}/rest/v1/rpc/record_league_view_refusal`, {
          method: "POST",
          headers: {
            apikey: secret,
            authorization: `Bearer ${secret}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            p_reason: entry.reason,
            p_audience: entry.audience,
            p_sleeper_league_id: entry.sleeperLeagueId,
            p_count: entry.count,
          }),
          cache: "no-store",
          signal: AbortSignal.timeout(RECORD_TIMEOUT_MS),
        });
        if (!response.ok) {
          console.warn(`[league-view-alerts] refusal counter answered ${response.status}`);
        }
      } catch (err) {
        console.warn(
          "[league-view-alerts] refusals not counted:",
          err instanceof Error ? err.message : String(err),
        );
      }
    }),
  );
}

/** Test seam: forget what is buffered and when the last write happened. */
export function resetLeagueViewRefusalBuffer(): void {
  buffered.clear();
  lastFlushAt = 0;
}

/* ---------------------------------------------------------------------------
 * Pure: naming a cap
 * ------------------------------------------------------------------------- */

/** The league id the database stores for refusals it does not track one by one. */
export const OTHER_LEAGUES_ID = "other";

/** One cap as the alert tracks it: the refusal reason plus who was refused. */
export function capKeyOf(reason: string, audience: string): string {
  return `${reason}:${audience}`;
}

function windowText(): string {
  const s = LEAGUE_VIEW_WINDOW_SECONDS;
  if (s % 60 !== 0) return `${s} seconds`;
  const minutes = s / 60;
  return minutes === 1 ? "minute" : `${minutes} minutes`;
}

export type CapDescription = {
  /** The cap in words a non-developer follows. */
  label: string;
  /** "Signed-in" or "Signed-out". */
  traffic: string;
  /** The limit as a sentence fragment, or null for a cap this file does not know. */
  limit: string | null;
};

/** Describe a cap and its current limit, read from the gate's own constants. */
export function describeCap(reason: string, audience: string): CapDescription {
  const traffic = audience === "member" ? "Signed-in" : "Signed-out";
  const every = `every ${windowText()}`;
  switch (capKeyOf(reason, audience)) {
    case "address:anonymous":
      return {
        label: "Signed-out readers, per-address cap",
        traffic,
        limit: `${ANON_PER_IP_MAX} league page loads from one address ${every}`,
      };
    case "league:anonymous":
      return {
        label: "Signed-out readers, per-league cap",
        traffic,
        limit: `${ANON_PER_LEAGUE_MAX} signed-out loads of any one league ${every}`,
      };
    case "site:anonymous":
      return {
        label: "Signed-out readers, site-wide cap",
        traffic,
        limit: `${ANON_SITE_MAX} signed-out league page loads across the whole site ${every}`,
      };
    case "member:member":
      return {
        label: "Signed-in members, per-account cap",
        traffic,
        limit: `${MEMBER_MAX} league page loads from one account ${every}`,
      };
    case "site:member":
      return {
        label: "Signed-in members, site-wide cap",
        traffic,
        limit: `${MEMBER_SITE_MAX} league page loads across all signed-in members ${every}`,
      };
    default:
      return {
        label: `${traffic} readers, ${reason} cap`,
        traffic,
        limit: null,
      };
  }
}

/* ---------------------------------------------------------------------------
 * Pure: the last 60 minutes
 * ------------------------------------------------------------------------- */

const HOUR_MS = 3_600_000;

/** One counter row, as the table stores it. */
export type RefusalCounterRow = {
  hour_bucket: string;
  reason: string;
  audience: string;
  sleeper_league_id: string;
  refusal_count: number;
};

export type CapRefusalSummary = {
  capKey: string;
  reason: string;
  audience: string;
  /** Refusals in the last 60 minutes, rounded. */
  refusals: number;
  /** Every league with a refusal that rounds to one or more, most refused first. */
  leagues: Array<{ sleeperLeagueId: string; refusals: number }>;
};

/** The start of the oldest clock hour that can overlap the last 60 minutes. */
export function refusalWindowStartMs(nowMs: number): number {
  return Math.floor(nowMs / HOUR_MS) * HOUR_MS - HOUR_MS;
}

/**
 * The share of one hour's rows that counts toward the last 60 minutes.
 *
 * The current hour counts in full, because all of it is inside the window. The
 * previous hour counts for the part of it the window still reaches. Anything
 * older, or stamped in the future, counts for nothing.
 */
export function bucketShare(bucketStartMs: number, nowMs: number): number {
  if (!Number.isFinite(bucketStartMs) || bucketStartMs > nowMs) return 0;
  const bucketEndMs = Math.min(bucketStartMs + HOUR_MS, nowMs);
  const elapsedMs = bucketEndMs - bucketStartMs;
  if (elapsedMs <= 0) return 0;
  const overlapMs = bucketEndMs - Math.max(bucketStartMs, nowMs - HOUR_MS);
  if (overlapMs <= 0) return 0;
  return Math.min(1, overlapMs / elapsedMs);
}

/** Total the counter rows per cap for the 60 minutes ending at `nowMs`. */
export function summarizeRefusals(rows: RefusalCounterRow[], nowMs: number): CapRefusalSummary[] {
  const byCap = new Map<
    string,
    { reason: string; audience: string; total: number; leagues: Map<string, number> }
  >();
  for (const row of rows) {
    const share = bucketShare(new Date(row.hour_bucket).getTime(), nowMs);
    const count = Number(row.refusal_count);
    if (share <= 0 || !Number.isFinite(count) || count <= 0) continue;
    const weighted = count * share;
    const key = capKeyOf(row.reason, row.audience);
    const cap = byCap.get(key) ?? {
      reason: row.reason,
      audience: row.audience,
      total: 0,
      leagues: new Map<string, number>(),
    };
    cap.total += weighted;
    cap.leagues.set(row.sleeper_league_id, (cap.leagues.get(row.sleeper_league_id) ?? 0) + weighted);
    byCap.set(key, cap);
  }

  return [...byCap.entries()]
    .map(([capKey, cap]) => ({
      capKey,
      reason: cap.reason,
      audience: cap.audience,
      refusals: Math.round(cap.total),
      leagues: [...cap.leagues.entries()]
        .map(([sleeperLeagueId, n]) => ({ sleeperLeagueId, refusals: Math.round(n) }))
        .filter((league) => league.refusals > 0)
        .sort(
          (a, b) => b.refusals - a.refusals || a.sleeperLeagueId.localeCompare(b.sleeperLeagueId),
        ),
    }))
    .sort((a, b) => b.refusals - a.refusals || a.capKey.localeCompare(b.capKey));
}

/* ---------------------------------------------------------------------------
 * Pure: the decision
 * ------------------------------------------------------------------------- */

export type LeagueViewAlertDecision = { send: true } | { send: false; reason: string };

/**
 * Whether one cap alerts now.
 *
 * At or above the threshold alerts. An alert already sent for the same cap
 * inside the cooldown holds the next one back, and a cap still over the
 * threshold when the cooldown ends alerts again, which is the point of a
 * cooldown over a one-time flag.
 */
export function decideLeagueViewAlert(args: {
  refusals: number;
  threshold: number;
  cooldownHours: number;
  /** When the last alert for this cap went out, or null if none ever did. */
  lastSentAtMs: number | null;
  nowMs: number;
}): LeagueViewAlertDecision {
  if (args.refusals < args.threshold) return { send: false, reason: "below the threshold" };
  if (
    args.lastSentAtMs !== null &&
    Number.isFinite(args.lastSentAtMs) &&
    args.nowMs - args.lastSentAtMs < args.cooldownHours * HOUR_MS
  ) {
    return { send: false, reason: "already alerted inside the cooldown" };
  }
  return { send: true };
}
