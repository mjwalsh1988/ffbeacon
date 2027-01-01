import { beforeEach, describe, expect, it, vi } from "vitest";

const prefs = vi.fn();
const eq = vi.fn(() => ({ maybeSingle: prefs }));
const from = vi.fn(() => ({ select: () => ({ eq }) }));

vi.mock("@/lib/mock-draft/settings-store", () => ({
  getMockDraftSettings: async () => ({ blockedWords: [], cpuWeights: {}, rookieClassYear: null }),
}));
vi.mock("@/lib/mock-draft/pool-loader", () => ({ createPoolLoaders: () => ({}) }));
vi.mock("@/lib/mock-draft/kinds", () => ({ getKind: () => ({ formats: async () => [], cpuProfile: {} }) }));
vi.mock("@/lib/mock-draft/cpu-weights", () => ({ mergeCpuWeights: () => ({}) }));
vi.mock("@/lib/mock-draft/server/names", () => ({ hasBlockedWord: () => false, memberName: async () => "Jo" }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from }) }));
vi.mock("@/lib/source", async (load) => ({
  ...(await load<object>()),
  getAvailableSources: async () => [
    { slug: "other", display_name: "Other Values", is_default: true, data_type: ["rankings"] },
    { slug: "ffbeacon", display_name: "FF Beacon", is_default: false, data_type: ["rankings"] },
  ],
}));

const { readMockDraftPageData } = await import("./page-data");

beforeEach(() => {
  vi.clearAllMocks();
  prefs.mockResolvedValue({ data: null, error: null });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("names the source the rooms are built from, whatever the site's default is", async () => {
  expect((await readMockDraftPageData("u")).sourceName).toBe("FF Beacon");
});

describe("where the member keeps the draft tray", () => {
  const read = async () => (await readMockDraftPageData("u")).trayLayout;

  it("is the saved choice of the signed-in member", async () => {
    prefs.mockResolvedValue({ data: { mock_draft_tray_dock: "bottom", mock_draft_tray_wide: true }, error: null });
    expect(await read()).toEqual({ dock: "bottom", wide: true });
    expect(from).toHaveBeenCalledWith("user_preferences");
    expect(eq).toHaveBeenCalledWith("user_id", "u");
  });

  it("comes with whose it is, so a tab can tell one member from the next", async () => {
    expect((await readMockDraftPageData("u")).memberId).toBe("u");
  });

  it("is beside the board with nothing saved", async () => {
    expect(await read()).toEqual({ dock: "side", wide: false });
  });

  it.each([
    ["answers an error", () => prefs.mockResolvedValue({ data: null, error: { message: "no" } })],
    ["throws", () => prefs.mockRejectedValue(new Error("no"))],
  ])("still opens the room when the read %s, and logs it", async (_name, set) => {
    set();
    const data = await readMockDraftPageData("u");
    expect(data.trayLayout).toEqual({ dock: "side", wide: false });
    expect(data.sourceName).toBe("FF Beacon");
    expect(console.error).toHaveBeenCalled();
  });
});
