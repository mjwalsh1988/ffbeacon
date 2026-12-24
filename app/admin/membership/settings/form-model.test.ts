import { describe, expect, it } from "vitest";
import { DEFAULT_MEMBERSHIP_SETTINGS } from "@/lib/membership/default-settings";
import { buyerView } from "./buyer-view";
import { draftFromSettings, settingsFromDraft } from "./form-model";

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
});
