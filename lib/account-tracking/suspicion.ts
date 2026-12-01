/**
 * How suspicious an account looks, and why, in plain words.
 *
 * ADVISORY ONLY. This is a sort order and a list of reasons for the admin page
 * at /admin/system/accounts and the member cap alert email. Nothing in the app
 * may block, slow or refuse anybody on this score. The one thing that closes
 * league pages for an account is an admin pressing Suspend.
 *
 * Pure: a record and a clock in, a score and reasons out. Each signal adds its
 * weight once. The weights say how much a signal means on its own: a filled
 * trap field is close to proof of a script, while "has not signed in again" is
 * true of plenty of real people, so it counts only beside another signal.
 *
 * The thresholds are the named constants below. They are guesses made before
 * any abuse was seen, so expect to tune them.
 */

/** A sign-up form sent faster than this many seconds was not typed by a person. */
export const FAST_SUBMIT_SECONDS = 3;
/** This many accounts from one hashed address inside 24 hours. */
export const SAME_ADDRESS_ACCOUNTS_THRESHOLD = 3;
/** This many accounts from one network number inside 24 hours. */
export const SAME_NETWORK_ACCOUNTS_THRESHOLD = 5;
/** This many league pages opened in the 24 hours after sign-up. */
export const FIRST_DAY_LEAGUE_VIEWS_THRESHOLD = 100;
/** This many different leagues opened, ever. A real manager is in a handful. */
export const DISTINCT_LEAGUES_THRESHOLD = 20;
/** The stored league id list stops here, so a count this high means "or more". */
export const DISTINCT_LEAGUES_STORED_MAX = 60;
/** This many league page loads turned away by a cap, ever. */
export const CAP_REFUSALS_THRESHOLD = 5;
/** An account this many days old that never came back counts as abandoned. */
export const NEVER_RETURNED_AFTER_DAYS = 14;
/** Activity within this many hours of sign-up is part of the sign-up visit. */
export const SIGNUP_VISIT_HOURS = 24;

export const SUSPICION_WEIGHTS = {
  // Strong, but not proof: a browser's own autofill can fill a field a
  // person never saw. The field's name and label avoid every word autofill
  // looks for, and this weight stays below "certain" until that has been
  // checked against saved Chrome and Safari profiles.
  trapFilled: 3,
  disposableEmail: 3,
  sameAddress: 3,
  capRefusals: 3,
  fastSubmit: 2,
  sameNetwork: 2,
  hostingNetwork: 2,
  firstDayViews: 2,
  distinctLeagues: 2,
  neverReturned: 1,
} as const;

/**
 * Network numbers of large hosting and cloud providers. A person signs up from
 * a home, mobile or office network, so a sign-up from one of these is a server
 * or a VPN exit. Best effort and far from complete.
 */
export const HOSTING_NETWORK_NUMBERS: ReadonlySet<number> = new Set([
  8075, // Microsoft Azure
  9009, // M247
  12876, // Scaleway
  14061, // DigitalOcean
  14618, // Amazon
  16276, // OVH
  16509, // Amazon
  20473, // Vultr
  24940, // Hetzner
  31898, // Oracle Cloud
  36352, // ColoCrossing
  40676, // Psychz
  45102, // Alibaba Cloud
  51167, // Contabo
  60068, // Datacamp
  60781, // Leaseweb
  63949, // Akamai Connected Cloud (Linode)
  132203, // Tencent Cloud
  396982, // Google Cloud
]);

/** The fields of an account record the score reads. A table row fits as is. */
export type SuspicionInput = {
  signup_at: string;
  email_disposable: boolean | null;
  trap_filled: boolean | null;
  seconds_to_submit: number | null;
  same_address_accounts_24h: number | null;
  same_network_accounts_24h: number | null;
  signup_network_number: number | null;
  league_views_first_day: number;
  distinct_leagues: number;
  cap_refusals: number;
  login_count: number;
  last_login_at: string | null;
  last_league_view_at: string | null;
};

export type Suspicion = {
  /** Zero for an account with nothing odd about it. Higher is more suspicious. */
  score: number;
  /** One plain sentence fragment per signal that fired, strongest first. */
  reasons: string[];
};

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

function plural(n: number, one: string, many: string): string {
  return n === 1 ? `1 ${one}` : `${n} ${many}`;
}

function msOf(iso: string | null): number | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime();
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Order scored accounts for the admin page: most suspicious first, then the
 * newest sign-up, then the id so two equal accounts never swap places between
 * page loads.
 */
export function compareBySuspicion(
  a: { suspicion: Suspicion; record: { signup_at: string; user_id: string } },
  b: { suspicion: Suspicion; record: { signup_at: string; user_id: string } },
): number {
  return (
    b.suspicion.score - a.suspicion.score ||
    (msOf(b.record.signup_at) ?? 0) - (msOf(a.record.signup_at) ?? 0) ||
    a.record.user_id.localeCompare(b.record.user_id)
  );
}

/** Score one account record as of `now`. */
export function suspicionOf(record: SuspicionInput, now: Date | number): Suspicion {
  const nowMs = typeof now === "number" ? now : now.getTime();
  const fired: Array<{ weight: number; reason: string }> = [];
  const add = (weight: number, reason: string) => fired.push({ weight, reason });

  if (record.trap_filled === true) {
    add(SUSPICION_WEIGHTS.trapFilled, "Filled in the hidden sign-up field that people cannot see");
  }
  if (record.email_disposable === true) {
    add(SUSPICION_WEIGHTS.disposableEmail, "Email domain is on the disposable mail list");
  }
  if (
    record.same_address_accounts_24h !== null &&
    record.same_address_accounts_24h >= SAME_ADDRESS_ACCOUNTS_THRESHOLD
  ) {
    add(
      SUSPICION_WEIGHTS.sameAddress,
      `${record.same_address_accounts_24h} accounts were created from the same address within 24 hours`,
    );
  }
  if (record.cap_refusals >= CAP_REFUSALS_THRESHOLD) {
    add(
      SUSPICION_WEIGHTS.capRefusals,
      `Was turned away by a league page cap ${plural(record.cap_refusals, "time", "times")}`,
    );
  }
  if (record.seconds_to_submit !== null && record.seconds_to_submit < FAST_SUBMIT_SECONDS) {
    add(
      SUSPICION_WEIGHTS.fastSubmit,
      `Sent the sign-up form ${plural(record.seconds_to_submit, "second", "seconds")} after it loaded`,
    );
  }
  if (
    record.same_network_accounts_24h !== null &&
    record.same_network_accounts_24h >= SAME_NETWORK_ACCOUNTS_THRESHOLD
  ) {
    add(
      SUSPICION_WEIGHTS.sameNetwork,
      `${record.same_network_accounts_24h} accounts were created from the same network within 24 hours`,
    );
  }
  if (
    record.signup_network_number !== null &&
    HOSTING_NETWORK_NUMBERS.has(record.signup_network_number)
  ) {
    add(
      SUSPICION_WEIGHTS.hostingNetwork,
      `Signed up from a hosting network (network number ${record.signup_network_number})`,
    );
  }
  if (record.league_views_first_day >= FIRST_DAY_LEAGUE_VIEWS_THRESHOLD) {
    add(
      SUSPICION_WEIGHTS.firstDayViews,
      `Opened ${record.league_views_first_day} league pages in its first day`,
    );
  }
  if (record.distinct_leagues >= DISTINCT_LEAGUES_THRESHOLD) {
    add(
      SUSPICION_WEIGHTS.distinctLeagues,
      record.distinct_leagues >= DISTINCT_LEAGUES_STORED_MAX
        ? `Opened ${DISTINCT_LEAGUES_STORED_MAX} or more different leagues`
        : `Opened ${record.distinct_leagues} different leagues`,
    );
  }

  // Never coming back is true of plenty of real people, so it is not a reason
  // on its own. It adds its weight only to an account another signal has
  // already marked. Scored alone it put every one-time visitor on the watch
  // list and buried the new sign-ups under them (2026-12-01).
  const signupMs = msOf(record.signup_at);
  if (
    fired.length > 0 &&
    signupMs !== null &&
    nowMs - signupMs >= NEVER_RETURNED_AFTER_DAYS * DAY_MS
  ) {
    const visitEndMs = signupMs + SIGNUP_VISIT_HOURS * HOUR_MS;
    const lastLoginMs = msOf(record.last_login_at);
    const lastViewMs = msOf(record.last_league_view_at);
    const noLaterLogin =
      record.login_count <= 1 && (lastLoginMs === null || lastLoginMs <= visitEndMs);
    const noLaterView = lastViewMs === null || lastViewMs <= visitEndMs;
    if (noLaterLogin && noLaterView) {
      add(SUSPICION_WEIGHTS.neverReturned, "Has not signed in again since the day it signed up");
    }
  }

  // Strongest first. The sort is stable, so equal weights keep the order above.
  fired.sort((a, b) => b.weight - a.weight);
  return {
    score: fired.reduce((sum, entry) => sum + entry.weight, 0),
    reasons: fired.map((entry) => entry.reason),
  };
}
