import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as syncLeague } from "@/app/api/leagues/[league_id]/sync/route";
import { POST as warmLeague } from "@/app/api/leagues/[league_id]/warm/route";
import { POST as submitQuestion } from "@/app/api/guide/submit/route";
import { POST as vote } from "@/app/api/games/would-you-rather/vote/route";
import { POST as startRound } from "@/app/api/games/signal-scout/round/route";
import { guardRequest } from "@/lib/long-shot/route-helpers";
import { syncMemberLeague } from "@/lib/sleeper-leagues/sync-member-league";

const m = vi.hoisted(() => ({
  state: "suspended" as "suspended" | "guest",
  admin: vi.fn(),
  sync: vi.fn(async () => ({ ok: true as const, cached: true })),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/account-tracking/reader-access", () => ({
  readerAccess: async () => ({ state: m.state, userId: "u1" }),
  suspendedRefusal: async () => (m.state === "suspended" ? "suspended message" : null),
  suspendedJson: async () =>
    m.state === "suspended" ? Response.json({ code: "suspended" }, { status: 403 }) : null,
}));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: m.admin,
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
  }),
}));
vi.mock("@/lib/league-on-demand-sync", () => ({
  LEAGUE_SYNC_COOLDOWN_SECONDS: 5,
  syncLeagueOnDemand: m.sync,
}));
vi.mock("@/lib/rate-limit-actor", () => ({ resolveRateLimitActorKey: async () => "ip:x" }));

const headers = { "x-requested-with": "ff-beacon", origin: "http://test" };
const post = (body: unknown = {}) =>
  new Request("http://test/api", { method: "POST", headers, body: JSON.stringify(body) });
const league = { params: Promise.resolve({ league_id: "123" }) };

beforeEach(() => {
  vi.clearAllMocks();
  m.state = "suspended";
});

describe("a suspended account at the route handlers", () => {
  it("cannot sync or warm a league, and nothing is read", async () => {
    expect((await syncLeague(post(), league)).status).toBe(403);
    expect((await warmLeague(post(), league)).status).toBe(403);
    expect(m.sync).not.toHaveBeenCalled();
    expect(m.admin).not.toHaveBeenCalled();
  });

  it("leaves a guest sync unchanged", async () => {
    m.state = "guest";
    expect((await syncLeague(post(), league)).status).toBe(200);
    expect(m.sync).toHaveBeenCalledTimes(1);
  });

  it("cannot vote or start a round, and is not given a guest identity", async () => {
    for (const res of [
      await vote(post({ tradeId: "11111111-1111-4111-8111-111111111111", side: "a" })),
      await startRound(post()),
    ]) {
      expect(res.status).toBe(403);
      expect((await res.json()).error).toBe("suspended");
      expect(res.headers.get("set-cookie")).toBeNull();
    }
    expect(m.admin).not.toHaveBeenCalled();
  });

  it("is refused by the Long Shot guard", async () => {
    const guarded = await guardRequest(post());
    expect(guarded.ok).toBe(false);
    if (!guarded.ok) expect(await guarded.response.json()).toEqual({ error: "suspended" });
    expect(m.admin).not.toHaveBeenCalled();
  });

  it("cannot sync from a tool", async () => {
    const result = await syncMemberLeague(
      { sleeperLeagueId: "1", sleeperUserId: "2" },
      { actorRequestUrl: "http://test", actorKeyFailedLog: "x", withBudget: false },
    );
    expect(result).toEqual({ ok: false, error: "suspended message" });
    expect(m.sync).not.toHaveBeenCalled();
  });

  it("cannot post a Signal Guide question", async () => {
    const res = await submitQuestion(
      post({ pageKey: "rankings", name: "A Reader", question: "Where is the tier list?" }),
    );
    expect(res.status).toBe(403);
    expect(m.admin).not.toHaveBeenCalled();
  });
});
