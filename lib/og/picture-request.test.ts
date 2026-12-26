import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  sources: [{ slug: "ffbeacon" }] as Array<{ slug: string }>,
  allowed: true,
  limitError: null as null | { message: string },
  claims: 0,
}));

vi.mock("@/lib/source", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/source")>()),
  getAvailableSources: async () => state.sources,
}));
vi.mock("@/lib/rate-limit-actor", () => ({ resolveRateLimitActorKey: async () => "actor" }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    rpc: async () => {
      state.claims += 1;
      return { data: state.allowed, error: state.limitError };
    },
    from: () => {
      throw new Error("no table read expected");
    },
  }),
}));

import { GET as leagueCard } from "@/app/api/og/league/[league_id]/route";
import { GET as teamCard } from "@/app/api/og/team/[league_id]/[roster_id]/route";
import { GET as matchupCard } from "@/app/api/og/matchup/[league_id]/[week]/[roster_id]/route";
import { GET as matchupShare } from "@/app/api/og/matchup/[league_id]/[week]/[roster_id]/share/route";

const ID = "111111111111111111";
const request = (path: string) => new Request(`http://test${path}`);
const at = <T,>(params: T) => ({ params: Promise.resolve(params) });

const league = (query = "", id = ID) =>
  leagueCard(request(`/api/og/league/${id}${query}`), at({ league_id: id }));
const team = (query = "", roster = "3") =>
  teamCard(request(`/api/og/team/${ID}/${roster}${query}`), at({ league_id: ID, roster_id: roster }));
const matchup = (query = "", week = "2", roster = "3") =>
  matchupCard(
    request(`/api/og/matchup/${ID}/${week}/${roster}${query}`),
    at({ league_id: ID, week, roster_id: roster }),
  );
const share = (query = "", week = "2") =>
  matchupShare(
    request(`/api/og/matchup/${ID}/${week}/3/share${query}`),
    at({ league_id: ID, week, roster_id: "3" }),
  );

beforeEach(() => {
  state.sources = [{ slug: "ffbeacon" }];
  state.allowed = true;
  state.limitError = null;
  state.claims = 0;
});

describe("league picture addresses", () => {
  it.each([
    ["a league id with letters", () => league("", "12abc")],
    ["a team number with a tail", () => team("", "3abc")],
    ["a team number with a leading zero", () => team("", "03")],
    ["a team number past the ceiling", () => team("", "65")],
    ["a week with a tail", () => matchup("", "2abc")],
    ["a matchup roster with a tail", () => matchup("", "2", "3x")],
    ["a tall picture week with a tail", () => share("", "2abc")],
  ])("refuses %s", async (_label, call) => {
    expect((await call()).status).toBe(400);
    expect(state.claims).toBe(0);
  });

  it.each([
    ["league", () => league("?utm=1"), `/api/og/league/${ID}`],
    ["league source", () => league("?source=ffbeacon&x=1"), `/api/og/league/${ID}?source=ffbeacon`],
    ["unknown source and junk", () => league("?source=nope&x=1"), `/api/og/league/${ID}`],
    ["team", () => team("?picks=off&source=ffbeacon"), `/api/og/team/${ID}/3?source=ffbeacon&picks=off`],
    ["team picks", () => team("?picks=on"), `/api/og/team/${ID}/3`],
    ["matchup", () => matchup("?a=1"), `/api/og/matchup/${ID}/2/3`],
  ])("redirects the %s picture to its one address", async (_label, call, path) => {
    const res = await call();
    expect(res.status).toBe(308);
    expect(res.headers.get("location")).toBe(`http://test${path}`);
    expect(state.claims).toBe(0);
  });

  it("does not make dropping an inactive source permanent", async () => {
    const res = await league("?source=nope");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(`http://test/api/og/league/${ID}`);
  });

  it("still refuses a query on the tall picture", async () => {
    expect((await share("?a=1")).status).toBe(400);
  });

  it.each([
    ["league", () => league()],
    ["team", () => team("?source=ffbeacon&picks=off")],
    ["matchup", () => matchup()],
    ["tall matchup", () => share()],
  ])("limits the %s picture before reading anything", async (_label, call) => {
    state.allowed = false;
    const res = await call();
    expect(res.status).toBe(429);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("does not pass a limit it cannot check", async () => {
    state.limitError = { message: "down" };
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await league()).status).toBe(429);
  });

  it("keeps a well formed source when the source list cannot be read", async () => {
    state.sources = [];
    state.allowed = false;
    expect((await league("?source=ktc")).status).toBe(429);
  });

  it("does not store the team picture's answer when a read fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await team();
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});
