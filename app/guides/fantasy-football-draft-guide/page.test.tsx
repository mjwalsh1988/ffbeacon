import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const state = { failed: false };

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/lib/preferences", () => ({
  resolveFormatSlug: async () => ({ slug: "redraft-ppr-std", origin: "default" }),
}));
vi.mock("@/lib/discord-membership", () => ({ isDiscordMember: async () => false }));
vi.mock("@/components/discord-cta-section", () => ({ DiscordCtaSection: () => null }));
vi.mock("@/lib/draft-value/guide-data", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/draft-value/guide-data")>()),
  loadFormatsWithBoards: async () => ({ formats: [], season: null, failed: state.failed }),
  loadBoardBuckets: async () => ({
    steals: [],
    swings: [],
    fades: [],
    computedAt: null,
    marketAdpKey: null,
    marketSource: null,
    season: null,
    failed: { steals: false, swings: false, fades: false },
  }),
}));

import Page from "./page";

const render = async () =>
  renderToStaticMarkup(await Page({ searchParams: Promise.resolve({}) }));

/** The page without its link addresses and scripts, which may carry slugs. */
const readable = (html: string) =>
  html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]*>/g, " ");

describe("draft guide failed reads", () => {
  it("says the lists and formats could not be loaded, and never shows a slug", async () => {
    state.failed = true;
    const text = readable(await render());
    expect(text).toContain("This list could not be loaded just now.");
    expect(text).toContain("The format list could not be loaded just now.");
    expect(text).toContain("Not loaded");
    expect(text).not.toContain("That is a real answer");
    expect(text).not.toContain("redraft-ppr-std");
    expect(text).toContain("your format");
  });

  it("keeps the real-answer wording when the reads worked and found nothing", async () => {
    state.failed = false;
    const text = readable(await render());
    expect(text).toContain("That is a real answer");
    expect(text).not.toContain("could not be loaded");
  });
});
