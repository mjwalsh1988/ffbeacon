import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

// Results that could not be read are said so on both season pages.

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("notFound");
  },
  usePathname: () => "/season",
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/lib/start-sit/clock", () => ({
  resolveSeasonClock: async () => ({ season: 2026, currentWeek: 3 }),
  resolveSeasonClockStrict: async () => ({ season: 2026, currentWeek: 3 }),
}));
vi.mock("@/lib/season-pulse/data", () => ({
  resolveSeasonPulseContext: async () => ({
    season: 2026,
    currentWeek: 3,
    throughWeek: 2,
    lastCompletedWeek: 2,
    scoring: { label: "PPR", base: "pts_ppr", tePremium: 0 },
    formatName: "PPR",
    projectionSource: "sleeper",
    projectionKey: "k",
  }),
  loadWeekResults: async () => null,
  loadWeekReport: async () => null,
  loadUpcomingGames: async () => [],
  loadSeasonBoard: async () => null,
  loadProjectionReport: async () => null,
  loadDefenseGrid: async () => [],
  loadTeamRecords: async () => [],
}));

import SeasonPulsePage from "./page";
import SeasonWeekPage from "./[week]/page";

const search = Promise.resolve({});
const SENTENCE = "The week 2 results could not be loaded. Reload the page to try again.";

describe("season results that could not be read", () => {
  it("says so on the season page", async () => {
    const html = renderToStaticMarkup(await SeasonPulsePage({ searchParams: search }));
    expect(html).toContain(SENTENCE);
  });

  it("says so on the week page, without claiming the week is empty", async () => {
    const html = renderToStaticMarkup(
      await SeasonWeekPage({ params: Promise.resolve({ week: "week-2" }), searchParams: search }),
    );
    expect(html).toContain(SENTENCE);
    expect(html).not.toContain("Nothing from week 2 yet");
  });
});
