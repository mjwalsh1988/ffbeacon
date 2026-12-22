import "server-only";

/**
 * The database half of account tracking that needs the admin client
 * (migration 0383): the admin page at /admin/system/accounts, its actions, and
 * the two things the league-view-alerts cron does with these tables.
 *
 * Both tables are service-role only, so everything here runs server-side. The
 * request-path writes do not live here: they use plain fetch with a deadline
 * (lib/account-tracking/record.ts, league-activity.ts, suspension.ts). The
 * pure half is lib/account-tracking/suspicion.ts.
 *
 * Email addresses come from the auth tables through account_emails, a
 * service-role-only function, and never leave the server except inside the
 * admin page's own markup and the owner's alert email.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { isDisposableEmailDomain } from "@/lib/account-tracking/email-domain";
import {
  compareBySuspicion,
  suspicionOf,
  type Suspicion,
} from "@/lib/account-tracking/suspicion";

type Admin = SupabaseClient<Database>;
type RecordRow = Database["public"]["Tables"]["account_signup_records"]["Row"];

/** One account record without the league id list, which no list view shows. */
export type AccountRecord = Omit<RecordRow, "league_ids_seen">;

const RECORD_COLUMNS =
  "user_id, signup_at, signup_method, email_domain, email_disposable, signup_address_hash, signup_country, signup_network_number, signup_user_agent, trap_filled, seconds_to_submit, same_address_accounts_24h, same_network_accounts_24h, last_login_at, last_login_method, last_login_address_hash, last_login_country, last_login_network_number, login_count, league_views_total, league_views_first_day, distinct_leagues, cap_refusals, last_league_view_at, suspended_at, suspended_by, suspended_reason, created_at, updated_at";

/** Rows on one admin page. */
export const ACCOUNTS_PAGE_SIZE = 100;
/** Login events older than this are deleted by the league-view-alerts cron. */
export const LOGIN_EVENT_RETENTION_DAYS = 90;
/** A suspension reason is cut to this many characters. */
export const SUSPENSION_REASON_MAX_CHARS = 300;

const READ_PAGE_SIZE = 1_000;
/**
 * The most records the "most suspicious" view scores. The score is computed
 * in code, so that view has to read every record to order them. Past this
 * many it scores the newest and says so.
 */
export const MAX_RANKED_ACCOUNTS = 5_000;
const ID_CHUNK = 100;

/**
 * When sign-ups started being recorded: the start of 2026-11-28 in Eastern
 * time. An account older than this has no sign-up signals and never will, so
 * the two account lists leave it out unless asked for everything.
 */
export const ACCOUNT_TRACKING_STARTED_AT = "2026-11-28T05:00:00.000Z";

/**
 * Which accounts a list shows. "tracked" is the default: accounts signed up
 * since tracking began. The most suspicious list also keeps any older account
 * with a score, so an old account that starts misbehaving is never hidden.
 */
export type AccountScope = "tracked" | "all";

export type AccountEntry = {
  record: AccountRecord;
  /** Null when the address could not be read. */
  email: string | null;
  suspicion: Suspicion;
};

export type AccountPage = {
  entries: AccountEntry[];
  page: number;
  totalPages: number;
  total: number;
  /** True when there are more records than the ranked view scores. */
  truncated: boolean;
  /** Accounts from before tracking that this list left out. Zero for "all". */
  hidden: number;
};

export type LoginEventEntry = {
  id: number;
  userId: string;
  email: string | null;
  occurredAt: string;
  method: string;
  country: string | null;
  networkNumber: number | null;
  userAgent: string | null;
  addressHash: string | null;
};

export type LoginEventPage = {
  events: LoginEventEntry[];
  page: number;
  totalPages: number;
  total: number;
};

/**
 * A record created in SQL from the auth tables alone has not had its email
 * domain checked yet. Check it here so the reader never sees the gap.
 */
function withDisposableCheck(record: AccountRecord): AccountRecord {
  if (record.email_disposable !== null || !record.email_domain) return record;
  return { ...record, email_disposable: isDisposableEmailDomain(record.email_domain) };
}

function pageBounds(page: number, total: number): { page: number; totalPages: number; from: number } {
  const totalPages = Math.max(1, Math.ceil(total / ACCOUNTS_PAGE_SIZE));
  const current = Math.min(Math.max(1, Math.trunc(page) || 1), totalPages);
  return { page: current, totalPages, from: (current - 1) * ACCOUNTS_PAGE_SIZE };
}

/**
 * Email addresses for a set of account ids. A failed read gives an empty map,
 * and the page shows the account id in place of the address.
 */
export async function loadAccountEmails(
  admin: Admin,
  userIds: string[],
): Promise<Map<string, string>> {
  const ids = [...new Set(userIds)];
  const out = new Map<string, string>();
  for (let i = 0; i < ids.length; i += ID_CHUNK) {
    try {
      const { data, error } = await admin.rpc("account_emails", {
        p_user_ids: ids.slice(i, i + ID_CHUNK),
      });
      if (error) continue;
      for (const row of data ?? []) {
        if (row.email) out.set(row.user_id, row.email);
      }
    } catch {
      // The address is a convenience. The id is always shown.
    }
  }
  return out;
}

async function toEntries(admin: Admin, records: AccountRecord[], nowMs: number): Promise<AccountEntry[]> {
  const emails = await loadAccountEmails(
    admin,
    records.map((r) => r.user_id),
  );
  return records.map((raw) => {
    const record = withDisposableCheck(raw);
    return {
      record,
      email: emails.get(record.user_id) ?? null,
      suspicion: suspicionOf(record, nowMs),
    };
  });
}

/**
 * One page of accounts, most suspicious first.
 *
 * Reads every record (paged, newest first, on a stable order) up to
 * MAX_RANKED_ACCOUNTS, scores them in code and cuts the page out of the
 * result. Addresses are read for the one page shown, never for all of them.
 */
export async function listAccountsBySuspicion(
  admin: Admin,
  page: number,
  nowMs: number,
  scope: AccountScope = "tracked",
): Promise<AccountPage> {
  const records: AccountRecord[] = [];
  let truncated = false;
  for (let from = 0; ; from += READ_PAGE_SIZE) {
    if (from >= MAX_RANKED_ACCOUNTS) {
      truncated = true;
      break;
    }
    const { data, error } = await admin
      .from("account_signup_records")
      .select(RECORD_COLUMNS)
      .order("signup_at", { ascending: false })
      .order("user_id", { ascending: true })
      .range(from, from + READ_PAGE_SIZE - 1);
    if (error) throw new Error(`could not read account records: ${error.message}`);
    records.push(...(data ?? []));
    if (!data || data.length < READ_PAGE_SIZE) break;
  }

  const scored = records
    .map(withDisposableCheck)
    .map((record) => ({ record, suspicion: suspicionOf(record, nowMs) }));
  const startedMs = new Date(ACCOUNT_TRACKING_STARTED_AT).getTime();
  const ranked = (
    scope === "all"
      ? scored
      : scored.filter(
          (entry) =>
            entry.suspicion.score > 0 ||
            new Date(entry.record.signup_at).getTime() >= startedMs,
        )
  ).sort(compareBySuspicion);
  const bounds = pageBounds(page, ranked.length);
  const slice = ranked.slice(bounds.from, bounds.from + ACCOUNTS_PAGE_SIZE);
  const emails = await loadAccountEmails(
    admin,
    slice.map((entry) => entry.record.user_id),
  );
  return {
    entries: slice.map((entry) => ({
      ...entry,
      email: emails.get(entry.record.user_id) ?? null,
    })),
    page: bounds.page,
    totalPages: bounds.totalPages,
    total: ranked.length,
    truncated,
    hidden: scored.length - ranked.length,
  };
}

/** One page of accounts, newest sign-up first. */
export async function listRecentSignups(
  admin: Admin,
  page: number,
  nowMs: number,
  scope: AccountScope = "tracked",
): Promise<AccountPage> {
  const { count: everyone, error: countError } = await admin
    .from("account_signup_records")
    .select("user_id", { count: "exact", head: true });
  if (countError) throw new Error(`could not count account records: ${countError.message}`);
  let count = everyone ?? 0;
  if (scope === "tracked") {
    const { count: tracked, error: trackedError } = await admin
      .from("account_signup_records")
      .select("user_id", { count: "exact", head: true })
      .gte("signup_at", ACCOUNT_TRACKING_STARTED_AT);
    if (trackedError) throw new Error(`could not count account records: ${trackedError.message}`);
    count = tracked ?? 0;
  }
  const bounds = pageBounds(page, count);
  let query = admin.from("account_signup_records").select(RECORD_COLUMNS);
  if (scope === "tracked") query = query.gte("signup_at", ACCOUNT_TRACKING_STARTED_AT);
  const { data, error } = await query
    .order("signup_at", { ascending: false })
    .order("user_id", { ascending: true })
    .range(bounds.from, bounds.from + ACCOUNTS_PAGE_SIZE - 1);
  if (error) throw new Error(`could not read account records: ${error.message}`);
  return {
    entries: await toEntries(admin, data ?? [], nowMs),
    page: bounds.page,
    totalPages: bounds.totalPages,
    total: count,
    truncated: false,
    hidden: (everyone ?? 0) - count,
  };
}

/** One page of login events, newest first. */
export async function listRecentLogins(admin: Admin, page: number): Promise<LoginEventPage> {
  const { count, error: countError } = await admin
    .from("account_login_events")
    .select("id", { count: "exact", head: true });
  if (countError) throw new Error(`could not count login events: ${countError.message}`);
  const bounds = pageBounds(page, count ?? 0);
  const { data, error } = await admin
    .from("account_login_events")
    .select("id, user_id, occurred_at, method, address_hash, country, network_number, user_agent")
    .order("occurred_at", { ascending: false })
    .order("id", { ascending: false })
    .range(bounds.from, bounds.from + ACCOUNTS_PAGE_SIZE - 1);
  if (error) throw new Error(`could not read login events: ${error.message}`);
  const rows = data ?? [];
  const emails = await loadAccountEmails(
    admin,
    rows.map((r) => r.user_id),
  );
  return {
    events: rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      email: emails.get(r.user_id) ?? null,
      occurredAt: r.occurred_at,
      method: r.method,
      country: r.country,
      networkNumber: r.network_number,
      userAgent: r.user_agent,
      addressHash: r.address_hash,
    })),
    page: bounds.page,
    totalPages: bounds.totalPages,
    total: count ?? 0,
  };
}

/**
 * Suspend an account, or lift the suspension.
 *
 * Nothing here signs the account out. What a suspended account is refused is
 * in lib/account-tracking/reader-access.ts. Each server instance picks the
 * change up within five minutes (lib/account-tracking/suspension.ts).
 */
export async function setLeagueAccessSuspension(
  admin: Admin,
  args: { userId: string; suspend: boolean; reason: string; adminId: string },
): Promise<{ ok: true } | { ok: false; error: string }> {
  // An account that has never been seen has no record yet. Create it, so any
  // account can be suspended by id.
  const { error: ensureError } = await admin.rpc("backfill_account_signup_records", {
    p_user_ids: [args.userId],
    p_limit: 1,
  });
  if (ensureError) return { ok: false, error: ensureError.message };

  const { data, error } = await admin
    .from("account_signup_records")
    .update(
      args.suspend
        ? {
            suspended_at: new Date().toISOString(),
            suspended_by: args.adminId,
            suspended_reason: args.reason.trim().slice(0, SUSPENSION_REASON_MAX_CHARS),
            updated_at: new Date().toISOString(),
          }
        : {
            suspended_at: null,
            suspended_by: null,
            suspended_reason: null,
            updated_at: new Date().toISOString(),
          },
    )
    .eq("user_id", args.userId)
    .select("user_id");
  if (error) return { ok: false, error: error.message };
  if (!data || data.length === 0) return { ok: false, error: "There is no account with that id." };
  return { ok: true };
}

/**
 * Create the missing record for every existing account, from what the auth
 * tables already know, and check the email domain of any record that has not
 * had it checked. Address fields stay null: nobody recorded them at the time.
 *
 * Admin-triggered and idempotent. One bounded insert (up to 2,000 accounts a
 * press) and one bounded pass over unchecked domains (up to 1,000).
 */
export async function backfillAccountRecords(
  admin: Admin,
): Promise<{ ok: true; created: number; checked: number } | { ok: false; error: string }> {
  const { data: created, error } = await admin.rpc("backfill_account_signup_records", {
    p_limit: 2_000,
  });
  if (error) return { ok: false, error: error.message };

  const { data: unchecked, error: readError } = await admin
    .from("account_signup_records")
    .select("user_id, email_domain")
    .is("email_disposable", null)
    .not("email_domain", "is", null)
    .order("user_id", { ascending: true })
    .limit(READ_PAGE_SIZE);
  if (readError) return { ok: false, error: readError.message };

  const disposable: string[] = [];
  const ordinary: string[] = [];
  for (const row of unchecked ?? []) {
    (isDisposableEmailDomain(row.email_domain) ? disposable : ordinary).push(row.user_id);
  }
  for (const [ids, value] of [
    [disposable, true],
    [ordinary, false],
  ] as const) {
    for (let i = 0; i < ids.length; i += ID_CHUNK) {
      const { error: updateError } = await admin
        .from("account_signup_records")
        .update({ email_disposable: value })
        .in("user_id", ids.slice(i, i + ID_CHUNK))
        // Still unchecked. A sign-in that landed in between wins.
        .is("email_disposable", null);
      if (updateError) return { ok: false, error: updateError.message };
    }
  }
  return {
    ok: true,
    created: typeof created === "number" ? created : 0,
    checked: disposable.length + ordinary.length,
  };
}

/** Delete login events past retention. Returns how many went. */
export async function pruneLoginEvents(admin: Admin, nowMs: number): Promise<number> {
  const cutoff = new Date(nowMs - LOGIN_EVENT_RETENTION_DAYS * 86_400_000).toISOString();
  const { error, count } = await admin
    .from("account_login_events")
    .delete({ count: "exact" })
    .lt("occurred_at", cutoff);
  if (error) throw new Error(`could not prune login events: ${error.message}`);
  return count ?? 0;
}

/** An account as the member cap alert email lists it. */
export type ActiveAccountSummary = {
  userId: string;
  email: string | null;
  /** All-time totals. The counters are running totals, not daily ones. */
  capRefusals: number;
  leagueViews: number;
  distinctLeagues: number;
  suspended: boolean;
  reasons: string[];
};

/**
 * The accounts that opened a league page in the last day, the ones a cap has
 * turned away most first, then by league pages opened.
 *
 * For the member cap alert. One indexed-size read of at most `limit` rows and
 * one address lookup. A failure gives an empty list: the alert still goes out
 * without it.
 */
export async function loadMostActiveAccounts(
  admin: Admin,
  nowMs: number,
  limit: number,
): Promise<ActiveAccountSummary[]> {
  try {
    const since = new Date(nowMs - 86_400_000).toISOString();
    const { data, error } = await admin
      .from("account_signup_records")
      .select(RECORD_COLUMNS)
      .gte("last_league_view_at", since)
      .order("cap_refusals", { ascending: false })
      .order("league_views_total", { ascending: false })
      .order("user_id", { ascending: true })
      .limit(Math.min(Math.max(1, Math.trunc(limit)), 25));
    if (error) return [];
    const entries = await toEntries(admin, data ?? [], nowMs);
    return entries.map((entry) => ({
      userId: entry.record.user_id,
      email: entry.email,
      capRefusals: entry.record.cap_refusals,
      leagueViews: entry.record.league_views_total,
      distinctLeagues: entry.record.distinct_leagues,
      suspended: entry.record.suspended_at !== null,
      reasons: entry.suspicion.reasons,
    }));
  } catch {
    return [];
  }
}
