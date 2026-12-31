/**
 * The form's per-network limit is claimed in one database call under a salted
 * hash of the client IP, never an unsalted one and never the account.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createHash, createHmac } from "node:crypto";

const m = vi.hoisted(() => ({
  rpc: vi.fn(),
  insert: vi.fn(),
  after: vi.fn(),
  claim: vi.fn(),
  send: vi.fn(),
  email: null as string | null,
}));
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: m.claim }));

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: m.after,
}));
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedJson: async () => null }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } }),
  createAdminClient: () => ({
    rpc: m.rpc,
    from: () => ({
      insert: (row: unknown) => {
        m.insert(row);
        return { select: () => ({ single: async () => ({ data: { id: "s1" }, error: null }) }) };
      },
    }),
  }),
}));
vi.mock("@/lib/email/send", () => ({ sendEmail: m.send }));
vi.mock("@/lib/email/layout", () => ({ EMAIL_SITE_URL: "http://test" }));
vi.mock("@/lib/email/guide-emails", () => ({
  buildAdminNotificationEmail: () => ({ html: "", text: "" }),
  buildAskerConfirmationEmail: () => ({ html: "", text: "" }),
  isContactPage: () => true,
}));
vi.mock("@/lib/guide/validate", () => ({
  validateSubmissionInput: () => ({
    ok: true,
    value: { pageKey: "contact", name: "N", email: m.email, question: "Q" },
  }),
}));

import { POST } from "./route";

const KEY = createHash("sha256").update("guide-submit:test-salt:203.0.113.7").digest("hex");

function req(extra: Record<string, string> = {}) {
  return new Request("http://test/api/guide/submit", {
    method: "POST",
    headers: { origin: "http://test", "x-real-ip": "203.0.113.7", ...extra },
    body: "{}",
  });
}

/** The limiter as the database applies it: five claims a window, per key. */
function fiveAWindow() {
  const used = new Map<string, number>();
  return async (_name: string, args: { p_key: string; p_max_requests: number }) => {
    const next = (used.get(args.p_key) ?? 0) + 1;
    used.set(args.p_key, next);
    return { data: next <= args.p_max_requests, error: null };
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("LEAGUE_SYNC_IP_SALT", "test-salt");
  m.rpc.mockImplementation(fiveAWindow());
  m.email = null;
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/guide/submit IP hash", () => {
  it("claims the salted network hash, even signed in, and stores none", async () => {
    const res = await POST(req());
    expect(res.status).toBe(200);
    expect(m.rpc).toHaveBeenCalledWith("try_claim_rate_limit", {
      p_bucket: "guide-submit-network",
      p_key: KEY,
      p_max_requests: 5,
      p_window_seconds: 600,
    });
    expect(m.insert.mock.calls[0][0]).not.toHaveProperty("ip_hash");
  });

  it("lets five of eight simultaneous messages through", async () => {
    const statuses = await Promise.all(Array.from({ length: 8 }, async () => (await POST(req())).status));
    expect(statuses.filter((s) => s === 200)).toHaveLength(5);
    expect(statuses.filter((s) => s === 429)).toHaveLength(3);
    expect(m.insert).toHaveBeenCalledTimes(5);
    expect(m.after).toHaveBeenCalledTimes(5);
  });

  it("refuses an oversized body before claiming a slot", async () => {
    const res = await POST(req({ "content-length": "32769" }));
    expect(res.status).toBe(413);
    expect((await res.json()).error).toContain("michael@ffbeacon.com");
    expect(m.rpc).not.toHaveBeenCalled();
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

describe("POST /api/guide/submit confirmation", () => {
  const run = async () => {
    m.email = "Reader@Example.com";
    expect((await POST(req())).status).toBe(200);
    await m.after.mock.calls[0][0]();
    return m.send.mock.calls.map(([mail]) => (mail as { to: string }).to);
  };

  it("is limited per address, by a key that holds no address", async () => {
    m.claim.mockResolvedValue(true);
    expect(await run()).toContain("Reader@Example.com");
    const key = createHmac("sha256", "test-salt")
      .update("guide-confirmation:reader@example.com")
      .digest("hex");
    expect(m.claim).toHaveBeenCalledWith(
      expect.objectContaining({ max: 3, windowSeconds: 86400, sharedKey: `email:${key}` }),
    );
  });

  it("is skipped over the limit, while the team still hears", async () => {
    m.claim.mockResolvedValue(false);
    const to = await run();
    expect(to).toHaveLength(1);
    expect(to).not.toContain("Reader@Example.com");
    expect(m.insert).toHaveBeenCalled();
  });
});

describe("POST /api/guide/submit team notice", () => {
  const run = async (first: unknown) => {
    m.email = "reader@example.com";
    m.claim.mockResolvedValue(false);
    m.send.mockResolvedValueOnce(first).mockResolvedValue({ ok: true, id: null });
    await POST(req());
    await m.after.mock.calls[0][0]();
    return m.send.mock.calls.map(([mail]) => (mail as { replyTo?: string }).replyTo);
  };

  it("tries once more without the reply address when it is refused", async () => {
    const sent = await run({ ok: false, skipped: false, error: "Resend error 422" });
    expect(sent).toEqual(["reader@example.com", undefined]);
  });

  it.each([
    ["delivered", { ok: true, id: "1" }],
    ["timed out", { ok: false, skipped: false, error: "send failed" }],
    ["failed at the provider", { ok: false, skipped: false, error: "Resend error 500" }],
    ["not configured", { ok: false, skipped: true }],
  ])("sends once when the first was %s", async (_name, first) => {
    expect(await run(first)).toHaveLength(1);
  });
});

describe("POST /api/guide/submit form kind", () => {
  const send = (body: object) =>
    POST(
      new Request("http://test/api/guide/submit", {
        method: "POST",
        headers: { origin: "http://test", "x-real-ip": "203.0.113.7" },
        body: JSON.stringify(body),
      }),
    );

  it.each([
    [{ kind: "question" }, "question"],
    [{ kind: "message" }, "message"],
    [{}, null],
    [{ kind: "other" }, null],
  ])("saves %o on a page with both forms as %s", async (body, kind) => {
    expect((await send(body)).status).toBe(200);
    expect(m.insert.mock.calls[0][0]).toMatchObject({ kind });
  });
});

describe("POST /api/guide/submit when the claim fails", () => {
  it("saves and emails nothing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    m.rpc.mockResolvedValue({ data: null, error: { message: "down" } });
    expect((await POST(req())).status).toBe(503);
    expect(m.insert).not.toHaveBeenCalled();
    expect(m.after).not.toHaveBeenCalled();
  });
});
