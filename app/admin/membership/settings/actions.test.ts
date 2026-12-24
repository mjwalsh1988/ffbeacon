import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_MEMBERSHIP_SETTINGS } from "@/lib/membership/default-settings";
import { fakeDb } from "@/lib/membership/test-db";
import { draftFromSettings, type SettingsDraft } from "./form-model";

const requireAdmin = vi.fn();
let db = fakeDb();

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: (path: string) => requireAdmin(path) }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => db.client }));

const { saveMembershipSettingsAction } = await import("./actions");

const good = (): SettingsDraft => draftFromSettings(DEFAULT_MEMBERSHIP_SETTINGS);
const rows = () => db.tables.membership_settings ?? [];

beforeEach(() => {
  requireAdmin.mockReset().mockResolvedValue({ userId: "admin-1" });
  db = fakeDb({
    products: [
      { slug: "team-review-basic", family: "team-review" },
      { slug: "team-review-premium", family: "team-review" },
      { slug: "beacon-plus-season", family: "beacon-plus" },
    ],
  });
});

describe("saveMembershipSettingsAction", () => {
  it("refuses a caller who is not an admin and writes nothing", async () => {
    requireAdmin.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(saveMembershipSettingsAction(good())).rejects.toThrow("NEXT_REDIRECT");
    expect(rows()).toEqual([]);
  });

  it("refuses an incomplete form rather than saving defaults for it", async () => {
    const result = await saveMembershipSettingsAction({ text: {}, flags: {} });
    expect(result.ok).toBe(false);
    expect(rows()).toEqual([]);
  });

  it("names each bad field and writes nothing", async () => {
    const draft = good();
    draft.text.graceDays = "90";
    draft.text["reminders.expiryDays"] = "14, soon";
    const result = await saveMembershipSettingsAction(draft);
    expect(result).toMatchObject({
      ok: false,
      fieldErrors: { graceDays: expect.any(String), "reminders.expiryDays": expect.any(String) },
    });
    expect(rows()).toEqual([]);
  });

  it("refuses a review product that is not a team review", async () => {
    const draft = good();
    draft.text["perks.yearly"] = "beacon-plus-season";
    const result = await saveMembershipSettingsAction(draft);
    expect(result).toMatchObject({ ok: false, fieldErrors: { "perks.yearly": expect.any(String) } });
    expect(rows()).toEqual([]);
  });

  it("writes the whole document with who saved it", async () => {
    const draft = good();
    draft.flags["sales.enabled"] = true;
    draft.text["season.stepDownCents"] = "5";
    const result = await saveMembershipSettingsAction(draft);
    expect(result.ok).toBe(true);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toMatchObject({
      id: "global",
      updated_by: "admin-1",
      settings: {
        ...DEFAULT_MEMBERSHIP_SETTINGS,
        sales: { enabled: true },
        season: { ...DEFAULT_MEMBERSHIP_SETTINGS.season, stepDownCents: 500 },
      },
    });
  });
});
