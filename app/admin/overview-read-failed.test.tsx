import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

/** The admin overview says what it could not read, and never calls it healthy. */

const freshness = vi.hoisted(() => vi.fn());

vi.mock("@/lib/admin-auth", () => ({ requireAdmin: async () => {} }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const failed = { data: null, count: null, error: { message: "down" } };
      const chain: Record<string, unknown> = {
        then: (resolve: (value: unknown) => void) =>
          resolve(table === "cron_runs" || table === "leagues" ? failed : { data: [], count: 0 }),
      };
      for (const name of ["select", "eq", "gte", "order", "limit", "maybeSingle", "in"]) {
        chain[name] = () => chain;
      }
      return chain;
    },
    auth: { admin: { listUsers: async () => ({ data: { users: [] }, error: null }) } },
  }),
}));
vi.mock("@/lib/data-freshness", async (original) => ({
  ...(await original<typeof import("@/lib/data-freshness")>()),
  checkDataFreshness: freshness,
}));
vi.mock("@/lib/donate/receipt-alerts", () => ({ loadDonationHealth: async () => ({}) }));
vi.mock("@/components/admin/donation-health", () => ({ DonationHealth: () => null }));
vi.mock("@/components/admin/admin-hero", () => ({ AdminHero: () => null }));
vi.mock("@/components/admin/pager", () => ({ Pager: () => null }));
vi.mock("@/components/league-open-link", () => ({ LeagueOpenLink: () => null }));
vi.mock("@/components/image-with-fallback", () => ({ ImageWithFallback: () => null }));

import AdminOverviewPage from "./page";

const result = (over: object) => ({
  label: "Player stats",
  table: "player_stats",
  level: "unknown",
  newestAt: null,
  ageHours: null,
  maxAgeHours: 48,
  matters: "",
  outOfSeason: false,
  idleReason: null,
  ...over,
});

const html = async () =>
  renderToStaticMarkup(await AdminOverviewPage({ searchParams: Promise.resolve({}) }));

describe("admin overview with failed reads", () => {
  it("names the failed table, job log and league reads", async () => {
    freshness.mockResolvedValue([result({ readFailed: true })]);
    const page = await html();
    expect(page).toContain("1 table could not be checked: Player stats.");
    expect(page).not.toContain("within its limit");
    expect(page).toContain("Status: Could not be read");
    expect(page).not.toContain("No runs yet");
    expect(page).toContain("The league list could not be read.");
  });

  it("calls a table idle after the season, not waiting on kickoff", async () => {
    freshness.mockResolvedValue([
      result({
        level: "fresh",
        newestAt: "2026-12-26T00:00:00Z",
        idleReason: "The regular season is over, so there is nothing to write.",
      }),
    ]);
    const page = await html();
    expect(page).toContain("Player stats: Idle");
    expect(page).not.toContain("Before kickoff");
  });
});
