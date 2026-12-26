import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { DEFAULT_FAAB_SETTINGS } from "@/lib/faab/default-settings";

const market = { cells: [] as never[], failed: false };

vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/discord-membership", () => ({ isDiscordMember: async () => false }));
vi.mock("@/components/discord-cta-section", () => ({ DiscordCtaSection: () => null }));
vi.mock("@/lib/faab/settings", () => ({ loadFaabSettings: async () => DEFAULT_FAAB_SETTINGS }));
vi.mock("@/lib/faab/priors-read", () => ({ loadPriorMarketCached: async () => market }));

import Page from "./page";

const render = async () => renderToStaticMarkup(await Page());

describe("FAAB guide market read", () => {
  it("says a failed read could not be loaded, never that the sample is thin", async () => {
    market.failed = true;
    const html = await render();
    expect(html).toContain("The measured market could not be loaded just now.");
    expect(html).toContain("Not loaded");
    expect(html).not.toContain("Nothing measured yet");
    expect(html).not.toContain("still thin");
  });

  it("keeps the thin-sample wording for a market that was read and is empty", async () => {
    market.failed = false;
    const html = await render();
    expect(html).not.toContain("could not be loaded");
    expect(html).toContain("Nothing measured yet");
  });
});
