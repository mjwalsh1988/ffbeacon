/**
 * The form's per-network limit is counted and stored as a salted hash of the
 * client IP, never an unsalted one and never the account.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createHash } from "node:crypto";

const m = vi.hoisted(() => ({
  countEq: vi.fn(),
  count: vi.fn(),
  insert: vi.fn(),
  after: vi.fn(),
}));

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: m.after,
}));
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedJson: async () => null }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } }),
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: (column: string, value: string) => {
          m.countEq(column, value);
          return { gte: async () => ({ count: m.count() }) };
        },
      }),
      insert: (row: unknown) => {
        m.insert(row);
        return { select: () => ({ single: async () => ({ data: { id: "s1" }, error: null }) }) };
      },
    }),
  }),
}));
vi.mock("@/lib/email/send", () => ({ sendEmail: vi.fn() }));
vi.mock("@/lib/email/layout", () => ({ EMAIL_SITE_URL: "http://test" }));
vi.mock("@/lib/email/guide-emails", () => ({
  buildAdminNotificationEmail: vi.fn(),
  buildAskerConfirmationEmail: vi.fn(),
  isContactMessage: () => true,
}));
vi.mock("@/lib/guide/validate", () => ({
  validateSubmissionInput: () => ({
    ok: true,
    value: { pageKey: "contact", name: "N", email: null, question: "Q" },
  }),
}));

import { POST } from "./route";

const KEY = createHash("sha256").update("guide-submit:test-salt:203.0.113.7").digest("hex");

function req() {
  return new Request("http://test/api/guide/submit", {
    method: "POST",
    headers: { origin: "http://test", "x-real-ip": "203.0.113.7" },
    body: "{}",
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("LEAGUE_SYNC_IP_SALT", "test-salt");
  m.count.mockReturnValue(0);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/guide/submit IP hash", () => {
  it("counts and stores the same salted hash, even signed in", async () => {
    const res = await POST(req());
    expect(res.status).toBe(200);
    expect(m.countEq).toHaveBeenCalledWith("ip_hash", KEY);
    expect(m.insert).toHaveBeenCalledWith(expect.objectContaining({ ip_hash: KEY }));
  });

  it("refuses the sixth message in the window", async () => {
    m.count.mockReturnValue(5);
    const res = await POST(req());
    expect(res.status).toBe(429);
    expect(m.insert).not.toHaveBeenCalled();
  });

  it("answers in words, saving and emailing nothing, when production has no salt", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("LEAGUE_SYNC_IP_SALT", undefined);
    vi.stubEnv("SIGNAL_SCOUT_IP_SALT", undefined);
    const res = await POST(req());
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      ok: false,
      error: "We could not send your message. Please try again, or email michael@ffbeacon.com.",
    });
    expect(m.insert).not.toHaveBeenCalled();
    expect(m.after).not.toHaveBeenCalled();
  });
});
