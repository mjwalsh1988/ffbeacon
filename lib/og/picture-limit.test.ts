/**
 * Every picture route outside picture-request.test.ts claims a slot from the
 * same limit before it reads or draws anything, and after it has refused a bad
 * address for free.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  allowed: true,
  claims: [] as unknown[],
  reads: 0,
  draws: 0,
}));

vi.mock("@/lib/rate-limit-actor", () => ({ resolveRateLimitActorKey: async () => "actor" }));
vi.mock("@/lib/supabase/server", () => {
  const client = () => ({
    rpc: async (name: string, args: unknown) => {
      state.claims.push([name, args]);
      return { data: state.allowed, error: null };
    },
    from: () => {
      state.reads += 1;
      throw new Error("no table read expected");
    },
  });
  return { createAdminClient: client, createCachedReadClient: client };
});
vi.mock("@/lib/og/headline-card", () => ({
  renderHeadlineCard: () => {
    state.draws += 1;
    return new Response("img");
  },
}));

import { GET as join } from "@/app/api/og/join/route";
import { GET as guide } from "@/app/api/og/guide/[slug]/route";
import { GET as page } from "@/app/api/og/page/[key]/route";
import { GET as waiverWire } from "@/app/api/og/waiver-wire/[week]/route";
import { GET as brief } from "@/app/api/og/brief/[slug]/route";
import { GET as relay } from "@/app/api/og/relay/[slug]/route";
import { GET as player } from "@/app/api/og/player/[slug]/route";
import { GET as rankings } from "@/app/api/og/rankings/[format]/route";
import { GET as signalCheck } from "@/app/api/og/signal-check/[shareId]/route";
import { GET as managerPulse } from "@/app/api/og/manager-pulse/[handle]/route";
import { GET as decisions } from "@/app/api/og/decisions/[league_id]/route";
import { GET as powerPulse } from "@/app/api/og/power-pulse/[league_id]/route";
import { GET as war } from "@/app/api/og/war/[league_id]/route";
import { GET as leaderboards } from "@/app/api/og/leaderboards/[league_id]/route";
import { GET as board } from "@/app/api/og/leaderboards/[league_id]/[board]/route";
import { GET as blueprint } from "@/app/api/og/blueprint/[league_id]/[roster_id]/route";
import { GET as blueprintShare } from "@/app/api/og/blueprint/[league_id]/[roster_id]/share/route";

const ID = "111111111111111111";

type Route<T> = (request: Request, context: { params: Promise<T> }) => Promise<Response>;
const call = <T,>(route: Route<T>, path: string, params: T) => () =>
  route(new Request(`http://test/api/og/${path}`), { params: Promise.resolve(params) });

beforeEach(() => {
  state.allowed = true;
  state.claims = [];
  state.reads = 0;
  state.draws = 0;
});

describe("the picture limit", () => {
  it.each([
    ["join", () => join(new Request("http://test/api/og/join"))],
    ["guide", call(guide, "guide/faab-strategy", { slug: "faab-strategy" })],
    ["fixed page", call(page, "page/home", { key: "home" })],
    ["waiver wire week", call(waiverWire, "waiver-wire/week-3", { week: "week-3" })],
    ["Brief article", call(brief, "brief/a-story", { slug: "a-story" })],
    ["Relay", call(relay, "relay/a-report", { slug: "a-report" })],
    ["Relay with a bad address", call(relay, "relay/A_B", { slug: "A_B" })],
    ["player", call(player, "player/a-player", { slug: "a-player" })],
    ["rankings", call(rankings, "rankings/redraft-ppr", { format: "redraft-ppr" })],
    ["rankings with a bad address", call(rankings, "rankings/A_B", { format: "A_B" })],
    ["Signal Check", call(signalCheck, "signal-check/abc", { shareId: "abc" })],
    ["Manager Pulse", call(managerPulse, "manager-pulse/someone", { handle: "someone" })],
    ["Manager Pulse with a bad handle", call(managerPulse, "manager-pulse/a%20b", { handle: "a b" })],
    ["Manager Decisions", call(decisions, `decisions/${ID}`, { league_id: ID })],
    ["Power Pulse", call(powerPulse, `power-pulse/${ID}`, { league_id: ID })],
    ["Positional WAR", call(war, `war/${ID}`, { league_id: ID })],
    ["Leaderboards", call(leaderboards, `leaderboards/${ID}`, { league_id: ID })],
    ["one leaderboard", call(board, `leaderboards/${ID}/points`, { league_id: ID, board: "points" })],
    ["Game Plan preview", call(blueprint, `blueprint/${ID}/1`, { league_id: ID, roster_id: "1" })],
    ["Game Plan tall picture", call(blueprintShare, `blueprint/${ID}/1/share`, { league_id: ID, roster_id: "1" })],
  ])("limits the %s picture before reading or drawing anything", async (_label, run) => {
    state.allowed = false;
    const res = await run();
    expect(res.status).toBe(429);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("retry-after")).toBe("60");
    expect(state.claims).toEqual([
      [
        "try_claim_rate_limit",
        { p_bucket: "og_league_pictures", p_key: "actor", p_max_requests: 60, p_window_seconds: 60 },
      ],
    ]);
    expect(state.reads).toBe(0);
    expect(state.draws).toBe(0);
  });

  it.each(["4x3", "1x1"])("keeps the Brief %s ratio as its own address", async (ratio) => {
    state.allowed = false;
    expect((await call(brief, `brief/a-story?ratio=${ratio}`, { slug: "a-story" })()).status).toBe(429);
  });

  it.each([
    ["an unknown guide", call(guide, "guide/nope", { slug: "nope" }), 404],
    ["an unknown fixed page", call(page, "page/nope", { key: "nope" }), 404],
    ["a Brief slug that is too long", call(brief, "brief/x", { slug: "x".repeat(97) }), 400],
    ["a player slug that is too long", call(player, "player/x", { slug: "x".repeat(97) }), 400],
    ["a share id that is too long", call(signalCheck, "signal-check/x", { shareId: "x".repeat(65) }), 400],
    ["a Decisions id with letters", call(decisions, "decisions/1a", { league_id: "1a" }), 400],
    ["a Decisions query", call(decisions, `decisions/${ID}?a=1`, { league_id: ID }), 308],
    ["a Power Pulse id with letters", call(powerPulse, "power-pulse/1a", { league_id: "1a" }), 400],
    ["a Power Pulse query", call(powerPulse, `power-pulse/${ID}?a=1`, { league_id: ID }), 308],
    ["a WAR id with letters", call(war, "war/1a", { league_id: "1a" }), 400],
    ["a WAR query", call(war, `war/${ID}?x=1`, { league_id: ID }), 308],
    ["a join query", () => join(new Request("http://test/api/og/join?x=1")), 308],
    ["a guide query", call(guide, "guide/faab-strategy?x=1", { slug: "faab-strategy" }), 308],
    ["a fixed page query", call(page, "page/home?x=1", { key: "home" }), 308],
    ["a waiver wire query", call(waiverWire, "waiver-wire/week-3?x=1", { week: "week-3" }), 308],
    ["a Brief query", call(brief, "brief/a-story?x=1", { slug: "a-story" }), 308],
    ["a Brief wide ratio", call(brief, "brief/a-story?ratio=16x9", { slug: "a-story" }), 308],
    ["a Relay query", call(relay, "relay/a-report?x=1", { slug: "a-report" }), 308],
    ["a player query", call(player, "player/a-player?x=1", { slug: "a-player" }), 308],
    ["a rankings query", call(rankings, "rankings/redraft-ppr?x=1", { format: "redraft-ppr" }), 308],
    ["a Signal Check query", call(signalCheck, "signal-check/abc?x=1", { shareId: "abc" }), 308],
    ["a Manager Pulse query", call(managerPulse, "manager-pulse/someone?x=1", { handle: "someone" }), 308],
    ["a Leaderboards id with letters", call(leaderboards, "leaderboards/1a", { league_id: "1a" }), 400],
    ["a Leaderboards query", call(leaderboards, `leaderboards/${ID}?a=1`, { league_id: ID }), 308],
    ["an unknown board", call(board, `leaderboards/${ID}/nope`, { league_id: ID, board: "nope" }), 404],
    ["a board query", call(board, `leaderboards/${ID}/points?a=1`, { league_id: ID, board: "points" }), 308],
    ["a Game Plan roster with letters", call(blueprint, `blueprint/${ID}/x`, { league_id: ID, roster_id: "x" }), 400],
    ["a Game Plan query", call(blueprintShare, `blueprint/${ID}/1/share?a=1`, { league_id: ID, roster_id: "1" }), 308],
  ])("answers %s without claiming a slot", async (_label, run, status) => {
    expect((await run()).status).toBe(status);
    expect(state.claims).toEqual([]);
  });
});
