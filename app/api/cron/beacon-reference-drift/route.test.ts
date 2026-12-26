/**
 * The drift email waits for a board to trip several nights running, and the
 * count comes from what earlier nights saved in cron_runs (audit 308). These
 * run the job night after night against one ledger.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const rows = vi.hoisted(() => [] as Array<Record<string, unknown>>);
const preview = vi.hoisted(() => vi.fn());
const email = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    from: () => ({
      insert: async (row: Record<string, unknown>) => {
        rows.push({ ...row });
        return { error: null };
      },
      upsert: async (row: Record<string, unknown>) => {
        const at = rows.findIndex((r) => r.id === row.id);
        // Stored as JSON, the way the jsonb column holds it.
        const stored = JSON.parse(JSON.stringify(row));
        if (at >= 0) rows[at] = stored;
        else rows.push(stored);
        return { error: null };
      },
      select: () => {
        const chain = {
          eq: () => chain,
          order: () => chain,
          limit: async (n: number) => ({
            data: rows.filter((r) => r.status === "success").reverse().slice(0, n),
            error: null,
          }),
        };
        return chain;
      },
    }),
  }),
}));
vi.mock("@/lib/cron-auth", () => ({ verifyCronRequest: () => ({ ok: true }) }));
vi.mock("@/lib/beacon/settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/beacon/settings")>()),
  loadBeaconSettings: async () => ({ calibrationDriftAlertStreak: 3 }),
}));
vi.mock("@/lib/beacon/reference", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/beacon/reference")>()),
  previewReferenceDrift: preview,
}));
vi.mock("@/lib/email/beacon-reference-emails", () => ({ sendReferenceDriftEmail: email }));

import { GET } from "./route";

/** Twelve boards with full alert text, far past the ledger's 2 kB default. */
const board = () =>
  Array.from({ length: 12 }, (_, i) => ({
    formatSlug: `format-${i}`,
    formatConfigId: `00000000-0000-0000-0000-0000000000${10 + i}`,
    status: "compared",
    alerts: i === 0 ? [`A rebuild would move the average player ${"9".repeat(200)} points.`] : [],
  }));

const night = async () => (await GET(new Request("http://localhost/"))).json();

beforeEach(() => {
  rows.length = 0;
  email.mockClear();
  preview.mockReset().mockImplementation(async () => board());
});

describe("beacon-reference-drift over several nights", () => {
  it("emails on the third night running", async () => {
    await night();
    await night();
    expect(email).not.toHaveBeenCalled();
    const third = await night();
    expect(third.alerting).toBe(1);
    expect(email).toHaveBeenCalledTimes(1);
    expect(email.mock.calls[0]![0]).toMatchObject([{ formatSlug: "format-0", streak: 3 }]);
  });

  it("saves every preview for the calibration page", async () => {
    await night();
    const saved = rows[0]!.result as { previews: unknown[]; trippedFormatSlugs: string[] };
    expect(saved.previews).toHaveLength(12);
    expect(saved.trippedFormatSlugs).toEqual(["format-0"]);
  });

  it("reads a row whose previews were cut off as no history", async () => {
    for (let i = 0; i < 2; i += 1) {
      rows.push({
        status: "success",
        result: { truncated: true, tripped: 1, previews: "[omitted: 9000 bytes]" },
      });
    }
    await night();
    expect(email).not.toHaveBeenCalled();
  });

  it("still counts an older row that kept its previews whole", async () => {
    for (let i = 0; i < 2; i += 1) rows.push({ status: "success", result: { previews: board() } });
    await night();
    expect(email).toHaveBeenCalledTimes(1);
  });

  it("counts from the slugs when the previews were cut off", async () => {
    for (let i = 0; i < 2; i += 1) {
      rows.push({
        status: "success",
        result: { trippedFormatSlugs: ["format-0"], previews: "[omitted: 90000 bytes]" },
      });
    }
    await night();
    expect(email).toHaveBeenCalledTimes(1);
  });
});
