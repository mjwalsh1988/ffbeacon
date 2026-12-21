import "server-only";

/**
 * The database half of the league view cap alert (migration 0381).
 *
 * All three tables are service-role only, so everything here runs server-side
 * with the admin client: the league-view-alerts cron and the admin page at
 * /admin/system/league-view-alerts. The pure half is lib/league-view-alerts.ts.
 *
 * Nothing here reads a league beyond one name lookup for at most five ids that
 * the alert is about to mention. It never walks leagues.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { JsonColumn } from "@/lib/json-column";
import {
  DEFAULT_LEAGUE_VIEW_ALERT_SETTINGS,
  mergeLeagueViewAlertSettings,
  type LeagueViewAlertSettings,
} from "@/lib/league-view-alert-settings";
import { refusalWindowStartMs, type RefusalCounterRow } from "@/lib/league-view-alerts";

export const LEAGUE_VIEW_ALERT_SETTINGS_ID = "global";

/** Counter rows older than this are deleted on every cron run. */
export const REFUSAL_RETENTION_DAYS = 7;

const PAGE_SIZE = 1_000;

type Admin = SupabaseClient<Database>;

/**
 * The saved settings, or the code defaults.
 *
 * A missing row, an unreadable row and a query error all give the defaults: an
 * alert with default settings is better than no alert.
 */
export async function loadLeagueViewAlertSettings(admin: Admin): Promise<LeagueViewAlertSettings> {
  try {
    const { data, error } = await admin
      .from("league_view_alert_settings")
      .select("settings")
      .eq("id", LEAGUE_VIEW_ALERT_SETTINGS_ID)
      .maybeSingle();
    if (error || !data?.settings) return { ...DEFAULT_LEAGUE_VIEW_ALERT_SETTINGS };
    return mergeLeagueViewAlertSettings(data.settings);
  } catch {
    return { ...DEFAULT_LEAGUE_VIEW_ALERT_SETTINGS };
  }
}

/** Persist a full settings document. Admin server actions only. */
export async function saveLeagueViewAlertSettings(
  admin: Admin,
  settings: LeagueViewAlertSettings,
  userId: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error } = await admin.from("league_view_alert_settings").upsert(
    {
      id: LEAGUE_VIEW_ALERT_SETTINGS_ID,
      settings: settings as unknown as JsonColumn,
      updated_at: new Date().toISOString(),
      updated_by: userId,
    },
    { onConflict: "id" },
  );
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

/**
 * Every counter row from the current clock hour and the one before it.
 *
 * The database function keeps this to about 41 rows per cap per hour, so it is
 * a few hundred rows at most. Paged anyway, on the full primary key, so a
 * surprise never truncates the count the alert is decided on.
 */
export async function loadRecentRefusals(admin: Admin, nowMs: number): Promise<RefusalCounterRow[]> {
  const since = new Date(refusalWindowStartMs(nowMs)).toISOString();
  const rows: RefusalCounterRow[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await admin
      .from("league_view_refusals")
      .select("hour_bucket, reason, audience, sleeper_league_id, refusal_count")
      .gte("hour_bucket", since)
      .order("hour_bucket", { ascending: true })
      .order("reason", { ascending: true })
      .order("audience", { ascending: true })
      .order("sleeper_league_id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`could not read refusal counters: ${error.message}`);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) break;
  }
  return rows;
}

/** When each cap last alerted, in epoch milliseconds, keyed by cap key. */
export async function loadAlertSends(admin: Admin): Promise<Map<string, number>> {
  const { data, error } = await admin
    .from("league_view_alert_sends")
    .select("cap_key, last_sent_at")
    .order("cap_key", { ascending: true })
    .limit(100);
  if (error) throw new Error(`could not read alert sends: ${error.message}`);
  const out = new Map<string, number>();
  for (const row of data ?? []) {
    const ms = new Date(row.last_sent_at).getTime();
    if (Number.isFinite(ms)) out.set(row.cap_key, ms);
  }
  return out;
}

/** Start the cooldown for one cap. Called only after a real send. */
export async function recordAlertSend(
  admin: Admin,
  args: { capKey: string; sentAtMs: number; refusals: number },
): Promise<void> {
  const { error } = await admin.from("league_view_alert_sends").upsert(
    {
      cap_key: args.capKey,
      last_sent_at: new Date(args.sentAtMs).toISOString(),
      last_refusal_count: args.refusals,
    },
    { onConflict: "cap_key" },
  );
  if (error) throw new Error(`could not record the alert send: ${error.message}`);
}

/** Delete counter rows past retention. Returns how many went. */
export async function pruneRefusals(admin: Admin, nowMs: number): Promise<number> {
  const cutoff = new Date(nowMs - REFUSAL_RETENTION_DAYS * 86_400_000).toISOString();
  const { error, count } = await admin
    .from("league_view_refusals")
    .delete({ count: "exact" })
    .lt("hour_bucket", cutoff);
  if (error) throw new Error(`could not prune refusal counters: ${error.message}`);
  return count ?? 0;
}

/**
 * League names for the few ids an alert is about to list.
 *
 * A league the site has never synced has no row, and a failed read gives an
 * empty map: the email then shows the id, which is still enough to act on.
 */
export async function loadLeagueNames(
  admin: Admin,
  sleeperLeagueIds: string[],
): Promise<Map<string, string>> {
  const ids = [...new Set(sleeperLeagueIds)].filter((id) => /^[0-9]{1,24}$/.test(id)).slice(0, 25);
  const out = new Map<string, string>();
  if (ids.length === 0) return out;
  try {
    const { data, error } = await admin
      .from("leagues")
      .select("sleeper_league_id, name")
      .in("sleeper_league_id", ids);
    if (error) return out;
    for (const row of data ?? []) {
      if (row.name && row.name.trim()) out.set(row.sleeper_league_id, row.name.trim());
    }
  } catch {
    // The name is a convenience. The id is always shown.
  }
  return out;
}
