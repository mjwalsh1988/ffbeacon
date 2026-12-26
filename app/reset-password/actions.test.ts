import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  RESET_COOKIE_PATH,
  RESET_TOKEN_COOKIE,
  RESET_VERIFIED_COOKIE,
} from "@/lib/password-reset";

const TOKEN = "a".repeat(56);
const GOOD_PASSWORD = "Abcdefg1!";

type Jar = Map<string, string>;
let jar: Jar;
const setCalls: Array<{
  name: string;
  value: string;
  options: Record<string, unknown>;
}> = [];

const auth = {
  verifyOtp: vi.fn(),
  getClaims: vi.fn(),
  updateUser: vi.fn(),
  signOut: vi.fn(),
};
const claimRateLimitSlot = vi.fn();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      jar.has(name) ? { name, value: jar.get(name) } : undefined,
    set: (name: string, value: string, options: Record<string, unknown>) => {
      setCalls.push({ name, value, options });
      if (value === "") jar.delete(name);
      else jar.set(name, value);
    },
  }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth }),
}));
vi.mock("@/lib/rate-limit-claim", () => ({
  claimRateLimitSlot: (...args: unknown[]) => claimRateLimitSlot(...args),
}));

function claimsFor(sub: string, methods: string[]) {
  return {
    data: {
      claims: {
        sub,
        email: "reader@example.com",
        amr: methods.map((method) => ({ method, timestamp: 1 })),
      },
    },
    error: null,
  };
}

async function run(newPassword: string) {
  const { resetPassword } = await import("./actions");
  return resetPassword({ newPassword });
}

beforeEach(() => {
  jar = new Map();
  setCalls.length = 0;
  vi.clearAllMocks();
  claimRateLimitSlot.mockResolvedValue(true);
  auth.verifyOtp.mockResolvedValue({
    data: { user: { id: "user-1", email: "reader@example.com" } },
    error: null,
  });
  auth.getClaims.mockResolvedValue({ data: null, error: null });
  auth.updateUser.mockResolvedValue({ error: null });
  auth.signOut.mockResolvedValue({ error: null });
});

describe("resetPassword", () => {
  it("turns down a weak password before the token is touched or a slot is claimed", async () => {
    jar.set(RESET_TOKEN_COOKIE, TOKEN);
    const result = await run("short");
    expect(result).toEqual({
      ok: false,
      error: "Password must be at least 8 characters.",
    });
    expect(claimRateLimitSlot).not.toHaveBeenCalled();
    expect(auth.verifyOtp).not.toHaveBeenCalled();
    expect(jar.get(RESET_TOKEN_COOKIE)).toBe(TOKEN);
  });

  it("does not spend the token when the rate limit refuses", async () => {
    jar.set(RESET_TOKEN_COOKIE, TOKEN);
    claimRateLimitSlot.mockResolvedValue(false);
    const result = await run(GOOD_PASSWORD);
    expect(result.ok).toBe(false);
    expect(auth.verifyOtp).not.toHaveBeenCalled();
    expect(jar.get(RESET_TOKEN_COOKIE)).toBe(TOKEN);
  });

  it("spends the token, saves the password, signs out other sessions and clears both cookies", async () => {
    jar.set(RESET_TOKEN_COOKIE, TOKEN);
    const result = await run(GOOD_PASSWORD);
    expect(result).toEqual({
      ok: true,
      email: "reader@example.com",
      othersSignedOut: true,
    });
    expect(auth.verifyOtp).toHaveBeenCalledWith({
      token_hash: TOKEN,
      type: "recovery",
    });
    expect(auth.updateUser).toHaveBeenCalledWith({ password: GOOD_PASSWORD });
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "others" });
    expect(jar.has(RESET_TOKEN_COOKIE)).toBe(false);
    expect(jar.has(RESET_VERIFIED_COOKIE)).toBe(false);
  });

  it("says the link has expired when Supabase refuses the token and nothing vouches for a session", async () => {
    jar.set(RESET_TOKEN_COOKIE, TOKEN);
    auth.verifyOtp.mockResolvedValue({
      data: { user: null },
      error: { code: "otp_expired", status: 403 },
    });
    auth.getClaims.mockResolvedValue(claimsFor("someone-else", ["otp"]));
    const result = await run(GOOD_PASSWORD);
    expect(result).toMatchObject({ ok: false, expired: true });
    expect(auth.updateUser).not.toHaveBeenCalled();
    expect(jar.has(RESET_TOKEN_COOKIE)).toBe(false);
  });

  it("keeps a marker for the account when Supabase refuses the password, so a second try needs no new email", async () => {
    jar.set(RESET_TOKEN_COOKIE, TOKEN);
    auth.updateUser.mockResolvedValueOnce({ error: { code: "weak_password" } });
    const first = await run(GOOD_PASSWORD);
    expect(first.ok).toBe(false);
    expect(first).not.toHaveProperty("expired", true);
    expect(jar.get(RESET_VERIFIED_COOKIE)).toBe("user-1");
    const marker = setCalls.find(
      (c) => c.name === RESET_VERIFIED_COOKIE && c.value === "user-1",
    );
    expect(marker?.options).toMatchObject({
      httpOnly: true,
      path: RESET_COOKIE_PATH,
      sameSite: "lax",
    });

    auth.getClaims.mockResolvedValue(claimsFor("user-1", ["otp"]));
    const second = await run("Zyxwvut9?");
    expect(second).toEqual({
      ok: true,
      email: "reader@example.com",
      othersSignedOut: true,
    });
    expect(auth.verifyOtp).toHaveBeenCalledTimes(1);
    expect(auth.updateUser).toHaveBeenLastCalledWith({ password: "Zyxwvut9?" });
  });

  it("ignores the marker when the signed-in account is a different one", async () => {
    jar.set(RESET_VERIFIED_COOKIE, "user-1");
    auth.getClaims.mockResolvedValue(claimsFor("user-2", ["otp"]));
    const result = await run(GOOD_PASSWORD);
    expect(result).toMatchObject({ ok: false, expired: true });
    expect(auth.updateUser).not.toHaveBeenCalled();
    expect(jar.has(RESET_VERIFIED_COOKIE)).toBe(false);
  });

  it("never saves a password for a plain signed-in session with no token and no marker", async () => {
    auth.getClaims.mockResolvedValue(claimsFor("user-1", ["otp"]));
    const result = await run(GOOD_PASSWORD);
    expect(result).toMatchObject({ ok: false, expired: true });
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("ignores the marker for a session made with a password or a provider, since page script could have written the marker", async () => {
    for (const methods of [["password"], ["oauth"], []]) {
      jar.set(RESET_VERIFIED_COOKIE, "user-1");
      auth.getClaims.mockResolvedValue(claimsFor("user-1", methods));
      const result = await run(GOOD_PASSWORD);
      expect(result, methods.join()).toMatchObject({
        ok: false,
        expired: true,
      });
    }
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("keeps the token when the auth service fails, so the reader can try again without a new email", async () => {
    jar.set(RESET_TOKEN_COOKIE, TOKEN);
    for (const error of [
      { status: 429 },
      { status: 503 },
      { status: 0 },
      { name: "AuthRetryableFetchError" },
    ]) {
      auth.verifyOtp.mockResolvedValue({ data: { user: null }, error });
      const result = await run(GOOD_PASSWORD);
      expect(result.ok).toBe(false);
      expect(result).not.toHaveProperty("expired", true);
      expect(jar.get(RESET_TOKEN_COOKIE)).toBe(TOKEN);
    }
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("says so when the other sessions could not be signed out", async () => {
    jar.set(RESET_TOKEN_COOKIE, TOKEN);
    auth.signOut.mockResolvedValue({ error: { code: "unexpected_failure" } });
    const result = await run(GOOD_PASSWORD);
    expect(result).toMatchObject({ ok: true, othersSignedOut: false });
  });

  it("does not hand a malformed token to Supabase", async () => {
    jar.set(RESET_TOKEN_COOKIE, "not a token <script>");
    const result = await run(GOOD_PASSWORD);
    expect(result).toMatchObject({ ok: false, expired: true });
    expect(auth.verifyOtp).not.toHaveBeenCalled();
  });
});
