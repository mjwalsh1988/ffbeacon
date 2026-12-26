import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  EMAIL_LINK_COOKIE,
  EMAIL_LINK_EXPIRED_MESSAGE,
  EMAIL_LINK_MISSING_MESSAGE,
  EMAIL_LINK_NEXT_COOKIE,
} from "@/lib/auth/email-link";

const TOKEN = "c".repeat(56);
let jar: Map<string, string>;
let cleared: Array<{ name: string; options: unknown }>;

const auth = { verifyOtp: vi.fn(), getUser: vi.fn() };
const claimRateLimitSlot = vi.fn();
const completeSignIn = vi.fn();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string, options: unknown) => {
      if (value === "") cleared.push({ name, options });
      if (value === "") jar.delete(name);
      else jar.set(name, value);
    },
  }),
  headers: async () => new Headers(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth }) }));
vi.mock("@/lib/rate-limit-claim", () => ({
  claimRateLimitSlot: (...args: unknown[]) => claimRateLimitSlot(...args),
}));
vi.mock("@/lib/auth/after-sign-in", () => ({
  completeSignIn: (...args: unknown[]) => completeSignIn(...args),
}));

async function run() {
  const { confirmEmailLink } = await import("./email-link-actions");
  return confirmEmailLink();
}

const expired = { kind: "expired", message: EMAIL_LINK_EXPIRED_MESSAGE, signedIn: null };
const missing = { kind: "missing", message: EMAIL_LINK_MISSING_MESSAGE, signedIn: null };

/** A cookie is only removed when cleared at the path it was set on. */
const bothCleared = [EMAIL_LINK_COOKIE, EMAIL_LINK_NEXT_COOKIE].map((name) => ({
  name,
  options: { path: "/auth/callback/confirm", maxAge: 0 },
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  cleared = [];
  jar = new Map([
    [EMAIL_LINK_COOKIE, `email.${TOKEN}`],
    [EMAIL_LINK_NEXT_COOKIE, "/tools"],
  ]);
  claimRateLimitSlot.mockResolvedValue(true);
  auth.getUser.mockResolvedValue({ data: { user: null } });
  auth.verifyOtp.mockResolvedValue({
    data: { user: { id: "user-1", email: "reader@example.com" } },
    error: null,
  });
});

describe("confirmEmailLink", () => {
  it("refuses a bad type or token before a slot is claimed or Supabase is asked", async () => {
    for (const value of [`recovery.${TOKEN}`, "email.short", TOKEN, ""]) {
      jar.set(EMAIL_LINK_COOKIE, value);
      expect(await run(), value).toEqual(missing);
    }
    expect(claimRateLimitSlot).not.toHaveBeenCalled();
    expect(auth.verifyOtp).not.toHaveBeenCalled();
  });

  it("names whoever is signed in at the moment a link is missing or refused", async () => {
    auth.getUser.mockResolvedValue({ data: { user: { email: "now@example.com" } } });
    const signedIn = { email: "now@example.com" };
    auth.verifyOtp.mockResolvedValue({ data: { user: null }, error: { status: 403 } });
    expect(await run()).toEqual({ ...expired, signedIn });
    // The refusal cleared the cookies, as a second tab would find them.
    expect(await run()).toEqual({ ...missing, signedIn });
  });

  it("keeps the token when the rate limit refuses", async () => {
    claimRateLimitSlot.mockResolvedValue(false);
    expect((await run()).kind).toBe("retry");
    expect(claimRateLimitSlot).toHaveBeenCalledWith({
      bucket: "email-link-confirm",
      max: 30,
      windowSeconds: 600,
    });
    expect(auth.verifyOtp).not.toHaveBeenCalled();
    expect(cleared).toEqual([]);
    expect(jar.has(EMAIL_LINK_COOKIE)).toBe(true);
  });

  it("spends the token, runs the shared after sign-in steps and names the account", async () => {
    jar.set("ffb_signup_signals", "the-signals");
    expect(await run()).toEqual({ kind: "done", email: "reader@example.com", next: "/tools" });
    expect(auth.verifyOtp).toHaveBeenCalledWith({ token_hash: TOKEN, type: "email" });
    expect(completeSignIn).toHaveBeenCalledWith(
      expect.objectContaining({ isLinking: false, signupSignalsCookie: "the-signals" }),
    );
    expect(cleared).toEqual(bothCleared);
  });

  it("never returns a return path off the site", async () => {
    jar.set(EMAIL_LINK_NEXT_COOKIE, "//evil.example");
    expect(await run()).toMatchObject({ next: "/my-beacon" });
  });

  it("answers a used or expired token with the expired message and drops it", async () => {
    auth.verifyOtp.mockResolvedValue({ data: { user: null }, error: { status: 403 } });
    expect(await run()).toEqual(expired);
    expect(cleared).toEqual(bothCleared);
    expect(completeSignIn).not.toHaveBeenCalled();
  });

  it("keeps the token when Supabase cannot answer or says to slow down", async () => {
    for (const status of [429, 503, undefined]) {
      auth.verifyOtp.mockResolvedValue({ data: { user: null }, error: { status } });
      expect((await run()).kind, String(status)).toBe("retry");
    }
    expect(cleared).toEqual([]);
    expect(jar.get(EMAIL_LINK_COOKIE)).toBe(`email.${TOKEN}`);
  });
});
