import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_MEMBERSHIP_SETTINGS } from "@/lib/membership/default-settings";
import { fakeDb } from "@/lib/membership/test-db";
import { draftFromSettings, type SettingsDraft } from "./form-model";

const requireAdmin = vi.fn();
let db = fakeDb();

vi.mock("server-only", () => ({}));
const revalidatePath = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: (path: string) => requireAdmin(path) }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => db.client }));

const { saveMembershipSettingsAction } = await import("./actions");

const good = (): SettingsDraft => draftFromSettings(DEFAULT_MEMBERSHIP_SETTINGS);
const rows = () => db.tables.membership_settings ?? [];
/** Save as a form filled from whatever is stored now would. */
const save = (draft: unknown, agreed?: string) =>
  saveMembershipSettingsAction(draft, agreed, (rows()[0]?.updated_at as string | undefined) ?? null);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-10T17:00:00Z"));
  revalidatePath.mockClear();
  requireAdmin.mockReset().mockResolvedValue({ userId: "admin-1" });
  db = fakeDb({
    products: [
      { slug: "team-review-basic", name: "Basic Review", family: "team-review", price_cents: 495, is_active: true },
      { slug: "team-review-premium", name: "Premium Review", family: "team-review", price_cents: 1995, is_active: true },
      { slug: "beacon-plus-season", family: "beacon-plus" },
    ],
  });
});

describe("saveMembershipSettingsAction", () => {
  it("refuses a caller who is not an admin and writes nothing", async () => {
    requireAdmin.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(save(good())).rejects.toThrow("NEXT_REDIRECT");
    expect(rows()).toEqual([]);
  });

  it("refuses an incomplete form rather than saving defaults for it", async () => {
    const result = await save({ text: {}, flags: {} });
    expect(result.ok).toBe(false);
    expect(rows()).toEqual([]);
  });

  it("names each bad field and writes nothing", async () => {
    const draft = good();
    draft.text.graceDays = "90";
    draft.text["reminders.expiryDays"] = "14, soon";
    const result = await save(draft);
    expect(result).toMatchObject({
      ok: false,
      fieldErrors: { graceDays: expect.any(String), "reminders.expiryDays": expect.any(String) },
    });
    expect(rows()).toEqual([]);
  });

  it("refuses a review product that is not a team review", async () => {
    const draft = good();
    draft.text["perks.yearly"] = "beacon-plus-season";
    const result = await save(draft);
    expect(result).toMatchObject({ ok: false, fieldErrors: { "perks.yearly": expect.any(String) } });
    expect(rows()).toEqual([]);
  });

  it("writes the whole document with who saved it", async () => {
    const draft = good();
    draft.flags["sales.enabled"] = true;
    draft.text["season.stepDownCents"] = "5";
    const result = await save(draft);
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

  it("rebuilds both llms files after a save, and not after a refused one", async () => {
    const draft = good();
    draft.text.graceDays = "90";
    await save(draft);
    expect(revalidatePath).not.toHaveBeenCalled();
    await save(good());
    expect(revalidatePath).toHaveBeenCalledWith("/llms.txt");
    expect(revalidatePath).toHaveBeenCalledWith("/llms-full.txt");
  });

  it("refuses an off-sale review only while memberships are sold", async () => {
    db.tables.products[1].is_active = false;
    const draft = good();
    expect((await save(draft)).ok).toBe(true);
    draft.flags["sales.enabled"] = true;
    expect(await save(draft)).toMatchObject({
      ok: false,
      fieldErrors: { "perks.yearly": expect.stringContaining("off sale") },
    });
  });

  it("refuses the same review for a season pass and a year", async () => {
    const draft = good();
    draft.text["perks.yearly"] = "team-review-basic";
    expect(await save(draft)).toMatchObject({
      ok: false,
      fieldErrors: { "perks.yearly": expect.stringContaining("different review") },
    });
    expect(rows()).toEqual([]);
  });

  it("refuses the two reviews chosen the wrong way round", async () => {
    const draft = good();
    draft.text["perks.season"] = "team-review-premium";
    draft.text["perks.yearly"] = "team-review-basic";
    expect(await save(draft)).toMatchObject({
      ok: false,
      fieldErrors: { "perks.yearly": expect.stringContaining("the two look swapped") },
    });
    expect(rows()).toEqual([]);
  });

  describe("moving the paywall date", () => {
    const sold = (id: string, over: Record<string, unknown> = {}) => ({
      id,
      source: "order",
      starts_at: "2027-02-01T05:00:00.000Z",
      ends_at: "2027-03-01T05:00:00.000Z",
      revoked_at: null,
      ...over,
    });
    const moved = (date: string) => {
      const draft = good();
      draft.text.programStartsOn = date;
      return draft;
    };
    const question = async (date: string) => {
      const result = await save(moved(date));
      if (result.ok || !result.question) throw new Error("no question was asked");
      expect(rows()).toEqual([]);
      return result.question;
    };
    beforeEach(() => {
      db.tables.membership_periods = [
        sold("a"),
        sold("season", { starts_at: "2027-08-01T04:00:00.000Z", ends_at: "2028-02-01T05:00:00.000Z" }),
        sold("refunded", { revoked_at: "2027-01-05T00:00:00.000Z" }),
        sold("free", { source: "admin" }),
      ];
    });

    it("says who is locked out by an earlier date, and saves only once agreed", async () => {
      const asked = await question("2027-01-15");
      expect(asked.title).toBe("Move the paywall date to January 15, 2027?");
      expect(asked.body).toContain("2 sold membership periods are running or still to come");
      expect(asked.body).toContain(
        "1 of them starts on February 1, 2027, the old date. From January 15, 2027 until then the premium features are locked",
      );
      expect(asked.body).toContain("Review codes already sent keep their end date.");
      expect(asked.body).not.toContain("Orders, Coupons");
      expect(await save(moved("2027-01-15"), asked.key)).toMatchObject({ ok: true });
      expect(rows()[0].settings).toMatchObject({ programStartsOn: "2027-01-15" });
    });

    it("says whose paid days are used up by a later date", async () => {
      const { body } = await question("2027-03-01");
      expect(body).toContain("free for everyone until March 1, 2027. 1 of them starts before that");
      expect(body).toContain(
        "Review codes already sent keep their end date. The terms count a code from the new date when that is later, so give each unused code a later end under Orders, Coupons.",
      );
    });

    it("asks again when a membership was sold in the meantime", async () => {
      const { key } = await question("2027-01-15");
      db.tables.membership_periods.push(sold("b"));
      expect(await save(moved("2027-01-15"), key)).toMatchObject({
        ok: false,
        question: { body: expect.stringContaining("3 sold membership periods") },
      });
      expect(rows()).toEqual([]);
    });

    it("asks nothing when the date stays or nothing was sold", async () => {
      expect((await save(good())).ok).toBe(true);
      db.tables.membership_settings = [];
      db.tables.membership_periods = [];
      expect((await save(moved("2027-01-15"))).ok).toBe(true);
    });

    it("saves nothing when the count cannot be read", async () => {
      db.failNext("membership_periods", "select");
      expect(await save(moved("2027-01-15"))).toMatchObject({
        ok: false,
        error: expect.stringContaining("nothing was saved"),
      });
      expect(rows()).toEqual([]);
    });
  });
});
