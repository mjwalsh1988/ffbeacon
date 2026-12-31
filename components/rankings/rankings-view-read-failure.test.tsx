/** A board that could not be read is not told to the reader as an empty one. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { RankingsView } from "./rankings-view";

const board = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
const format = {
  slug: "dynasty-ppr-sflex",
  display_name: "Dynasty PPR Superflex",
  league_type: "dynasty",
  scoring_type: "ppr",
  is_superflex: true,
  te_premium_bonus: 0,
};

vi.mock("@/lib/rankings-board", () => ({
  RANKINGS_OVERALL_ROW_CAP: 500,
  loadFreshestRankingsGeneratedAt: async () => null,
  loadRankingsBoardCached: async () => board.value,
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/lib/source", () => ({
  getAvailableSourcesStrict: async () => [],
  getActiveFormatsStrict: async () => [format],
  reconcileFormatWithSource: () => ({ formatSlug: format.slug, fallback: null }),
  resolveSourceForFormat: () => ({ source: "ffbeacon", requested: null, fellBack: false }),
  describeSource: () => "FF Beacon",
}));
vi.mock("@/lib/discord-membership", () => ({ isDiscordMember: async () => false }));
vi.mock("@/components/rankings-table", () => ({ RankingsTable: () => null }));
vi.mock("@/app/rankings/scroll-to-rankings", () => ({ ScrollToRankings: () => null }));
vi.mock("@/components/member-hero-cta", () => ({ MemberHeroCta: () => null }));
vi.mock("@/components/discord-cta-section", () => ({ DiscordCtaSection: () => null }));

async function render(value: Record<string, unknown>) {
  board.value = value;
  const view = await RankingsView({
    formatSlug: format.slug,
    requestedSourceSlug: null,
    position: null,
    basePath: "/rankings/dynasty-ppr-sflex",
    hasActiveFilter: false,
    title: "Board",
    intro: "Intro.",
  });
  return renderToStaticMarkup(createElement(() => view));
}

describe("RankingsView when the board cannot be read", () => {
  it("says so, and counts nothing", async () => {
    const html = await render({ rows: [], lastCapturedAt: null, failed: true });
    expect(html).toContain("The rankings could not be loaded just now. Try again in a moment.");
    expect(html).not.toContain("No ranking data for this format yet");
    expect(html).not.toContain("Players ranked");
    expect(html).not.toContain("players in Dynasty PPR Superflex");
  });

  it("says the all-positions view is cut and counts the whole board", async () => {
    const rows = Array.from({ length: 699 }, (_, i) => ({
      slug: `p${i}`,
      name: `P${i}`,
      position: "WR",
      team: null,
      value: 10000 - i,
      overall_rank: i + 1,
      position_rank: i + 1,
    }));
    const html = await render({ rows, lastCapturedAt: null });
    expect(html).toContain("The top 500 players, in one sortable view.");
    expect(html).toContain("Top 500 of 699 players in Dynasty PPR Superflex");
    expect(html).toContain("Pick a position to see everyone.");
    expect(html).toContain(">699<");
  });

  it("still says an answered empty board is empty", async () => {
    const html = await render({ rows: [], lastCapturedAt: null });
    expect(html).toContain("No ranking data for this format yet. Try a different format.");
    expect(html).toContain("Players ranked");
  });
});
