/** The core sitemap reads the mock draft switch itself, and fails when it cannot. */
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ on: true, down: false }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    from: () => {
      const query: Record<string, unknown> = {};
      for (const name of ["select", "eq", "order", "limit", "range", "gte", "not", "in"]) query[name] = () => query;
      query.then = (resolve: (value: unknown) => unknown) => Promise.resolve(resolve({ data: [], error: null }));
      return query;
    },
  }),
}));
vi.mock("@/lib/admin-settings-row", () => ({
  readSettingsRow: async () =>
    h.down ? { ok: false } : { ok: true, stored: { feature: { enabled: h.on } }, updatedAt: null },
}));
vi.mock("@/lib/membership/settings", () => ({
  loadMembershipSettingsStrict: async () => ({ sales: { enabled: false } }),
}));
vi.mock("@/lib/start-sit/clock", () => ({
  resolveSeasonClock: async () => ({ season: null, currentWeek: 1, gradedSeason: null }),
}));

const { loadSitemapSection } = await import("./sections");
const { GET: core } = await import("@/app/sitemaps/core.xml/route");

beforeEach(() => {
  h.on = true;
  h.down = false;
});

it.each([true, false])("lists the landing page only while on (%s)", async (on) => {
  h.on = on;
  const urls = await loadSitemapSection("core");
  expect(urls.some((url) => url.loc.endsWith("/tools/mock-draft"))).toBe(on);
});

it("fails when the switch cannot be read", async () => {
  h.down = true;
  vi.spyOn(console, "error").mockImplementation(() => {});
  await expect(loadSitemapSection("core")).rejects.toThrow("mock draft settings read failed");
});

it("sends the core file with no time for an outside cache to keep it", async () => {
  expect((await core()).headers.get("Cache-Control")).toBe("public, max-age=0, must-revalidate");
});
