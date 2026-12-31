import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const auth = { exchangeCodeForSession: vi.fn(), getUser: vi.fn() };
const recordSignIn = vi.fn();
const tasks: Array<() => Promise<void>> = [];

vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (task: () => Promise<void>) => {
    tasks.push(task);
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth,
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data:
              table === "user_preferences"
                ? { default_source_slug: "ffbeacon", default_format_config_id: "f1" }
                : { slug: "dynasty-ppr" },
          }),
        }),
      }),
    }),
  }),
}));
vi.mock("@/lib/account-tracking/record", () => ({
  loginMethodOf: () => "email",
  recordSignIn: (...args: unknown[]) => recordSignIn(...args),
}));
vi.mock("@/lib/account-tracking/signals", () => ({
  captureRequestSignals: async () => ({}),
}));
vi.mock("@/lib/analytics", () => ({
  AUTH_EVENT_COOKIE: "ff_auth_event",
  isGoogleAnalyticsEnabled: () => true,
}));

const USER = {
  id: "11111111-1111-1111-1111-111111111111",
  email: "reader@example.com",
  created_at: new Date().toISOString(),
  app_metadata: { provider: "google" },
};

function visit(query: string, cookie = "") {
  return GET(
    new NextRequest(`https://ffbeacon.com/auth/callback${query}`, { headers: { cookie } }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  tasks.length = 0;
  auth.exchangeCodeForSession.mockResolvedValue({ error: null });
  auth.getUser.mockResolvedValue({ data: { user: USER } });
});

describe("/auth/callback", () => {
  it("records the sign-in, sets the cookies and goes to a safe next", async () => {
    const response = await visit("?code=abc&next=/tools", `ffb_signup_signals=${USER.id}.1.7`);
    expect(response.headers.get("location")).toBe("https://ffbeacon.com/tools");
    expect(response.cookies.get("ff_auth_event")?.value).toBe("sign_up.google");
    expect(response.cookies.get("ffb_signup_signals")).toMatchObject({
      value: "",
      maxAge: 0,
      path: "/auth/callback",
    });
    expect(response.cookies.getAll().map((c) => c.value)).toEqual(
      expect.arrayContaining(["ffbeacon", "dynasty-ppr"]),
    );
    await Promise.all(tasks.map((task) => task()));
    expect(recordSignIn).toHaveBeenCalledWith(
      expect.objectContaining({ userId: USER.id, trapFilled: true, secondsToSubmit: 7 }),
    );
  });

  it("treats the account-linking flow as no sign-in and consumes its cookie", async () => {
    const response = await visit("?code=abc", "ff_oauth_return=%2Fmy-beacon%2Faccount");
    expect(response.headers.get("location")).toBe("https://ffbeacon.com/my-beacon/account");
    expect(response.cookies.get("ff_oauth_return")).toMatchObject({ value: "", maxAge: 0 });
    expect(response.cookies.get("ff_auth_event")).toBeUndefined();
    expect(tasks).toHaveLength(0);
  });

  it("never leaves the site", async () => {
    const response = await visit("?code=abc&next=//evil.example");
    expect(response.headers.get("location")).toBe("https://ffbeacon.com/");
  });

  it("says a canceled sign-in was canceled", async () => {
    const response = await visit("?error=access_denied&error_description=nope");
    expect(response.headers.get("location")).toBe("https://ffbeacon.com/login?error=canceled");
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it("returns a member who backed out of connecting to the account page", async () => {
    const response = await visit(
      "?error=access_denied",
      "ff_oauth_return=%2Fmy-beacon%2Faccount",
    );
    expect(response.headers.get("location")).toBe(
      "https://ffbeacon.com/my-beacon/account?connect_error=canceled",
    );
    expect(response.cookies.get("ff_oauth_return")).toMatchObject({ value: "", maxAge: 0 });
  });

  it("names an account already in use, never the provider's words", async () => {
    const response = await visit(
      "?error=server_error&error_code=identity_already_exists&error_description=Call+555",
      "ff_oauth_return=%2Fmy-beacon%2Faccount",
    );
    expect(response.headers.get("location")).toBe(
      "https://ffbeacon.com/my-beacon/account?connect_error=in_use",
    );
  });

  it("sends a signed-out reader with a stale linking cookie to sign in", async () => {
    auth.getUser.mockResolvedValue({ data: { user: null } });
    const response = await visit(
      "?error=access_denied",
      "ff_oauth_return=%2Fmy-beacon%2Faccount",
    );
    expect(response.headers.get("location")).toBe("https://ffbeacon.com/login?error=canceled");
  });

  it.each([
    ["a failed code exchange", "?code=abc"],
    ["a return with neither a code nor an error", ""],
  ])("returns a connecting member to the account page after %s", async (_name, query) => {
    auth.exchangeCodeForSession.mockResolvedValue({ error: { code: "otp_expired" } });
    const response = await visit(query, "ff_oauth_return=%2Fmy-beacon%2Faccount");
    expect(response.headers.get("location")).toBe(
      "https://ffbeacon.com/my-beacon/account?connect_error=failed",
    );
    expect(response.cookies.get("ff_oauth_return")).toMatchObject({ value: "", maxAge: 0 });
  });

  it("sends a link opened in another browser to the message that says so", async () => {
    auth.exchangeCodeForSession.mockResolvedValue({
      error: { code: "pkce_code_verifier_not_found" },
    });
    const response = await visit("?code=abc");
    expect(response.headers.get("location")).toBe(
      "https://ffbeacon.com/login?error=other_browser",
    );
  });
});

describe("/auth/callback after an email change link", () => {
  const ACCOUNT = "https://ffbeacon.com/my-beacon/account?email_change=";

  it.each([
    ["the first link", "?flow=email_change&message=Confirmation+link+accepted", "pending"],
    ["the second link", "?flow=email_change&code=abc", "done"],
    ["a spent link", "?flow=email_change&error=access_denied&error_code=otp_expired", "failed"],
  ])("says where the change stands after %s", async (_name, query, state) => {
    const response = await visit(query);
    expect(response.headers.get("location")).toBe(`${ACCOUNT}${state}`);
    expect(tasks).toHaveLength(0);
  });

  it("still reports the change when this browser cannot exchange the code", async () => {
    auth.exchangeCodeForSession.mockResolvedValue({ error: { code: "bad_code_verifier" } });
    auth.getUser.mockResolvedValue({ data: { user: null } });
    const response = await visit("?flow=email_change&code=abc");
    expect(response.headers.get("location")).toBe(
      "https://ffbeacon.com/login?error=email_change_done",
    );
  });

  it("does not call a spent email change link a sign-in link when signed out", async () => {
    auth.getUser.mockResolvedValue({ data: { user: null } });
    const response = await visit("?flow=email_change&error=access_denied&error_code=otp_expired");
    expect(response.headers.get("location")).toBe(
      "https://ffbeacon.com/login?error=email_change_failed",
    );
  });

  it("tells a signed-out reader that one link is left", async () => {
    auth.getUser.mockResolvedValue({ data: { user: null } });
    const response = await visit("?flow=email_change&message=Confirmation+link+accepted");
    expect(response.headers.get("location")).toBe(
      "https://ffbeacon.com/login?error=email_change_pending",
    );
  });
});
