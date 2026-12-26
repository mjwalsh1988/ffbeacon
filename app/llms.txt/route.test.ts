/** The Beacon Plus page is in llms.txt only while memberships are on sale. */
import { describe, expect, it, vi } from "vitest";

const sales = vi.hoisted(() => ({ enabled: false }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/membership/settings", () => ({ loadMembershipSettings: async () => ({ sales }) }));
vi.mock("@/lib/llms/data", async (original) => ({
  ...(await original<object>()),
  loadLlmsData: async () => ({ formats: [], sources: [], categories: [], articles: [], articleCount: 0 }),
}));

const boards = vi.hoisted(() => ({ cost: null as string | null }));
vi.mock("@/lib/membership/ad-state", () => ({ loadBoardCost: async () => boards.cost }));

const { GET } = await import("./route");
const { GET: getFull } = await import("../llms-full.txt/route");

describe("/llms.txt", () => {
  it.each([true, false])("follows the sales switch (%s)", async (enabled) => {
    sales.enabled = enabled;
    expect((await (await GET()).text()).includes("/plus)")).toBe(enabled);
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
