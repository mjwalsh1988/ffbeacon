/**
 * Writing down a sign-up and a sign-in.
 *
 * Pinned here: nothing in this file can throw into a sign-in, every write has
 * a deadline, the only sign-up write is the fill-only-null database function,
 * and the method of a sign-in is read from the identity that was just used.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  ensureSignupRecord,
  loginMethodOf,
  lookUpAccount,
  recordSignIn,
} from "@/lib/account-tracking/record";
import type { RequestSignals } from "@/lib/account-tracking/signals";

const USER = "11111111-1111-4111-8111-111111111111";
const SIGNALS: RequestSignals = {
  addressHash: "a".repeat(64),
  country: "US",
  networkNumber: 7922,
  userAgent: "Mozilla/5.0 (test)",
};

function okFetch() {
  const fetchMock = vi.fn(
    async (_url: string, _init: RequestInit) => new Response(null, { status: 204 }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SUPABASE_SECRET_KEY", "test-secret");
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("ensureSignupRecord", () => {
  it("offers the signals to the fill-only-null function, with the secret key and a deadline", async () => {
    const fetchMock = okFetch();
    const ok = await ensureSignupRecord({
      userId: USER,
      email: "someone@mailinator.com",
      signals: SIGNALS,
      trapFilled: true,
      secondsToSubmit: 1.6,
    });

    expect(ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://example.supabase.co/rest/v1/rpc/ensure_account_signup_record");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).apikey).toBe("test-secret");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(String(init.body))).toEqual({
      p_user_id: USER,
      p_email_disposable: true,
      p_address_hash: SIGNALS.addressHash,
      p_country: "US",
      p_network_number: 7922,
      p_user_agent: "Mozilla/5.0 (test)",
      p_trap_filled: true,
      p_seconds_to_submit: 2,
    });
  });

  it("sends no email address, only whether its domain is disposable", async () => {
    const fetchMock = okFetch();
    await ensureSignupRecord({ userId: USER, email: "person@gmail.com", signals: SIGNALS });
    const body = String(fetchMock.mock.calls[0][1].body);
    expect(body).not.toContain("person@gmail.com");
    expect(JSON.parse(body).p_email_disposable).toBe(false);
    expect(JSON.parse(body).p_trap_filled).toBeNull();
    expect(JSON.parse(body).p_seconds_to_submit).toBeNull();
  });

  it("leaves the disposable flag null when there is no email to check", async () => {
    const fetchMock = okFetch();
    await ensureSignupRecord({ userId: USER, email: null, signals: SIGNALS });
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body)).p_email_disposable).toBeNull();
  });

  it("writes nothing for something that is not an account id", async () => {
    const fetchMock = okFetch();
    expect(await ensureSignupRecord({ userId: "1 or 1=1", email: null, signals: SIGNALS })).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never throws: network down, an error answer, a timeout, no configuration", async () => {
    const args = { userId: USER, email: "a@b.example", signals: SIGNALS };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      }),
    );
    await expect(ensureSignupRecord(args)).resolves.toBe(false);

    vi.stubGlobal("fetch", vi.fn(async () => new Response("nope", { status: 500 })));
    await expect(ensureSignupRecord(args)).resolves.toBe(false);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new DOMException("The operation timed out.", "TimeoutError");
      }),
    );
    await expect(ensureSignupRecord(args)).resolves.toBe(false);

    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    const fetchMock = okFetch();
    await expect(ensureSignupRecord(args)).resolves.toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("recordSignIn", () => {
  it("ensures the sign-up record first, then records the login", async () => {
    const fetchMock = okFetch();
    await recordSignIn({ userId: USER, email: "person@gmail.com", method: "google", signals: SIGNALS });

    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
      "https://example.supabase.co/rest/v1/rpc/ensure_account_signup_record",
      "https://example.supabase.co/rest/v1/rpc/record_account_login",
    ]);
    expect(JSON.parse(String(fetchMock.mock.calls[1][1].body))).toEqual({
      p_user_id: USER,
      p_method: "google",
      p_address_hash: SIGNALS.addressHash,
      p_country: "US",
      p_network_number: 7922,
      p_user_agent: "Mozilla/5.0 (test)",
    });
  });

  it("still records the login when the sign-up record could not be ensured", async () => {
    const fetchMock = vi.fn(async (url: string, _init: RequestInit) =>
      url.endsWith("ensure_account_signup_record")
        ? new Response("nope", { status: 500 })
        : new Response(null, { status: 204 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    await recordSignIn({ userId: USER, email: null, method: "password", signals: SIGNALS });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("never throws", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      }),
    );
    await expect(
      recordSignIn({ userId: USER, email: null, method: "discord", signals: SIGNALS }),
    ).resolves.toBeUndefined();
    await expect(
      recordSignIn({
        userId: null as unknown as string,
        email: null,
        method: "discord",
        signals: SIGNALS,
      }),
    ).resolves.toBeUndefined();
  });
});

describe("loginMethodOf", () => {
  it("names the identity that signed in most recently, not the primary provider", () => {
    expect(
      loginMethodOf({
        app_metadata: { provider: "google" },
        identities: [
          { provider: "google", last_sign_in_at: "2026-11-01T00:00:00.000Z" },
          { provider: "discord", last_sign_in_at: "2026-11-28T00:00:00.000Z" },
        ],
      }),
    ).toBe("discord");
  });

  it("calls an email identity an email link", () => {
    expect(
      loginMethodOf({
        app_metadata: { provider: "email" },
        identities: [{ provider: "email", last_sign_in_at: "2026-11-28T00:00:00.000Z" }],
      }),
    ).toBe("magic_link");
  });

  it("falls back to the primary provider, and to unknown", () => {
    expect(loginMethodOf({ app_metadata: { provider: "google" }, identities: [] })).toBe("google");
    expect(loginMethodOf({ app_metadata: { provider: "github" }, identities: null })).toBe("unknown");
    expect(loginMethodOf({})).toBe("unknown");
  });
});

describe("lookUpAccount", () => {
  it("reads the account with the service key and returns its email and creation time", async () => {
    const fetchMock = vi.fn(
      async (_url: string, _init: RequestInit) =>
        new Response(
          JSON.stringify({ id: USER, email: "new@example.com", created_at: "2026-11-28T12:00:00.000Z" }),
          { status: 200 },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);
    expect(await lookUpAccount(USER)).toEqual({
      email: "new@example.com",
      createdAtMs: Date.parse("2026-11-28T12:00:00.000Z"),
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`https://example.supabase.co/auth/v1/admin/users/${USER}`);
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer test-secret");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("returns null for a malformed id without asking, for a missing account, and on failure", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await lookUpAccount("../../admin/users")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await lookUpAccount(USER)).toBeNull();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      }),
    );
    expect(await lookUpAccount(USER)).toBeNull();
  });
});
