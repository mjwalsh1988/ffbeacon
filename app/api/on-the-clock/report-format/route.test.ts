import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createHash } from "node:crypto";

const m = vi.hoisted(() => ({
  signedIn: vi.fn(),
  rpc: vi.fn(),
  createAdmin: vi.fn(),
  validate: vi.fn(),
  after: vi.fn(),
  sendEmail: vi.fn(),
}));

// An active reader: suspension has its own tests (suspended-routes.test.ts).
vi.mock("@/lib/account-tracking/reader-access", () => ({
  readerAccess: async () => ({ state: "active", userId: "u1" }),
  suspendedRefusal: async () => null,
  suspendedJson: async () => null,
}));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: m.after,
}));
vi.mock("@/lib/league-reader", () => ({ leagueReaderSignedIn: m.signedIn }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: m.createAdmin }));
vi.mock("@/lib/email/send", () => ({ sendEmail: m.sendEmail }));
vi.mock("@/lib/email/report-emails", () => ({
  buildFormatReportEmail: () => ({ html: "", text: "" }),
}));
vi.mock("@/lib/on-the-clock/report-validate", () => ({ validateFormatReportInput: m.validate }));

import { POST } from "./route";

const REFUSAL = { ok: false, error: "Sign in to use On The Clock." };

function req(body: unknown, headers: Record<string, string> = { origin: "http://test" }) {
  return new Request("http://test/api/on-the-clock/report-format", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  m.signedIn.mockResolvedValue(true);
  m.rpc.mockResolvedValue({ data: true, error: null });
  m.createAdmin.mockReturnValue({ rpc: m.rpc });
  m.validate.mockReturnValue({ ok: true, value: { leagueName: "L", reporterEmail: "a@b.co" } });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/on-the-clock/report-format", () => {
  it("blocks a cross-origin request before reading the session", async () => {
    const res = await POST(req({}, { origin: "http://other" }));
    expect(res.status).toBe(403);
    expect(m.signedIn).not.toHaveBeenCalled();
  });

  it("answers the honeypot as before without reading the session", async () => {
    const res = await POST(req({ company: "bot" }));
    expect(res.status).toBe(400);
    expect((await res.json()).ok).toBe(false);
    expect(m.signedIn).not.toHaveBeenCalled();
  });

  it("answers invalid input with 400 without reading the session", async () => {
    m.validate.mockReturnValue({ ok: false, error: "Bad input." });
    const res = await POST(req({}));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: "Bad input." });
    expect(m.signedIn).not.toHaveBeenCalled();
  });

  it("refuses a signed-out caller with no claim, database call or email", async () => {
    m.signedIn.mockResolvedValue(false);
    const res = await POST(req({}));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual(REFUSAL);
    expect(m.createAdmin).not.toHaveBeenCalled();
    expect(m.rpc).not.toHaveBeenCalled();
    expect(m.after).not.toHaveBeenCalled();
  });

  it("accepts a signed-in report in the order validate, session, claim, work", async () => {
    const res = await POST(req({}));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(m.rpc).toHaveBeenCalledWith(
      "try_claim_rate_limit",
      expect.objectContaining({
        p_bucket: "otc_report_format",
        p_max_requests: 4,
        p_window_seconds: 600,
      }),
    );
    const order = [m.validate, m.signedIn, m.rpc, m.after].map(
      (fn) => fn.mock.invocationCallOrder[0]!,
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("counts a salted hash of the address, with its own purpose", async () => {
    vi.stubEnv("LEAGUE_SYNC_IP_SALT", "test-salt");
    await POST(req({}, { origin: "http://test", "x-real-ip": "203.0.113.7" }));
    const key = createHash("sha256").update("report-format:test-salt:203.0.113.7").digest("hex");
    expect(m.rpc).toHaveBeenCalledWith("try_claim_rate_limit", expect.objectContaining({ p_key: key }));
  });

  it("answers 503 with no claim or email when production has no salt", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("LEAGUE_SYNC_IP_SALT", undefined);
    vi.stubEnv("SIGNAL_SCOUT_IP_SALT", undefined);
    const res = await POST(req({}));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, error: "Try again in a moment." });
    expect(m.rpc).not.toHaveBeenCalled();
    expect(m.after).not.toHaveBeenCalled();
  });
});
