/**
 * The two login server actions.
 *
 * Pinned here: the order the sign-up action works in (validate, then claim a
 * rate limit slot, then look the account up, then write), that it never
 * trusts an account id from the browser when there is a session, that the
 * only write is the database function that fills empty fields, and that a
 * filled trap field is recorded and never blocks anything.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const steps: string[] = [];
const afterTasks: Array<() => Promise<void> | void> = [];

const getUser = vi.fn();
const claimRateLimitSlot = vi.fn();
const lookUpAccount = vi.fn();
const ensureSignupRecord = vi.fn();
const recordSignIn = vi.fn();

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-real-ip": "203.0.113.9", "user-agent": "test-agent" }),
}));
vi.mock("next/server", () => ({
  after: (task: () => Promise<void> | void) => {
    afterTasks.push(task);
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser } }),
}));
vi.mock("@/lib/rate-limit-claim", () => ({
  claimRateLimitSlot: (params: unknown) => claimRateLimitSlot(params),
}));
vi.mock("@/lib/account-tracking/signals", () => ({
  captureRequestSignals: async () => ({
    addressHash: "a".repeat(64),
    country: "US",
    networkNumber: 7922,
    userAgent: "test-agent",
  }),
}));
vi.mock("@/lib/account-tracking/record", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/account-tracking/record")>();
  return {
    ACCOUNT_ID_PATTERN: actual.ACCOUNT_ID_PATTERN,
    lookUpAccount: (id: string) => lookUpAccount(id),
    ensureSignupRecord: (args: unknown) => ensureSignupRecord(args),
    recordSignIn: (args: unknown) => recordSignIn(args),
  };
});

import { recordPasswordSignInAction, recordPasswordSignUpAction } from "./actions";
import {
  SIGNUP_SIGNALS_COOKIE_MAX_AGE_SECONDS,
  SIGNUP_SIGNALS_COOKIE_PATH,
  decodeSignupSignals,
  emailKeyOf,
  encodeSignupSignals,
  secondsSince,
  signupSignalsAreFor,
  trapWasFilled,
} from "./signup-signals";

const NEW_USER = "11111111-1111-4111-8111-111111111111";
const SESSION_USER = "22222222-2222-4222-8222-222222222222";
const NOW = new Date("2026-11-28T12:00:00.000Z");
const SIGNALS = {
  addressHash: "a".repeat(64),
  country: "US",
  networkNumber: 7922,
  userAgent: "test-agent",
};

async function runAfterTasks() {
  for (const task of afterTasks.splice(0)) await task();
}

function signedOut() {
  getUser.mockImplementation(async () => {
    steps.push("session");
    return { data: { user: null } };
  });
}

function signedIn(createdAt: string) {
  getUser.mockImplementation(async () => {
    steps.push("session");
    return {
      data: { user: { id: SESSION_USER, email: "member@example.com", created_at: createdAt } },
    };
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  steps.length = 0;
  afterTasks.length = 0;
  getUser.mockReset();
  claimRateLimitSlot.mockReset().mockImplementation(async () => {
    steps.push("claim");
    return true;
  });
  lookUpAccount.mockReset().mockImplementation(async () => {
    steps.push("lookup");
    return { email: "new@example.com", createdAtMs: NOW.getTime() - 5_000 };
  });
  ensureSignupRecord.mockReset().mockImplementation(async () => {
    steps.push("ensure");
    return true;
  });
  recordSignIn.mockReset().mockImplementation(async () => {
    steps.push("sign-in");
  });
  signedOut();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("recordPasswordSignUpAction", () => {
  it("records a brand new account: validate, claim, look up, then write after the response", async () => {
    await recordPasswordSignUpAction({ userId: NEW_USER, trapFilled: false, secondsToSubmit: 41 });

    // Nothing is written before the response goes out.
    expect(ensureSignupRecord).not.toHaveBeenCalled();
    expect(afterTasks).toHaveLength(1);
    await runAfterTasks();

    expect(steps).toEqual(["claim", "session", "lookup", "ensure"]);
    expect(claimRateLimitSlot).toHaveBeenCalledWith({
      bucket: "account-sign-up-record",
      max: 5,
      windowSeconds: 600,
    });
    expect(lookUpAccount).toHaveBeenCalledWith(NEW_USER);
    expect(ensureSignupRecord).toHaveBeenCalledWith({
      userId: NEW_USER,
      email: "new@example.com",
      signals: SIGNALS,
      trapFilled: false,
      secondsToSubmit: 41,
    });
    expect(recordSignIn).not.toHaveBeenCalled();
  });

  it("stops at a bad account id before claiming a slot or looking anything up", async () => {
    for (const bad of [
      undefined,
      null,
      "nope",
      { userId: "not-a-uuid" },
      { userId: `${NEW_USER}/../x` },
      { userId: `${NEW_USER} ` },
      { userId: 42 },
      { trapFilled: true },
    ]) {
      await recordPasswordSignUpAction(bad);
    }
    await runAfterTasks();
    expect(steps).toEqual([]);
    expect(claimRateLimitSlot).not.toHaveBeenCalled();
    expect(lookUpAccount).not.toHaveBeenCalled();
    expect(ensureSignupRecord).not.toHaveBeenCalled();
  });

  it("stops when the rate limit refuses, before looking the account up", async () => {
    claimRateLimitSlot.mockImplementation(async () => {
      steps.push("claim");
      return false;
    });
    await recordPasswordSignUpAction({ userId: NEW_USER, trapFilled: true, secondsToSubmit: 1 });
    await runAfterTasks();
    expect(steps).toEqual(["claim"]);
    expect(lookUpAccount).not.toHaveBeenCalled();
    expect(ensureSignupRecord).not.toHaveBeenCalled();
  });

  it("writes nothing for an account that does not exist", async () => {
    lookUpAccount.mockImplementation(async () => {
      steps.push("lookup");
      return null;
    });
    await recordPasswordSignUpAction({ userId: NEW_USER, trapFilled: false, secondsToSubmit: 30 });
    await runAfterTasks();
    expect(steps).toEqual(["claim", "session", "lookup"]);
    expect(ensureSignupRecord).not.toHaveBeenCalled();
  });

  it("writes nothing for an account older than 15 minutes", async () => {
    lookUpAccount.mockImplementation(async () => {
      steps.push("lookup");
      return { email: "old@example.com", createdAtMs: NOW.getTime() - 15 * 60_000 - 1 };
    });
    await recordPasswordSignUpAction({ userId: NEW_USER, trapFilled: true, secondsToSubmit: 1 });
    await runAfterTasks();
    expect(steps).toEqual(["claim", "session", "lookup"]);
    expect(afterTasks).toHaveLength(0);
    expect(ensureSignupRecord).not.toHaveBeenCalled();
  });

  it("records an account right at the edge of the 15 minutes", async () => {
    lookUpAccount.mockImplementation(async () => ({
      email: "edge@example.com",
      createdAtMs: NOW.getTime() - 15 * 60_000,
    }));
    await recordPasswordSignUpAction({ userId: NEW_USER, trapFilled: false, secondsToSubmit: 30 });
    await runAfterTasks();
    expect(ensureSignupRecord).toHaveBeenCalledTimes(1);
  });

  it("can only fill fields that are still empty: its one write is the fill-only-null function", async () => {
    // A second call for the same account, with different answers, takes the
    // same path. The database function keeps what it holds (migration 0383,
    // ensure_account_signup_record), and the action has no other way to write.
    await recordPasswordSignUpAction({ userId: NEW_USER, trapFilled: false, secondsToSubmit: 41 });
    await recordPasswordSignUpAction({ userId: NEW_USER, trapFilled: true, secondsToSubmit: 0 });
    await runAfterTasks();
    expect(ensureSignupRecord).toHaveBeenCalledTimes(2);
    expect(recordSignIn).not.toHaveBeenCalled();

    const source = readFileSync(join(process.cwd(), "app/login/actions.ts"), "utf8");
    expect(source).not.toMatch(/createAdminClient|\.update\(|\.upsert\(|\.insert\(|\.delete\(/);

    const migration = readFileSync(
      join(process.cwd(), "supabase/migrations/0383_account_tracking.sql"),
      "utf8",
    );
    expect(migration).toContain("trap_filled = coalesce(r.trap_filled, v_trap)");
    expect(migration).toContain("seconds_to_submit = coalesce(r.seconds_to_submit, v_seconds)");
    expect(migration).toContain(
      "signup_address_hash = coalesce(r.signup_address_hash, v_address)",
    );
  });

  it("uses the session's account, not the id the browser sent, when there is a session", async () => {
    signedIn(new Date(NOW.getTime() - 2_000).toISOString());
    await recordPasswordSignUpAction({ userId: NEW_USER, trapFilled: false, secondsToSubmit: 20 });
    await runAfterTasks();

    expect(lookUpAccount).not.toHaveBeenCalled();
    expect(ensureSignupRecord).not.toHaveBeenCalled();
    expect(recordSignIn).toHaveBeenCalledWith({
      userId: SESSION_USER,
      email: "member@example.com",
      signals: SIGNALS,
      trapFilled: false,
      secondsToSubmit: 20,
      method: "password",
    });
  });

  it("writes nothing when the session's account is not new", async () => {
    signedIn(new Date(NOW.getTime() - 86_400_000).toISOString());
    await recordPasswordSignUpAction({ userId: NEW_USER, trapFilled: true, secondsToSubmit: 0 });
    await runAfterTasks();
    expect(recordSignIn).not.toHaveBeenCalled();
    expect(ensureSignupRecord).not.toHaveBeenCalled();
  });

  it("cleans the form signals: a boolean or nothing, whole seconds inside a day or nothing", async () => {
    await recordPasswordSignUpAction({ userId: NEW_USER, trapFilled: "yes", secondsToSubmit: "3" });
    await recordPasswordSignUpAction({ userId: NEW_USER, trapFilled: true, secondsToSubmit: -4.2 });
    await recordPasswordSignUpAction({ userId: NEW_USER, trapFilled: false, secondsToSubmit: 1e12 });
    await recordPasswordSignUpAction({ userId: NEW_USER, secondsToSubmit: Number.NaN });
    await runAfterTasks();
    const sent = ensureSignupRecord.mock.calls.map((call) => [
      call[0].trapFilled,
      call[0].secondsToSubmit,
    ]);
    expect(sent).toEqual([
      [null, null],
      [true, 0],
      [false, 86_400],
      [null, null],
    ]);
  });

  it("never throws, whatever fails underneath", async () => {
    claimRateLimitSlot.mockImplementation(async () => {
      throw new Error("limiter down");
    });
    await expect(
      recordPasswordSignUpAction({ userId: NEW_USER, trapFilled: false, secondsToSubmit: 5 }),
    ).resolves.toBeUndefined();

    claimRateLimitSlot.mockImplementation(async () => true);
    lookUpAccount.mockImplementation(async () => {
      throw new Error("auth down");
    });
    await expect(
      recordPasswordSignUpAction({ userId: NEW_USER, trapFilled: false, secondsToSubmit: 5 }),
    ).resolves.toBeUndefined();
  });
});

describe("the trap field never blocks a sign-up", () => {
  it("records a filled trap and a one second submit like any other sign-up", async () => {
    await recordPasswordSignUpAction({ userId: NEW_USER, trapFilled: true, secondsToSubmit: 1 });
    await runAfterTasks();
    expect(ensureSignupRecord).toHaveBeenCalledWith({
      userId: NEW_USER,
      email: "new@example.com",
      signals: SIGNALS,
      trapFilled: true,
      secondsToSubmit: 1,
    });
  });

  it("returns nothing either way, so the form has no answer to act on", async () => {
    await expect(
      recordPasswordSignUpAction({ userId: NEW_USER, trapFilled: true, secondsToSubmit: 0 }),
    ).resolves.toBeUndefined();
    await expect(
      recordPasswordSignUpAction({ userId: NEW_USER, trapFilled: false, secondsToSubmit: 60 }),
    ).resolves.toBeUndefined();
  });

  it("is only reported by the form: read after the account exists, never awaited, never branched on", () => {
    const form = readFileSync(join(process.cwd(), "app/login/login-form.tsx"), "utf8");

    // The trap value is read in exactly one place, and that one reading goes
    // to every report: the cookie for /auth/callback (both ways of signing
    // up) and the fire-and-forget server action (password only).
    expect(form.match(/trapWasFilled\(/g)).toHaveLength(1);
    expect(form.match(/trapRef\.current/g)).toHaveLength(1);
    expect(form).toMatch(/const trapFilled = trapWasFilled\(trapRef\.current\?\.value\);/);
    expect(form.match(/= readFormSignals\(\);/g)).toHaveLength(2);
    expect(form).toMatch(
      /void recordPasswordSignUpAction\(\{\s*userId: data\.user\.id,\s*trapFilled,\s*secondsToSubmit,\s*\}\)/,
    );
    expect(form).toMatch(
      /encodeSignupSignals\(\{\s*userId: data\.user\.id,\s*trapFilled,\s*secondsToSubmit,\s*\}\)/,
    );
    expect(form).not.toMatch(/await recordPasswordSign(Up|In)Action/);
    expect(form).not.toMatch(/if \([^)]*trap/i);

    // The email link, which is how most accounts are made, reports too: under
    // a key made from the address, and only once the link has been sent.
    expect(form).toMatch(
      /encodeSignupSignals\(\{\s*userId: null,\s*emailKey: await emailKeyOf\(email\),\s*trapFilled,\s*secondsToSubmit,\s*\}\)/,
    );
    const otpAt = form.indexOf("supabase.auth.signInWithOtp(");
    const linkReportAt = form.indexOf("userId: null,");
    expect(otpAt).toBeGreaterThan(-1);
    expect(linkReportAt).toBeGreaterThan(otpAt);
    expect(linkReportAt).toBeLessThan(form.indexOf("supabase.auth.signUp("));

    // The cookie goes to the callback route only, for a day at most: as long
    // as an emailed link can live.
    expect(form).toMatch(
      /document\.cookie = `\$\{SIGNUP_SIGNALS_COOKIE\}=\$\{reported\}; Path=\$\{SIGNUP_SIGNALS_COOKIE_PATH\}; Max-Age=\$\{SIGNUP_SIGNALS_COOKIE_MAX_AGE_SECONDS\}; SameSite=Lax; Secure`/,
    );
    expect(SIGNUP_SIGNALS_COOKIE_PATH).toBe("/auth/callback");
    expect(SIGNUP_SIGNALS_COOKIE_MAX_AGE_SECONDS).toBe(86_400);

    // The report is made only once sign-up has already succeeded, and the
    // call that creates the account comes before it.
    const signUpAt = form.indexOf("supabase.auth.signUp(");
    const reportAt = form.indexOf("void recordPasswordSignUpAction(");
    expect(signUpAt).toBeGreaterThan(-1);
    expect(reportAt).toBeGreaterThan(signUpAt);
  });

  it("keeps the trap out of reach of people: hidden from screen readers and the tab order, and not display:none", () => {
    const form = readFileSync(join(process.cwd(), "app/login/login-form.tsx"), "utf8");
    const start = form.indexOf("/* A trap for scripts.");
    expect(start).toBeGreaterThan(-1);
    const trap = form.slice(start, form.indexOf("</form>", start));
    // Last in the form, after the password field, so a password manager never
    // takes it for the username.
    expect(start).toBeGreaterThan(form.indexOf('name="password"'));
    // In both modes: the email link makes accounts from the sign-in view too.
    expect(form).not.toContain('{mode === "signup" && (');
    expect(trap).toContain('aria-hidden="true"');
    expect(trap).toContain("tabIndex={-1}");
    expect(trap).toContain('autoComplete="off"');
    expect(trap).toContain("ref={trapRef}");
    // Scripts skip a field hidden these ways, so the trap must not use them.
    expect(trap).not.toMatch(/display:\s*"none"|<input[^>]*type="hidden"|className="hidden/);
  });

  it("reports the trap as filled only when something was typed into it", () => {
    expect(trapWasFilled("")).toBe(false);
    expect(trapWasFilled("   ")).toBe(false);
    expect(trapWasFilled(undefined)).toBe(false);
    expect(trapWasFilled(null)).toBe(false);
    expect(trapWasFilled("https://example.com")).toBe(true);
  });

  it("writes the cookie value for one account and reads back only that exact shape", () => {
    const value = encodeSignupSignals({ userId: NEW_USER, trapFilled: true, secondsToSubmit: 41.4 });
    expect(value).toBe(`${NEW_USER.toLowerCase()}.1.41`);
    expect(decodeSignupSignals(value)).toEqual({
      userId: NEW_USER.toLowerCase(),
      trapFilled: true,
      secondsToSubmit: 41,
    });
    expect(
      decodeSignupSignals(
        encodeSignupSignals({ userId: NEW_USER, trapFilled: false, secondsToSubmit: null }),
      ),
    ).toEqual({ userId: NEW_USER.toLowerCase(), trapFilled: false, secondsToSubmit: null });
    expect(encodeSignupSignals({ userId: NEW_USER, trapFilled: false, secondsToSubmit: 1e9 })).toBe(
      `${NEW_USER.toLowerCase()}.0.86400`,
    );
    expect(encodeSignupSignals({ userId: "not-an-id", trapFilled: false, secondsToSubmit: 3 })).toBeNull();

    for (const bad of [
      undefined,
      null,
      "",
      "1.41",
      `${NEW_USER.toLowerCase()}.2.41`,
      `${NEW_USER.toLowerCase()}.1.-4`,
      `${NEW_USER.toLowerCase()}.1.99999`,
      `${NEW_USER.toLowerCase()}.1.41; Path=/`,
      `${"-".repeat(36)}.1.41`,
      "x".repeat(500),
    ]) {
      expect(decodeSignupSignals(bad)).toBeNull();
    }
  });

  it("is read by both sign-in paths, cleared, and offered only to the account it names", () => {
    const source = (file: string) => readFileSync(join(process.cwd(), file), "utf8");
    for (const file of ["app/auth/callback/route.ts", "app/login/email-link-actions.ts"]) {
      expect(source(file), file).toMatch(/await completeSignIn\(\{/);
    }
    const route = source("lib/auth/after-sign-in.ts");
    expect(route).toContain("decodeSignupSignals(signupSignalsCookie)");
    expect(route).toMatch(
      /setCookie\(SIGNUP_SIGNALS_COOKIE, "", \{\s*path: SIGNUP_SIGNALS_COOKIE_PATH,\s*maxAge: 0,\s*\}\)/,
    );
    expect(route).toMatch(
      /const reported = \(await signupSignalsAreFor\(signupSignals, \{ id: userId, email \}\)\)\s*\? signupSignals\s*: null;/,
    );
    expect(route).toContain("trapFilled: reported ? reported.trapFilled : null");
    expect(route).toContain("secondsToSubmit: reported ? reported.secondsToSubmit : null");
  });

  it("names an email link sign-up by a key made from the address, never the address", async () => {
    const key = await emailKeyOf("  New.Reader@Example.com ");
    expect(key).toMatch(/^m[0-9a-f]{32}$/);
    expect(key).toBe(await emailKeyOf("new.reader@example.com"));
    expect(key).not.toBe(await emailKeyOf("other.reader@example.com"));
    expect(await emailKeyOf("")).toBeNull();
    expect(await emailKeyOf(null)).toBeNull();

    const value = encodeSignupSignals({
      userId: null,
      emailKey: key,
      trapFilled: false,
      secondsToSubmit: 7,
    });
    expect(value).toBe(`${key}.0.7`);
    expect(value).not.toContain("example");
    expect(decodeSignupSignals(value)).toEqual({
      userId: null,
      emailKey: key,
      trapFilled: false,
      secondsToSubmit: 7,
    });
    expect(
      encodeSignupSignals({ userId: null, emailKey: "m123", trapFilled: false, secondsToSubmit: 7 }),
    ).toBeNull();
    expect(
      encodeSignupSignals({ userId: null, emailKey: null, trapFilled: false, secondsToSubmit: 7 }),
    ).toBeNull();
    expect(decodeSignupSignals(`m${"g".repeat(32)}.0.7`)).toBeNull();
    expect(decodeSignupSignals(`m${"a".repeat(31)}.0.7`)).toBeNull();
  });

  it("offers a cookie's signals only to the account it was left for", async () => {
    const byId = decodeSignupSignals(`${NEW_USER.toLowerCase()}.1.2`);
    expect(await signupSignalsAreFor(byId, { id: NEW_USER.toUpperCase(), email: null })).toBe(true);
    expect(await signupSignalsAreFor(byId, { id: SESSION_USER, email: "a@example.com" })).toBe(false);

    const key = await emailKeyOf("new.reader@example.com");
    const byEmail = decodeSignupSignals(`${key}.0.12`);
    expect(
      await signupSignalsAreFor(byEmail, { id: NEW_USER, email: "New.Reader@example.com" }),
    ).toBe(true);
    expect(
      await signupSignalsAreFor(byEmail, { id: NEW_USER, email: "someone.else@example.com" }),
    ).toBe(false);
    expect(await signupSignalsAreFor(byEmail, { id: NEW_USER, email: null })).toBe(false);
    expect(await signupSignalsAreFor(null, { id: NEW_USER, email: "a@example.com" })).toBe(false);
  });

  it("reports whole seconds since the form appeared, or nothing", () => {
    expect(secondsSince(1_000, 3_999)).toBe(2);
    expect(secondsSince(1_000, 1_000)).toBe(0);
    expect(secondsSince(5_000, 1_000)).toBe(0);
    expect(secondsSince(0, 1e12)).toBe(86_400);
    expect(secondsSince(null, 1_000)).toBeNull();
    expect(secondsSince(undefined, 1_000)).toBeNull();
  });
});

describe("recordPasswordSignInAction", () => {
  it("records a password sign-in for the session's account, after the response", async () => {
    signedIn("2026-01-01T00:00:00.000Z");
    await recordPasswordSignInAction();
    expect(recordSignIn).not.toHaveBeenCalled();
    await runAfterTasks();

    expect(steps).toEqual(["session", "claim", "sign-in"]);
    expect(claimRateLimitSlot).toHaveBeenCalledWith({
      bucket: "account-sign-in-record",
      max: 10,
      windowSeconds: 600,
    });
    expect(recordSignIn).toHaveBeenCalledWith({
      userId: SESSION_USER,
      email: "member@example.com",
      method: "password",
      signals: SIGNALS,
    });
  });

  it("does nothing without a session, and takes no account id from the caller", async () => {
    await (recordPasswordSignInAction as unknown as (id: string) => Promise<void>)(NEW_USER);
    await runAfterTasks();
    expect(claimRateLimitSlot).not.toHaveBeenCalled();
    expect(recordSignIn).not.toHaveBeenCalled();
  });

  it("does nothing when the rate limit refuses", async () => {
    signedIn("2026-01-01T00:00:00.000Z");
    claimRateLimitSlot.mockImplementation(async () => false);
    await recordPasswordSignInAction();
    await runAfterTasks();
    expect(recordSignIn).not.toHaveBeenCalled();
  });

  it("never throws", async () => {
    getUser.mockImplementation(async () => {
      throw new Error("auth down");
    });
    await expect(recordPasswordSignInAction()).resolves.toBeUndefined();
  });
});
