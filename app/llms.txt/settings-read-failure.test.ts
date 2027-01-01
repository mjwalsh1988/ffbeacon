/**
 * Both llms files are cached for an hour, so a server that cannot read the
 * membership settings must not print a cost worked out from the fallback. The
 * real settings loader runs here: only the database is replaced.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { bustMemo } from "@/lib/memo-ttl";

const db = vi.hoisted(() => ({
  answer: { data: null, error: null } as { data: unknown; error: { message: string } | null },
}));
const mockDraft = vi.hoisted(() => ({ on: false as boolean | "fails" }));
vi.mock("@/lib/mock-draft/settings-store", () => ({
  isMockDraftEnabled: async () => {
    if (mockDraft.on === "fails") throw new Error("down");
    return mockDraft.on;
  },
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => {
  const query = { select: () => query, eq: () => query, maybeSingle: async () => db.answer };
  return { createAdminClient: () => ({ from: () => query }), createClient: async () => ({}) };
});
vi.mock("@/lib/llms/data", async (original) => ({
  ...(await original<object>()),
  loadLlmsData: async () => ({ formats: [], sources: [], categories: [], articles: [], articleCount: 0 }),
}));

const { GET } = await import("./route");
const { GET: getFull } = await import("../llms-full.txt/route");

const COST = /part of Beacon Plus|free until|free with an account\./;

beforeEach(() => {
  bustMemo("settings:membership");
  mockDraft.on = false;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the llms files when the membership settings cannot be read", () => {
  // First on purpose: this server has read no good copy yet.
  it.each([
    ["llms.txt", GET],
    ["llms-full.txt", getFull],
  ])("%s has no cost sentence", async (_name, get) => {
    db.answer = { data: null, error: { message: "down" } };
    const response = await get();
    expect(response.status).toBe(200);
    expect(await response.text()).not.toMatch(COST);
  });

  it.each([
    ["llms.txt", GET],
    ["llms-full.txt", getFull],
  ])("%s has it again once they can be read", async (_name, get) => {
    db.answer = { data: { settings: { features: { "game-plan": { premium: false } } } }, error: null };
    expect(await (await get()).text()).toContain("The Game Plan is free with an account.");
  });

  it.each([
    ["llms.txt", GET],
    ["llms-full.txt", getFull],
  ])("%s mentions mock drafts only while their switch is known to be on", async (_name, get) => {
    db.answer = { data: { settings: {} }, error: null };
    for (const off of [false, "fails"] as const) {
      mockDraft.on = off;
      expect(await (await get()).text()).not.toMatch(/Mock drafts are free/);
    }
    mockDraft.on = true;
    expect(await (await get()).text()).toContain("Mock drafts are free with an account.");
  });

  const START = "The paid membership that opens the Game Plan for your Sleeper teams.";
  const END = "The page has the plans, prices and common questions";
  const plusLine = async () => (await (await GET()).text()).split("\n").find((l) => l.includes("/plus)")) ?? "";
  const row = (programStartsOn: string, boards: boolean, mockBoards: boolean) => ({
    data: {
      settings: {
        sales: { enabled: true },
        programStartsOn,
        features: { "ranking-boards": { premium: boards }, "mock-draft-boards": { premium: mockBoards } },
      },
    },
    error: null,
  });

  it.each([
    ["2020-01-01", true, true, "Members also get more ranking boards and can use their own rankings in mock drafts."],
    ["2020-01-01", false, true, "Members can also use their own rankings in mock drafts."],
    ["2020-01-01", true, false, "Members also get more ranking boards."],
    [
      "2099-02-01",
      true,
      true,
      "From February 1, 2099 it also raises the limit on ranking boards, and you need it to use your own rankings in mock drafts.",
    ],
    ["2099-02-01", false, true, "From February 1, 2099 you also need it to use your own rankings in mock drafts."],
    ["2099-02-01", true, false, "From February 1, 2099 it also raises the limit on ranking boards."],
    ["2099-02-01", false, false, ""],
  ])("dates the Beacon Plus link (start %s, boards %s, mock boards %s)", async (date, boards, mockBoards, middle) => {
    mockDraft.on = true;
    db.answer = row(date, boards, mockBoards);
    const line = await plusLine();
    expect(line.slice(line.indexOf("): ") + 3)).toBe([START, middle, END].filter(Boolean).join(" "));
  });

  it("adds mock draft boards to the Beacon Plus link only while their switch is known to be on", async () => {
    db.answer = row("2020-01-01", false, true);
    for (const off of [false, "fails"] as const) {
      mockDraft.on = off;
      expect(await plusLine()).not.toMatch(/mock draft/);
    }
    mockDraft.on = true;
    expect(await plusLine()).toContain("mock drafts");
  });

  it("claims no board or mock draft benefit when the settings cannot be read, even with an older copy", async () => {
    mockDraft.on = true;
    db.answer = row("2020-01-01", true, true);
    expect(await plusLine()).toContain("mock drafts");
    db.answer = { data: null, error: { message: "down" } };
    const line = await plusLine();
    expect(line).toContain(`${START} ${END}`);
  });

  it.each([
    ["llms.txt", GET],
    ["llms-full.txt", getFull],
  ])("%s is built from the row as it is now, not a remembered copy", async (_name, get) => {
    const stored = (premium: boolean) => ({
      data: { settings: { features: { "game-plan": { premium } } } },
      error: null,
    });
    db.answer = stored(true);
    await get();
    // Another server saved: nothing here dropped the memo.
    db.answer = stored(false);
    expect(await (await get()).text()).toContain("The Game Plan is free with an account.");
  });
});
