import { beforeEach, describe, expect, it, vi } from "vitest";

const load = vi.fn();
const lastGood = vi.fn();

vi.mock("@/lib/membership/settings", () => ({
  loadMembershipSettingsStrict: () => load(),
  lastGoodMembershipSettings: () => lastGood(),
}));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/membership/ad-state", () => ({
  loadMonthlyCents: async () => null,
  loadBoardBenefit: async () => null,
}));
vi.mock("@/components/membership/plus-page-data", () => ({ loadPlusPage: vi.fn() }));
vi.mock("@/components/membership/plus-page-view", () => ({ PlusPageView: () => null }));

import { generateMetadata } from "./page";

const sales = (enabled: boolean) => ({ sales: { enabled } });

describe("the Beacon Plus page robots rule", () => {
  beforeEach(() => {
    load.mockReset();
    lastGood.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("is indexable while memberships are on sale", async () => {
    load.mockResolvedValue(sales(true));
    expect((await generateMetadata()).robots).toBeUndefined();
  });

  it("is noindex while memberships are not on sale", async () => {
    load.mockResolvedValue(sales(false));
    expect((await generateMetadata()).robots).toEqual({ index: false, follow: true });
  });

  it("stays indexable when the settings were never read", async () => {
    load.mockRejectedValue(new Error("down"));
    lastGood.mockReturnValue(null);
    expect((await generateMetadata()).robots).toBeUndefined();
  });

  it("leaves mock drafts out of the description, which outlives the switch in search results", async () => {
    load.mockResolvedValue(sales(true));
    expect((await generateMetadata()).description).not.toMatch(/mock draft/i);
  });
});
