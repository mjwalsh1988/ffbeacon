import { beforeEach, describe, expect, it, vi } from "vitest";

const PLAYER = "11111111-1111-4111-8111-111111111111";
const THEIRS = "22222222-2222-4222-8222-222222222222";

const h = vi.hoisted(() => ({
  suspended: null as string | null,
  league: null as unknown,
  access: null as unknown,
  slot: true,
  saved: null as unknown,
  passes: [] as string[],
  recorded: [] as unknown[],
  cleared: 0,
  writes: [] as unknown[],
  claims: 0,
  /** Writes that another tab beats. `theirs` is what that tab stored. */
  beaten: 0,
  theirs: null as unknown,
  version: 1,
}));

vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedRefusal: async () => h.suspended }));
vi.mock("@/lib/rate-limit-claim", () => ({
  claimRateLimitSlot: async () => {
    h.claims += 1;
    return h.slot;
  },
}));
vi.mock("@/lib/supabase/server", () => {
  const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: h.league, error: null }) };
  return { createAdminClient: () => ({ from: () => q }), createClient: async () => ({}) };
});
vi.mock("@/lib/trade-finder-declines", () => ({
  recordDecline: async (_c: unknown, row: { suggestionKey: string }) => {
    h.recorded.push(row);
    h.passes = [...h.passes, row.suggestionKey];
    return true;
  },
  clearDeclines: async () => {
    h.cleared += 1;
    h.passes = [];
    return true;
  },
  loadDeclinedKeys: async () => h.passes,
}));
vi.mock("@/lib/league-blueprint/choices-store", () => ({
  choicesAccess: async () => h.access,
  loadMemberChoices: async () => ({ kind: "ready", userId: "u1", choices: h.saved, passedKeys: h.passes, version: `v${h.version}` }),
  loadChoiceOptions: async () => ({
    isDynasty: false,
    players: [
      { id: PLAYER, label: "Mine", rosterId: 1, teamName: "" },
      { id: THEIRS, label: "Theirs", rosterId: 2, teamName: "" },
    ],
    picks: [{ key: "pick:2027:1:1", label: "" }],
    teams: [{ rosterId: 2, label: "Two" }],
    positions: ["QB", "RB"],
  }),
  writeChoices: async (_c: unknown, key: unknown, choices: unknown, version: string) => {
    if (h.beaten > 0) {
      h.beaten -= 1;
      h.version += 1;
      h.saved = h.theirs;
    }
    if (version !== `v${h.version}`) return false;
    h.writes.push({ key, choices });
    return true;
  },
}));

import { EMPTY_CHOICES, type ChoiceChange } from "@/lib/league-blueprint/choices";
import { saveGamePlanChoice } from "./game-plan-choices";

const save = (change: unknown, over: object = {}) =>
  saveGamePlanChoice({ sleeperLeagueId: "123", rosterId: 1, change: change as ChoiceChange, ...over });
const keep = { kind: "add", list: "never-trade-player", id: PLAYER };

beforeEach(() => {
  Object.assign(h, {
    suspended: null,
    league: { id: "L", sleeper_league_id: "123", season: new Date().getUTCFullYear() + 1, status: "in_season", roster_positions: [], metadata: {} },
    access: { ok: true, userId: "u1" },
    slot: true,
    saved: EMPTY_CHOICES,
    passes: [],
    recorded: [],
    cleared: 0,
    writes: [],
    claims: 0,
    beaten: 0,
    version: 1,
  });
});

describe("saveGamePlanChoice refuses", () => {
  it.each([
    ["signed-out", "Sign in to save choices for your team."],
    ["not-member", "These choices are part of Beacon Plus."],
    ["not-own-team", "You can set choices for your own team only."],
    ["unknown-team", "We could not tell which team in this league is yours. Save your Sleeper username in My Beacon, then try again."],
    ["team-unread", "We could not check which team is yours just now. Nothing was saved. Try again in a minute."],
  ])("%s, before spending a rate limit slot", async (reason, error) => {
    h.access = { ok: false, reason };
    for (const change of [keep, { kind: "reset" }, { kind: "pass", key: "tf1-2-1x1-0a1b2c3d" }]) {
      const result = await save(change);
      expect(result.ok).toBe(false);
    }
    expect(await save(keep)).toEqual({ ok: false, error });
    expect([h.writes, h.recorded, h.cleared, h.claims]).toEqual([[], [], 0, 0]);
  });

  it("a suspended account and an unknown league", async () => {
    h.suspended = "This account is suspended.";
    expect(await save(keep)).toEqual({ ok: false, error: "This account is suspended." });
    h.suspended = null;
    h.league = null;
    expect(await save(keep)).toEqual({ ok: false, error: "That league was not found." });
  });

  it("a season that is over", async () => {
    h.league = { ...(h.league as object), season: 2019 };
    expect((await save(keep)).ok).toBe(false);
    expect(h.writes).toEqual([]);
  });

  it("too many saves in a minute", async () => {
    h.slot = false;
    expect(await save(keep)).toMatchObject({ ok: false, error: expect.stringContaining("a lot of changes") });
    expect(h.writes).toEqual([]);
  });

  it.each([
    ["a malformed id", { kind: "add", list: "never-trade-player", id: "x'; drop" }],
    ["an unknown list", { kind: "add", list: "grade", id: PLAYER }],
    ["an unknown direction", { kind: "direction", direction: "tank" }],
    ["a malformed pick", { kind: "add", list: "never-trade-pick", id: "2027 first" }],
  ])("%s without a read", async (_name, change) => {
    expect((await save(change)).ok).toBe(false);
    expect(h.claims).toBe(0);
  });

  it.each([
    ["another team's player as one to keep", { kind: "add", list: "never-trade-player", id: THEIRS }],
    ["their own player as one they do not want", { kind: "add", list: "never-target", id: PLAYER }],
    ["a pick they do not hold", { kind: "add", list: "never-trade-pick", id: "pick:2027:1:2" }],
    ["their own team", { kind: "add", list: "never-trade-with", id: "1" }],
    ["a position the league does not start", { kind: "add", list: "want-position", id: "TE" }],
    ["a direction outside dynasty", { kind: "direction", direction: "compete" }],
  ])("%s", async (_name, change) => {
    expect((await save(change)).ok).toBe(false);
    expect(h.writes).toEqual([]);
  });

  it("the twenty-sixth item", async () => {
    h.saved = { ...EMPTY_CHOICES, neverTradePlayerIds: Array.from({ length: 24 }, (_, i) => `p${i}`), neverTradePickKeys: ["pick:2028:1:1"] };
    expect(await save(keep)).toEqual({ ok: false, error: "That list holds 25. Remove one to add another." });
    expect(h.writes).toEqual([]);
  });
});

describe("saveGamePlanChoice saves", () => {
  it("one change onto the stored row, for the session's own account", async () => {
    h.saved = { ...EMPTY_CHOICES, wantPositions: ["QB"] };
    const choices = { ...EMPTY_CHOICES, wantPositions: ["QB"], neverTradePlayerIds: [PLAYER] };
    expect(await save(keep)).toEqual({ ok: true, choices, passes: 0 });
    expect(h.writes).toEqual([{ key: { userId: "u1", leagueRowId: "L", rosterId: 1 }, choices }]);
  });

  it("onto what another tab stored in between, keeping both changes", async () => {
    h.theirs = { ...EMPTY_CHOICES, wantPositions: ["QB"] };
    h.beaten = 1;
    const choices = { ...EMPTY_CHOICES, wantPositions: ["QB"], neverTradePlayerIds: [PLAYER] };
    expect(await save(keep)).toEqual({ ok: true, choices, passes: 0 });
    expect(h.writes).toHaveLength(1);
    h.beaten = 2;
    expect((await save({ kind: "direction", direction: null })).ok).toBe(false);
  });

  it("a pass and its removal, leaving the choices alone", async () => {
    h.saved = { ...EMPTY_CHOICES, wantPositions: ["QB"] };
    expect(await save({ kind: "pass", key: "tf1-2-1x1-0a1b2c3d" })).toEqual({ ok: true, choices: h.saved, passes: 1 });
    expect(h.recorded).toEqual([{ userId: "u1", sleeperLeagueId: "123", suggestionKey: "tf1-2-1x1-0a1b2c3d" }]);
    expect(await save({ kind: "restore-passes" })).toEqual({ ok: true, choices: h.saved, passes: 0 });
    expect(h.writes).toEqual([]);
  });

  it("a removal of somebody who has left the league", async () => {
    const gone = "33333333-3333-4333-8333-333333333333";
    h.saved = { ...EMPTY_CHOICES, neverTradePlayerIds: [gone] };
    expect(await save({ kind: "remove", list: "never-trade-player", id: gone })).toMatchObject({ ok: true, choices: EMPTY_CHOICES });
  });

  it("a reset, which also clears the passes and leaves an empty row", async () => {
    h.saved = { ...EMPTY_CHOICES, neverTradePlayerIds: [PLAYER] };
    h.passes = ["deal"];
    expect(await save({ kind: "reset" })).toEqual({ ok: true, choices: EMPTY_CHOICES, passes: 0 });
    expect(h.cleared).toBe(1);
    expect(h.writes).toHaveLength(1);
  });
});
