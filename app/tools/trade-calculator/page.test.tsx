import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ fails: false, shareLinks: false }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}), createAdminClient: () => ({}) }));
vi.mock("@/lib/signal-check/settings", () => ({
  loadSignalCheckSettings: async () => ({
    enabled: true,
    sleeperImportsEnabled: true,
    shareLinksEnabled: m.shareLinks,
    autocompleteMinLength: 2,
    publicLabel: "Signal Check",
  }),
}));
vi.mock("@/lib/signal-check/format", () => ({
  FFBEACON_SOURCE_SLUG: "ffbeacon",
  supportedFormats: async () => [{ slug: "f", display: "F", leagueType: "redraft", allowsPicks: false }],
}));
vi.mock("@/lib/preferences", () => ({
  resolveFormatSlug: async () => ({ slug: "f", origin: "default" }),
  resolveSourceSlug: async () => ({ slug: null }),
}));
vi.mock("@/lib/source", () => ({ describeSource: () => "FF Beacon", getAvailableSources: async () => [] }));
vi.mock("@/lib/sleeper-handle/resolve", () => ({
  isSignedIn: async () => true,
  loadSavedSleeperHandle: async (_client: unknown, options?: { onReadFailed: () => void }) => {
    if (m.fails) options?.onReadFailed();
    return null;
  },
}));
vi.mock("@/lib/commerce/offer", () => ({ loadOfferState: async () => null, publicOffer: () => null }));
vi.mock("@/lib/discord-membership", () => ({ isDiscordMember: async () => false }));
vi.mock("@/components/cockpit/league-bar", () => ({ LeagueBar: () => null }));
vi.mock("./calculator-slot", () => ({ CalculatorSlot: () => null }));
vi.mock("./written-sections", () => ({ WrittenSections: () => null, buildTradeCalculatorFaq: () => [] }));

import Page from "./page";

/** The element tree: the import panel is a client component further down. */
const tree = async () =>
  JSON.stringify(await Page({ searchParams: Promise.resolve({}) }), (key, value: unknown) => (key === "type" ? undefined : value));

beforeEach(() => {
  m.fails = false;
  m.shareLinks = false;
});

describe("the trade calculator's builder", () => {
  it("is always there, and is told whether share links are on", async () => {
    expect(await tree()).toContain('"shareLinksEnabled":false');
    m.shareLinks = true;
    expect(await tree()).toContain('"shareLinksEnabled":true');
  });
});

describe("the trade calculator's Sleeper import", () => {
  it("is left out, with the reason said, when the saved account could not be read", async () => {
    const before = await tree();
    expect(before).toContain('"showImport":true');
    expect(before).not.toContain("We could not read your saved Sleeper account");
    m.fails = true;
    const page = await tree();
    expect(page).not.toContain('"showImport":true');
    expect(page).toContain("We could not read your saved Sleeper account right now. Reload the page.");
    expect(page).toContain('"role":"alert"');
  });
});
