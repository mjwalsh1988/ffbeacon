/** The Beacon Plus page is in llms.txt only while memberships are on sale. */
import { describe, expect, it, vi } from "vitest";

const sales = vi.hoisted(() => ({ enabled: false }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/membership/settings", () => ({ loadMembershipSettings: async () => ({ sales }) }));
vi.mock("@/lib/llms/data", async (original) => ({
  ...(await original<object>()),
  loadLlmsData: async () => ({ formats: [], sources: [], categories: [], articles: [], articleCount: 0 }),
}));

const { GET } = await import("./route");

describe("/llms.txt", () => {
  it.each([true, false])("follows the sales switch (%s)", async (enabled) => {
    sales.enabled = enabled;
    expect((await (await GET()).text()).includes("/plus)")).toBe(enabled);
  });
});
