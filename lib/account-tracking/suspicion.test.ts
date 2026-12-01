/**
 * The suspicion score: each signal on its own, the clean account, and the
 * order the admin page lists accounts in.
 */

import { describe, expect, it } from "vitest";
import {
  CAP_REFUSALS_THRESHOLD,
  DISTINCT_LEAGUES_STORED_MAX,
  DISTINCT_LEAGUES_THRESHOLD,
  FAST_SUBMIT_SECONDS,
  FIRST_DAY_LEAGUE_VIEWS_THRESHOLD,
  NEVER_RETURNED_AFTER_DAYS,
  SAME_ADDRESS_ACCOUNTS_THRESHOLD,
  SAME_NETWORK_ACCOUNTS_THRESHOLD,
  SUSPICION_WEIGHTS,
  compareBySuspicion,
  suspicionOf,
  type SuspicionInput,
} from "@/lib/account-tracking/suspicion";

const NOW = new Date("2026-11-28T12:00:00.000Z");
const DAY = 86_400_000;

/** A real person: signed up two days ago, opened a few pages of two leagues. */
function clean(overrides: Partial<SuspicionInput> = {}): SuspicionInput {
  return {
    signup_at: new Date(NOW.getTime() - 2 * DAY).toISOString(),
    email_disposable: false,
    trap_filled: false,
    seconds_to_submit: 40,
    same_address_accounts_24h: 1,
    same_network_accounts_24h: 1,
    signup_network_number: 7922,
    league_views_first_day: 12,
    distinct_leagues: 2,
    cap_refusals: 0,
    login_count: 1,
    last_login_at: new Date(NOW.getTime() - 2 * DAY).toISOString(),
    last_league_view_at: new Date(NOW.getTime() - DAY).toISOString(),
    ...overrides,
  };
}

describe("suspicionOf", () => {
  it("scores a clean account zero with no reasons", () => {
    expect(suspicionOf(clean(), NOW)).toEqual({ score: 0, reasons: [] });
  });

  it("scores an account with nothing recorded zero", () => {
    const blank = clean({
      email_disposable: null,
      trap_filled: null,
      seconds_to_submit: null,
      same_address_accounts_24h: null,
      same_network_accounts_24h: null,
      signup_network_number: null,
      league_views_first_day: 0,
      distinct_leagues: 0,
      login_count: 0,
      last_login_at: null,
      last_league_view_at: null,
    });
    expect(suspicionOf(blank, NOW)).toEqual({ score: 0, reasons: [] });
  });

  it("flags a disposable email domain", () => {
    const result = suspicionOf(clean({ email_disposable: true }), NOW);
    expect(result.score).toBe(SUSPICION_WEIGHTS.disposableEmail);
    expect(result.reasons).toEqual(["Email domain is on the disposable mail list"]);
  });

  it("flags a filled trap field", () => {
    const result = suspicionOf(clean({ trap_filled: true }), NOW);
    expect(result.score).toBe(SUSPICION_WEIGHTS.trapFilled);
    expect(result.reasons).toEqual(["Filled in the hidden sign-up field that people cannot see"]);
  });

  it("flags a form sent faster than a person types, and not one sent at the threshold", () => {
    const fast = suspicionOf(clean({ seconds_to_submit: 1 }), NOW);
    expect(fast.score).toBe(SUSPICION_WEIGHTS.fastSubmit);
    expect(fast.reasons).toEqual(["Sent the sign-up form 1 second after it loaded"]);
    expect(suspicionOf(clean({ seconds_to_submit: 0 }), NOW).reasons).toEqual([
      "Sent the sign-up form 0 seconds after it loaded",
    ]);
    expect(suspicionOf(clean({ seconds_to_submit: FAST_SUBMIT_SECONDS }), NOW).score).toBe(0);
  });

  it("flags several accounts from one address, at the threshold and not below it", () => {
    const at = suspicionOf(
      clean({ same_address_accounts_24h: SAME_ADDRESS_ACCOUNTS_THRESHOLD }),
      NOW,
    );
    expect(at.score).toBe(SUSPICION_WEIGHTS.sameAddress);
    expect(at.reasons).toEqual([
      `${SAME_ADDRESS_ACCOUNTS_THRESHOLD} accounts were created from the same address within 24 hours`,
    ]);
    expect(
      suspicionOf(clean({ same_address_accounts_24h: SAME_ADDRESS_ACCOUNTS_THRESHOLD - 1 }), NOW)
        .score,
    ).toBe(0);
  });

  it("flags several accounts from one network, at the threshold and not below it", () => {
    const at = suspicionOf(
      clean({ same_network_accounts_24h: SAME_NETWORK_ACCOUNTS_THRESHOLD }),
      NOW,
    );
    expect(at.score).toBe(SUSPICION_WEIGHTS.sameNetwork);
    expect(at.reasons).toEqual([
      `${SAME_NETWORK_ACCOUNTS_THRESHOLD} accounts were created from the same network within 24 hours`,
    ]);
    expect(
      suspicionOf(clean({ same_network_accounts_24h: SAME_NETWORK_ACCOUNTS_THRESHOLD - 1 }), NOW)
        .score,
    ).toBe(0);
  });

  it("flags a sign-up from a hosting network", () => {
    const result = suspicionOf(clean({ signup_network_number: 16509 }), NOW);
    expect(result.score).toBe(SUSPICION_WEIGHTS.hostingNetwork);
    expect(result.reasons).toEqual(["Signed up from a hosting network (network number 16509)"]);
  });

  it("flags many league pages in the first day", () => {
    const result = suspicionOf(
      clean({ league_views_first_day: FIRST_DAY_LEAGUE_VIEWS_THRESHOLD }),
      NOW,
    );
    expect(result.score).toBe(SUSPICION_WEIGHTS.firstDayViews);
    expect(result.reasons).toEqual([
      `Opened ${FIRST_DAY_LEAGUE_VIEWS_THRESHOLD} league pages in its first day`,
    ]);
    expect(
      suspicionOf(clean({ league_views_first_day: FIRST_DAY_LEAGUE_VIEWS_THRESHOLD - 1 }), NOW)
        .score,
    ).toBe(0);
  });

  it("flags many distinct leagues, and says 'or more' at the stored maximum", () => {
    const some = suspicionOf(clean({ distinct_leagues: DISTINCT_LEAGUES_THRESHOLD }), NOW);
    expect(some.score).toBe(SUSPICION_WEIGHTS.distinctLeagues);
    expect(some.reasons).toEqual([`Opened ${DISTINCT_LEAGUES_THRESHOLD} different leagues`]);
    expect(
      suspicionOf(clean({ distinct_leagues: DISTINCT_LEAGUES_STORED_MAX }), NOW).reasons,
    ).toEqual([`Opened ${DISTINCT_LEAGUES_STORED_MAX} or more different leagues`]);
    expect(suspicionOf(clean({ distinct_leagues: DISTINCT_LEAGUES_THRESHOLD - 1 }), NOW).score).toBe(0);
  });

  it("flags cap refusals", () => {
    const result = suspicionOf(clean({ cap_refusals: CAP_REFUSALS_THRESHOLD }), NOW);
    expect(result.score).toBe(SUSPICION_WEIGHTS.capRefusals);
    expect(result.reasons).toEqual([
      `Was turned away by a league page cap ${CAP_REFUSALS_THRESHOLD} times`,
    ]);
    expect(suspicionOf(clean({ cap_refusals: CAP_REFUSALS_THRESHOLD - 1 }), NOW).score).toBe(0);
  });

  it("does not flag an old account for never coming back when nothing else is odd", () => {
    const signupMs = NOW.getTime() - (NEVER_RETURNED_AFTER_DAYS + 1) * DAY;
    const gone = clean({
      signup_at: new Date(signupMs).toISOString(),
      login_count: 1,
      last_login_at: new Date(signupMs + 60_000).toISOString(),
      last_league_view_at: new Date(signupMs + 3_600_000).toISOString(),
    });
    expect(suspicionOf(gone, NOW)).toEqual({ score: 0, reasons: [] });
    // An account from before tracking: nothing recorded, never seen again.
    const backfilled = clean({
      signup_at: new Date(NOW.getTime() - 200 * DAY).toISOString(),
      email_disposable: null,
      trap_filled: null,
      seconds_to_submit: null,
      same_address_accounts_24h: null,
      same_network_accounts_24h: null,
      signup_network_number: null,
      league_views_first_day: 0,
      distinct_leagues: 0,
      login_count: 0,
      last_login_at: new Date(NOW.getTime() - 200 * DAY).toISOString(),
      last_league_view_at: null,
    });
    expect(suspicionOf(backfilled, NOW)).toEqual({ score: 0, reasons: [] });
  });

  it("adds never coming back to an old account another signal has marked", () => {
    const signupMs = NOW.getTime() - (NEVER_RETURNED_AFTER_DAYS + 1) * DAY;
    const gone = clean({
      signup_at: new Date(signupMs).toISOString(),
      email_disposable: true,
      login_count: 1,
      last_login_at: new Date(signupMs + 60_000).toISOString(),
      last_league_view_at: new Date(signupMs + 3_600_000).toISOString(),
    });
    const result = suspicionOf(gone, NOW);
    expect(result.score).toBe(
      SUSPICION_WEIGHTS.disposableEmail + SUSPICION_WEIGHTS.neverReturned,
    );
    expect(result.reasons).toEqual([
      "Email domain is on the disposable mail list",
      "Has not signed in again since the day it signed up",
    ]);
  });

  it("does not add never coming back to a marked account that signed in or opened a league later", () => {
    const signupMs = NOW.getTime() - 60 * DAY;
    const base = {
      signup_at: new Date(signupMs).toISOString(),
      email_disposable: true,
      login_count: 1,
      last_login_at: new Date(signupMs).toISOString(),
      last_league_view_at: null,
    };
    const marked = SUSPICION_WEIGHTS.disposableEmail;
    expect(suspicionOf(clean(base), NOW).score).toBe(marked + SUSPICION_WEIGHTS.neverReturned);
    expect(suspicionOf(clean({ ...base, login_count: 2 }), NOW).score).toBe(marked);
    expect(
      suspicionOf(clean({ ...base, last_login_at: new Date(signupMs + 5 * DAY).toISOString() }), NOW)
        .score,
    ).toBe(marked);
    expect(
      suspicionOf(
        clean({ ...base, last_league_view_at: new Date(signupMs + 5 * DAY).toISOString() }),
        NOW,
      ).score,
    ).toBe(marked);
  });

  it("does not add never coming back to a marked account that is still new", () => {
    const signupMs = NOW.getTime() - (NEVER_RETURNED_AFTER_DAYS - 1) * DAY;
    const fresh = clean({
      signup_at: new Date(signupMs).toISOString(),
      email_disposable: true,
      login_count: 1,
      last_login_at: new Date(signupMs).toISOString(),
      last_league_view_at: null,
    });
    expect(suspicionOf(fresh, NOW).score).toBe(SUSPICION_WEIGHTS.disposableEmail);
  });

  it("adds the weights up and lists the strongest reason first", () => {
    const result = suspicionOf(
      clean({ seconds_to_submit: 1, trap_filled: true, email_disposable: true }),
      NOW,
    );
    expect(result.score).toBe(
      SUSPICION_WEIGHTS.trapFilled + SUSPICION_WEIGHTS.disposableEmail + SUSPICION_WEIGHTS.fastSubmit,
    );
    expect(result.reasons).toEqual([
      "Filled in the hidden sign-up field that people cannot see",
      "Email domain is on the disposable mail list",
      "Sent the sign-up form 1 second after it loaded",
    ]);
  });

  it("takes the clock as a number too", () => {
    expect(suspicionOf(clean({ trap_filled: true }), NOW.getTime()).score).toBe(
      SUSPICION_WEIGHTS.trapFilled,
    );
  });
});

describe("compareBySuspicion", () => {
  it("orders by score, then newest sign-up, then id", () => {
    const entry = (user_id: string, score: number, signup_at: string) => ({
      suspicion: { score, reasons: [] },
      record: { user_id, signup_at },
    });
    const sorted = [
      entry("c", 0, "2026-11-01T00:00:00.000Z"),
      entry("b", 5, "2026-10-01T00:00:00.000Z"),
      entry("a", 5, "2026-11-20T00:00:00.000Z"),
      entry("e", 0, "2026-11-01T00:00:00.000Z"),
      entry("d", 9, "2026-01-01T00:00:00.000Z"),
    ].sort(compareBySuspicion);
    expect(sorted.map((s) => s.record.user_id)).toEqual(["d", "a", "b", "c", "e"]);
  });
});
