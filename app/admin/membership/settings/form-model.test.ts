import { describe, expect, it } from "vitest";
import { DEFAULT_MEMBERSHIP_SETTINGS } from "@/lib/membership/default-settings";
import { buyerView } from "./buyer-view";
import {
  draftFromSettings,
  draftFromStored,
  FIELD_LABELS,
  FLAG_FIELDS,
  premiumField,
  settingsFromDraft,
  TEXT_FIELDS,
} from "./form-model";

const defaults = DEFAULT_MEMBERSHIP_SETTINGS;

describe("settingsFromDraft", () => {
  it("gives back what draftFromSettings was given", () => {
    expect(settingsFromDraft(draftFromSettings(defaults))).toEqual({ ok: true, settings: defaults });
  });

  it("sorts and de-duplicates the reminder days, and allows none", () => {
    const draft = draftFromSettings(defaults);
    draft.text["reminders.expiryDays"] = "3, 30,3";
    draft.text["reminders.monthlyExpiryDays"] = " ";
    const result = settingsFromDraft(draft);
    expect(result.ok && result.settings.reminders.expiryDays).toEqual([30, 3]);
    expect(result.ok && result.settings.reminders.monthlyExpiryDays).toEqual([]);
  });

  it.each([
    ["programStartsOn", "2027-02-30"],
    ["programStartsOn", "0207-02-01"],
    ["season.endMonth", "8"],
    ["season.startDay", ""],
    ["season.stepDownCents", "7,50"],
    ["perks.validMonths", "0"],
    ["rankingBoards.freeLimit", "0"],
    ["rankingBoards.memberLimit", "1"],
    ["rankingBoards.memberLimit", "101"],
    ["perks.freeAddOnDiscountPercent", "101"],
  ] as const)("refuses %s set to %j on that field", (name, value) => {
    const draft = draftFromSettings(defaults);
    draft.text[name] = value;
    const result = settingsFromDraft(draft);
    expect(result.ok ? [] : Object.keys(result.fieldErrors)).toEqual([name]);
  });
});

describe("buyerView", () => {
  const line = (label: string, iso: string) =>
    buyerView(defaults, { priceCents: 4499, onSale: true }, new Date(iso)).find((l) => l.label === label)?.value;

  it("sells the first season after the program opens at full price", () => {
    expect(line("A new season pass covers", "2026-12-23T17:00:00Z")).toBe(
      "August 1, 2027 through January 31, 2028",
    );
    expect(line("Season pass price today", "2026-12-23T17:00:00Z")).toBe("$44.99, the full price");
    expect(line("Game Plan today", "2026-12-23T17:00:00Z")).toBe("Free for everyone");
  });

  it("shows the mid-season price and the paid feature", () => {
    expect(line("Season pass price today", "2027-10-15T12:00:00Z")).toBe("$29.99, $15.00 off $44.99");
    expect(line("Game Plan today", "2027-10-15T12:00:00Z")).toBe("For members only");
  });

  it("states the whole rule when the member limit is below the free one", () => {
    const draft = draftFromSettings(defaults);
    draft.text["rankingBoards.freeLimit"] = "5";
    draft.text["rankingBoards.memberLimit"] = "4";
    draft.flags[premiumField("ranking-boards")] = true;
    expect(settingsFromDraft(draft)).toMatchObject({
      ok: false,
      fieldErrors: {
        "rankingBoards.memberLimit":
          "Enter a whole number from 1 to 100. It cannot be lower than the free limit, and must be higher while the ranking board switch is on.",
      },
    });
  });

  it("asks for a lower free limit while the ranking board switch is on", () => {
    const save = (on: boolean) => {
      const draft = draftFromSettings(defaults);
      draft.text["rankingBoards.freeLimit"] = "25";
      draft.flags[premiumField("ranking-boards")] = on;
      return settingsFromDraft(draft);
    };
    expect(save(false)).toMatchObject({ ok: true });
    expect(save(true)).toMatchObject({
      ok: false,
      fieldErrors: {
        "rankingBoards.memberLimit":
          "While the ranking board switch is on, enter a number higher than the free limit.",
      },
    });
  });

  it("shows the ranking board limits each way", () => {
    const on = { ...defaults, features: { ...defaults.features, "ranking-boards": { premium: true } } };
    const boards = (settings: typeof defaults, iso: string) =>
      buyerView(settings, { priceCents: 4499, onSale: true }, new Date(iso)).find(
        (l) => l.label === "Ranking boards today",
      )?.value;
    expect(boards(defaults, "2027-10-15T12:00:00Z")).toBe("Up to 25 for everyone");
    expect(boards(on, "2026-12-23T17:00:00Z")).toBe("Up to 25 for everyone");
    expect(boards(on, "2027-10-15T12:00:00Z")).toBe("2 with a free account, up to 25 for members");
  });
});

describe("draftFromStored", () => {
  const stored = (over: Record<string, unknown>) => ({
    ...structuredClone(DEFAULT_MEMBERSHIP_SETTINGS),
    ...over,
  });

  it("keeps the stored prices and sales switch while another field is fixed", () => {
    const season = { ...DEFAULT_MEMBERSHIP_SETTINGS.season, stepDownCents: 500, minPriceCents: 250 };
    const { draft, errors } = draftFromStored(
      stored({ sales: { enabled: true }, season, graceDays: 90 }),
    );
    expect(Object.keys(errors)).toEqual(["graceDays"]);
    draft.text.graceDays = "7";
    const saved = settingsFromDraft(draft);
    expect(saved.ok && saved.settings.sales.enabled).toBe(true);
    expect(saved.ok && saved.settings.season).toEqual(season);
  });

  it.each([["750"], [-5], [7.5], [null], [2_000_000]])(
    "never turns a bad stored price %j into another price",
    (bad) => {
      const season = { ...DEFAULT_MEMBERSHIP_SETTINGS.season, stepDownCents: bad };
      const { draft, errors } = draftFromStored(stored({ season }));
      expect(errors["season.stepDownCents"]).toBeDefined();
      expect(settingsFromDraft(draft).ok).toBe(false);
    },
  );

  it("refuses to save over a wrong parent or list, and names a bad switch", () => {
    const wrong = draftFromStored(stored({ season: 5, reminders: null, sales: { enabled: "yes" } }));
    expect(wrong.draft.flags["sales.enabled"]).toBe(false);
    expect(Object.keys(wrong.errors)).toEqual(
      expect.arrayContaining(["sales.enabled", "season.minPriceCents", "reminders.expiryDays"]),
    );
  });

  it("has a label for every field", () => {
    for (const field of [...TEXT_FIELDS, ...FLAG_FIELDS]) expect(FIELD_LABELS[field]).toBeTruthy();
  });
});
