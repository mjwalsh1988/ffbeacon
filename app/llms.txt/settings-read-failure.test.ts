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
});
