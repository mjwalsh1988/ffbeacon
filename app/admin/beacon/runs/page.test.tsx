/** A run note already names the dropped sources, so they are listed once. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { fakeDb } from "@/lib/membership/test-db";

let db = fakeDb();

vi.mock("server-only", () => ({}));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: async () => ({ userId: "admin-1" }) }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => db.client }));
vi.mock("@/components/admin/beacon-page-shell", () => ({
  BeaconPageShell: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));

import BeaconRunsPage from "./page";

const LINE = "Sources dropped for staleness:";

async function pageWith(notes: string | null, dropped: boolean) {
  db = fakeDb({
    beacon_value_runs: [
      {
        id: "r1",
        status: "success",
        started_at: "2026-12-25T09:30:00Z",
        finished_at: "2026-12-25T09:31:00Z",
        source_freshness: [{ source: "old-source", droppedForStaleness: dropped }],
        skipped_no_signal: 0,
        factor_saturated: 0,
        players_processed: 10,
        rows_written: 20,
        ai_calls: 0,
        notes,
      },
    ],
    cron_runs: [],
  });
  return renderToStaticMarkup(await BeaconRunsPage());
}

describe("Runs & monitoring page", () => {
  it("shows the run note and not a second list of dropped sources", async () => {
    const html = await pageWith("Dropped for staleness: old-source. Kept picks: 2026.", true);
    expect(html).toContain("Dropped for staleness: old-source. Kept picks: 2026.");
    expect(html).not.toContain(LINE);
  });

  it("lists the dropped sources when the run has no note", async () => {
    expect(await pageWith(null, true)).toContain(`${LINE} old-source`);
  });

  it("shows neither when there is no note and nothing was dropped", async () => {
    expect(await pageWith(null, false)).not.toContain(LINE);
  });
});
