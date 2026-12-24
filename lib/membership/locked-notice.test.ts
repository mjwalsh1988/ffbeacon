import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "./test-db";

const h = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => h.client }));

import { loadLockedNotice } from "./locked-notice";

const NOW = new Date("2028-03-01T12:00:00Z");
const season = (starts: string, ends: string) => ({
  id: starts,
  user_id: "u",
  plan: "season",
  starts_at: starts,
  ends_at: ends,
  revoked_at: null,
});
const seed = (...rows: Record<string, unknown>[]) => {
  h.client = fakeDb({ membership_periods: rows }).client;
};

describe("loadLockedNotice", () => {
  beforeEach(() => seed());

  it("names the last covered day with the month written out", async () => {
    seed(season("2027-08-01T04:00:00Z", "2028-02-01T05:00:00Z"));
    expect(await loadLockedNotice("u", NOW)).toEqual({ kind: "ended", through: "January 31, 2028" });
  });

  it("names the first day of a pass already bought", async () => {
    seed(season("2028-08-01T04:00:00Z", "2029-02-01T05:00:00Z"));
    expect(await loadLockedNotice("u", NOW)).toEqual({ kind: "between", startsOn: "August 1, 2028" });
  });
});
