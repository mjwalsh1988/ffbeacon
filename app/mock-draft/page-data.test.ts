import { expect, it, vi } from "vitest";

vi.mock("@/lib/mock-draft/settings-store", () => ({
  getMockDraftSettings: async () => ({ blockedWords: [], cpuWeights: {}, rookieClassYear: null }),
}));
vi.mock("@/lib/mock-draft/pool-loader", () => ({ createPoolLoaders: () => ({}) }));
vi.mock("@/lib/mock-draft/kinds", () => ({ getKind: () => ({ formats: async () => [], cpuProfile: {} }) }));
vi.mock("@/lib/mock-draft/cpu-weights", () => ({ mergeCpuWeights: () => ({}) }));
vi.mock("@/lib/mock-draft/server/names", () => ({ hasBlockedWord: () => false, memberName: async () => "Jo" }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/lib/source", async (load) => ({
  ...(await load<object>()),
  getAvailableSources: async () => [
    { slug: "other", display_name: "Other Values", is_default: true, data_type: ["rankings"] },
    { slug: "ffbeacon", display_name: "FF Beacon", is_default: false, data_type: ["rankings"] },
  ],
}));

const { readMockDraftPageData } = await import("./page-data");

it("names the source the rooms are built from, whatever the site's default is", async () => {
  expect((await readMockDraftPageData("u")).sourceName).toBe("FF Beacon");
});
