/**
 * An included review code is good for a set number of months. A membership
 * bought before the program opens used to lose the waiting time: a yearly paid
 * for on 2026-12-24 had a code that ran out five weeks before the year did.
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_MEMBERSHIP_SETTINGS } from "./default-settings";
import { perkCodeExpiry } from "./perk-codes";
import { addMonthsEastern } from "./periods";
import { programStart } from "./features";

const settings = { ...DEFAULT_MEMBERSHIP_SETTINGS, programStartsOn: "2027-02-01" };
const months = settings.perks.validMonths;

describe("when an included review code expires", () => {
  it("counts from the program opening for a membership bought ahead", () => {
    const paid = new Date("2026-12-24T15:00:00Z");
    expect(perkCodeExpiry(paid, settings).toISOString()).toBe(
      addMonthsEastern(programStart(settings), months).toISOString(),
    );
  });

  it("counts from the day it is made once the program is open", () => {
    const paid = new Date("2027-03-10T15:00:00Z");
    expect(perkCodeExpiry(paid, settings).toISOString()).toBe(
      addMonthsEastern(paid, months).toISOString(),
    );
  });
});
