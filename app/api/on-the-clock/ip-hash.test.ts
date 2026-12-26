/**
 * Every On The Clock limit is counted against a salted hash of the client IP.
 * The six routes run with the real hash and the real limit wrappers; the
 * database is faked at its rpc call, which is where a value would be stored.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createHash } from "node:crypto";

const { rpcMock, performDraftSyncMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
  performDraftSyncMock: vi.fn(),
}));

vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedJson: async () => null }));
vi.mock("@/lib/league-reader", () => ({ leagueReaderSignedIn: async () => true }));
vi.mock("@/lib/supabase/server", () => {
  // Every table read finds no row, so the snapshot route takes its create path.
  const builder = {
    select: () => builder,
    eq: () => builder,
    maybeSingle: async () => ({ data: null, error: null }),
  };
  return { createAdminClient: () => ({ rpc: rpcMock, from: () => builder }) };
});
vi.mock("@/lib/on-the-clock/settings", () => ({
  readOnTheClockSettings: async () => ({ ok: true, settings: {
    feature: { enabled: true },
    sync: { cooldownSeconds: 30, lockSeconds: 15, autoRefreshEnabled: true, autoRefreshSeconds: 60 },
    limits: { maxActiveLeagues: 10 },
    marginal: { maxCandidates: 10 },
  } }),
}));
vi.mock("@/lib/on-the-clock/sleeper-sync", () => ({ performDraftSync: performDraftSyncMock }));
vi.mock("@/lib/on-the-clock/draft-snapshot", () => ({
  getOrCreateDraftSnapshot: async () => ({ status: "no-board" }),
}));

import { GET as leagues } from "./leagues/route";
import { GET as draft } from "./draft/route";
import { GET as snapshot } from "./draft/snapshot/route";
import { POST as sync } from "./draft/sync/route";
import { GET as transactions } from "./transactions/route";
import { POST as pulse } from "./pulse/route";

const ADDRESS = "203.0.113.7";
const SALT = "test-salt";
const KEY = createHash("sha256").update(`on-the-clock:${SALT}:${ADDRESS}`).digest("hex");

const HEADERS = { "x-requested-with": "ff-beacon", "x-real-ip": ADDRESS };
const BASE = "http://test/api/on-the-clock";

const get = (path: string) => new Request(`${BASE}/${path}`, { headers: HEADERS });
const post = (path: string, body: unknown) =>
  new Request(`${BASE}/${path}`, { method: "POST", headers: HEADERS, body: JSON.stringify(body) });

/** Each route, the request that reaches its limit, and what it asks to count. */
const ROUTES = [
  {
    name: "leagues",
    run: () => leagues(get("leagues?username=Mike&season=2026")),
    stored: { p_ip_key: KEY },
    failure: 503,
  },
  {
    name: "snapshot",
    run: () => snapshot(get("draft/snapshot?draft_id=123")),
    stored: { p_ip_key: KEY },
    failure: 503,
  },
  {
    name: "transactions",
    run: () => transactions(get("transactions?league_id=456")),
    stored: { p_ip_key: KEY },
    failure: 503,
  },
  {
    name: "sync",
    run: () => sync(post("draft/sync", { draft_id: "123" })),
    stored: { p_ip_key: `sync:${KEY}` },
    failure: 429,
  },
  {
    name: "pulse",
    run: () => pulse(post("pulse", { draftId: "123" })),
    stored: { p_ip_key: `pulse:${KEY}` },
    failure: 429,
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("LEAGUE_SYNC_IP_SALT", SALT);
  // Refuse every claim, so no route goes on to Sleeper or the projections.
  rpcMock.mockResolvedValue({ data: false, error: null });
  performDraftSyncMock.mockResolvedValue({ status: "rate-limited", cache: null });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("On The Clock limit keys", () => {
  it.each(ROUTES)("$name counts the hash, never the address", async ({ run, stored }) => {
    await run();
    expect(rpcMock).toHaveBeenCalledWith(expect.any(String), expect.objectContaining(stored));
    expect(JSON.stringify(rpcMock.mock.calls)).not.toContain(ADDRESS);
  });

  it("draft hands the sync the same hash the shared Sleeper budget uses", async () => {
    await draft(get("draft?draft_id=123"));
    expect(performDraftSyncMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ ipKey: KEY }),
    );
  });

  it("sync hands the sync the unprefixed hash for the shared Sleeper budget", async () => {
    rpcMock.mockResolvedValue({ data: true, error: null });
    await sync(post("draft/sync", { draft_id: "123" }));
    expect(performDraftSyncMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ ipKey: KEY }),
    );
  });
});

describe("On The Clock with no salt in production", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("LEAGUE_SYNC_IP_SALT", undefined);
    vi.stubEnv("SIGNAL_SCOUT_IP_SALT", undefined);
  });

  it.each(ROUTES)("$name refuses with an answer and stores nothing", async ({ run, failure }) => {
    const res = await run();
    expect(res.status).toBe(failure);
    expect((await res.json()).error).toBeTruthy();
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("draft answers 502 and never syncs", async () => {
    const res = await draft(get("draft?draft_id=123"));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "Try again in a moment." });
    expect(performDraftSyncMock).not.toHaveBeenCalled();
  });
});
