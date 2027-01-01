/** The Beacon Plus page is in llms.txt only while memberships are on sale. */
import { describe, expect, it, vi } from "vitest";
import { gamePlanCostSentence } from "@/lib/membership/copy";

const sales = vi.hoisted(() => ({ enabled: false }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/membership/settings", () => ({
  loadMembershipSettings: async () => ({ sales }),
  MEMBERSHIP_SETTINGS_MEMO_KEY: "settings:membership",
}));
vi.mock("@/lib/llms/data", async (original) => ({
  ...(await original<object>()),
  loadLlmsData: async () => ({ formats: [], sources: [], categories: [], articles: [], articleCount: 0 }),
}));

const FREE = "The Game Plan is free with an account.";
const boards = vi.hoisted(() => ({ cost: null as string | null }));
const gamePlan = vi.hoisted(() => ({ cost: "The Game Plan is free with an account." as string | null }));
vi.mock("@/lib/membership/ad-state", () => ({
  loadMockBoards: async () => null,
  loadAdWindow: async () => null,
  loadBoardCost: async () => boards.cost,
  loadMembershipCostOrNull: async () =>
    gamePlan.cost === null ? null : [gamePlan.cost, boards.cost].filter(Boolean).join(" "),
}));

const { GET } = await import("./route");
const { GET: getFull } = await import("../llms-full.txt/route");

describe("/llms.txt", () => {
  it.each([true, false])("follows the sales switch (%s)", async (enabled) => {
    sales.enabled = enabled;
    expect((await (await GET()).text()).includes("/plus)")).toBe(enabled);
  });

  it("says what the Game Plan costs today, in both files, and nothing when that cannot be read", async () => {
    const states = (["free", "before", "on"] as const).map((s) => gamePlanCostSentence(s, "February 1, 2027"));
    for (const get of [GET, getFull]) {
      for (const cost of states) {
        gamePlan.cost = cost;
        const text = await (await get()).text();
        expect(states.filter((s) => text.includes(s))).toEqual([cost]);
        expect(text).not.toContain("belongs to Beacon Plus");
      }
      gamePlan.cost = null;
      const text = await (await get()).text();
      expect(states.filter((s) => text.includes(s))).toEqual([]);
    }
    gamePlan.cost = FREE;
  });

  it("lets no cache outside Next keep a copy, which revalidatePath could not clear", async () => {
    for (const get of [GET, getFull]) {
      expect((await get()).headers.get("Cache-Control")).toBe("public, max-age=0, must-revalidate");
    }
  });

  it("gives the ranking board limits, there and in the full text, only while they are sold", async () => {
    for (const cost of [null, "A free account can have 2 ranking boards."]) {
      boards.cost = cost;
      for (const get of [GET, getFull]) {
        expect((await (await get()).text()).includes("A free account can have 2 ranking boards.")).toBe(cost !== null);
      }
    }
  });
});
