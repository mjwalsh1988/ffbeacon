import { beforeEach, describe, expect, it, vi } from "vitest";
import { completeSignIn } from "./after-sign-in";

const recordSignIn = vi.fn();
const tasks: Array<() => Promise<void>> = [];

vi.mock("next/server", () => ({
  after: (task: () => Promise<void>) => {
    tasks.push(task);
  },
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

const LONG_AGO = "2026-01-01T00:00:00Z";
const USER = {
  id: "11111111-1111-1111-1111-111111111111",
  email: "reader@example.com",
  created_at: LONG_AGO,
  email_confirmed_at: LONG_AGO,
  app_metadata: { provider: "email" },
};

const supabase = {
  auth: { getUser: async () => ({ data: { user: USER } }) },
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
} as unknown as Parameters<typeof completeSignIn>[0]["supabase"];

beforeEach(() => {
  vi.clearAllMocks();
  tasks.length = 0;
});

describe("completeSignIn for a returning account", () => {
  it("reports a sign-in and ignores signals left for another account", async () => {
    const setCookie = vi.fn();
    await completeSignIn({
      supabase,
      requestHeaders: new Headers(),
      signupSignalsCookie: "22222222-2222-2222-2222-222222222222.1.7",
      isLinking: false,
      setCookie,
    });
    expect(setCookie).toHaveBeenCalledWith("ff_auth_event", "login.email", expect.anything());
    // Cleared all the same, at the path it was written for.
    expect(setCookie).toHaveBeenCalledWith("ffb_signup_signals", "", {
      path: "/auth/callback",
      maxAge: 0,
    });
    await Promise.all(tasks.map((task) => task()));
    expect(recordSignIn).toHaveBeenCalledWith(
      expect.objectContaining({ userId: USER.id, trapFilled: null, secondsToSubmit: null }),
    );
  });
});
