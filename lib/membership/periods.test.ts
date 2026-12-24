import { describe, expect, it } from "vitest";
import { DEFAULT_MEMBERSHIP_SETTINGS } from "./default-settings";
import {
  accessTimeline,
  activePeriod,
  addMonthsEastern,
  coverageEnd,
  effectiveEnd,
  endThroughNextCharge,
  hasAccess,
  heldSeasonYears,
  isLive,
  nextPeriodWindow,
} from "./periods";
import type { MembershipPeriod, MembershipPlan } from "./types";

const settings = DEFAULT_MEMBERSHIP_SETTINGS;
const at = (iso: string) => new Date(iso);

function period(
  startsAt: string,
  endsAt: string,
  extra: Partial<MembershipPeriod> = {},
): MembershipPeriod {
  return {
    id: startsAt,
    userId: "user",
    plan: "monthly",
    startsAt,
    endsAt,
    seasonYear: null,
    source: "order",
    orderId: null,
    subscriptionId: null,
    revokedAt: null,
    revokedReason: null,
    ...extra,
  };
}

describe("endThroughNextCharge", () => {
  const ends = at("2027-03-28T17:00:00Z");
  it("moves the end later, never earlier", () => {
    expect(endThroughNextCharge(ends, "2027-03-31T16:00:00Z")).toEqual(at("2027-03-31T16:00:00Z"));
    expect(endThroughNextCharge(ends, "2027-03-20T16:00:00Z")).toEqual(ends);
    expect(endThroughNextCharge(ends, null)).toEqual(ends);
  });
});

const march = period("2027-03-01T05:00:00Z", "2027-04-01T04:00:00Z");
const april = period("2027-04-01T04:00:00Z", "2027-05-01T04:00:00Z");
const june = period("2027-06-01T04:00:00Z", "2027-07-01T04:00:00Z");
const revoked = period("2027-03-01T05:00:00Z", "2028-03-01T05:00:00Z", {
  plan: "yearly",
  revokedAt: "2027-03-10T12:00:00Z",
  revokedReason: "refund",
});

describe("effectiveEnd and isLive", () => {
  it("ends at the earlier of the end and the revocation", () => {
    expect(effectiveEnd(march).toISOString()).toBe("2027-04-01T04:00:00.000Z");
    expect(effectiveEnd(revoked).toISOString()).toBe("2027-03-10T12:00:00.000Z");
    const late = period(march.startsAt, march.endsAt, { revokedAt: "2027-05-01T00:00:00Z" });
    expect(effectiveEnd(late).toISOString()).toBe("2027-04-01T04:00:00.000Z");
  });

  it("includes the start and excludes the end", () => {
    expect(isLive(march, at("2027-03-01T04:59:59Z"))).toBe(false);
    expect(isLive(march, at("2027-03-01T05:00:00Z"))).toBe(true);
    expect(isLive(march, at("2027-04-01T03:59:59Z"))).toBe(true);
    expect(isLive(march, at("2027-04-01T04:00:00Z"))).toBe(false);
  });

  it("stops a revoked period when it was revoked", () => {
    expect(hasAccess([revoked], at("2027-03-10T11:59:59Z"))).toBe(true);
    expect(hasAccess([revoked], at("2027-03-10T12:00:00Z"))).toBe(false);
  });

  it("has no access with no periods or in a gap", () => {
    expect(hasAccess([], at("2027-03-15T00:00:00Z"))).toBe(false);
    expect(hasAccess([march, june], at("2027-05-15T00:00:00Z"))).toBe(false);
  });
});

describe("activePeriod", () => {
  const now = at("2027-03-15T00:00:00Z");
  const comp = period(march.startsAt, "2029-01-01T00:00:00Z", { plan: "comp", id: "comp" });
  const yearly = period(march.startsAt, "2028-03-01T05:00:00Z", { plan: "yearly", id: "year" });

  it("prefers the biggest paid plan over a longer grant", () => {
    expect(activePeriod([march, comp, yearly], now)?.id).toBe("year");
    expect(activePeriod([comp, march], now)?.id).toBe(march.id);
    expect(activePeriod([comp], now)?.id).toBe("comp");
  });

  it("takes the later end between equal plans", () => {
    const longer = period(march.startsAt, "2027-04-15T04:00:00Z", { id: "longer" });
    expect(activePeriod([march, longer], now)?.id).toBe("longer");
  });

  it("is null without a live period", () => {
    expect(activePeriod([june], now)).toBeNull();
  });
});

describe("coverageEnd and accessTimeline", () => {
  const now = at("2027-03-15T00:00:00Z");

  it("walks touching periods", () => {
    expect(coverageEnd([april, june, march], now)?.toISOString()).toBe("2027-05-01T04:00:00.000Z");
  });

  it("walks overlapping periods, keeping the furthest end", () => {
    const inside = period("2027-03-05T00:00:00Z", "2027-03-06T00:00:00Z");
    const over = period("2027-03-20T00:00:00Z", "2027-04-10T00:00:00Z");
    expect(coverageEnd([march, inside, over], now)?.toISOString()).toBe(
      "2027-04-10T00:00:00.000Z",
    );
  });

  it("is null without access now", () => {
    expect(coverageEnd([june], now)).toBeNull();
    expect(coverageEnd([], now)).toBeNull();
  });

  it("ignores revoked periods", () => {
    expect(coverageEnd([revoked, march], now)?.toISOString()).toBe("2027-04-01T04:00:00.000Z");
    expect(accessTimeline([revoked], now)).toEqual([]);
  });

  it("lists current and future windows, merged and sorted", () => {
    const past = period("2027-01-01T00:00:00Z", "2027-02-01T00:00:00Z");
    expect(accessTimeline([june, april, past, march], now)).toEqual([
      { startsAt: at(march.startsAt), endsAt: at(april.endsAt) },
      { startsAt: at(june.startsAt), endsAt: at(june.endsAt) },
    ]);
  });

  it("drops a window that ends exactly now", () => {
    expect(accessTimeline([march], at(march.endsAt))).toEqual([]);
  });
});

describe("addMonthsEastern", () => {
  const add = (iso: string, months: number) => addMonthsEastern(at(iso), months).toISOString();

  it("keeps the Eastern wall clock across the spring change", () => {
    expect(add("2027-03-10T17:00:00.000Z", 1)).toBe("2027-04-10T16:00:00.000Z");
  });

  it("keeps the Eastern wall clock across the fall change", () => {
    expect(add("2027-10-10T16:00:00.000Z", 1)).toBe("2027-11-10T17:00:00.000Z");
  });

  it("clamps to the end of February", () => {
    expect(add("2027-01-31T17:00:00.000Z", 1)).toBe("2027-02-28T17:00:00.000Z");
    expect(add("2028-01-31T17:00:00.000Z", 1)).toBe("2028-02-29T17:00:00.000Z");
  });

  it("clamps a 31st to a 30 day month", () => {
    expect(add("2027-03-31T16:00:00.000Z", 1)).toBe("2027-04-30T16:00:00.000Z");
  });

  it("adds a year from a leap day", () => {
    expect(add("2028-02-29T17:00:00.000Z", 12)).toBe("2029-02-28T17:00:00.000Z");
  });

  it("uses the Eastern date, not the UTC one", () => {
    // 11:30 PM Eastern on January 31.
    expect(add("2027-02-01T04:30:00.000Z", 1)).toBe("2027-03-01T04:30:00.000Z");
  });

  it("crosses the year and keeps seconds and milliseconds", () => {
    expect(add("2027-12-15T12:34:56.789Z", 1)).toBe("2028-01-15T12:34:56.789Z");
  });

  it("moves a time that does not exist forward an hour", () => {
    // 2:30 AM on March 14, 2027 is skipped.
    expect(add("2027-02-14T07:30:00.000Z", 1)).toBe("2027-03-14T07:30:00.000Z");
  });
});

describe("nextPeriodWindow", () => {
  const next = (
    plan: MembershipPlan,
    paidAt: string,
    periods: MembershipPeriod[] = [],
    seasonYear: number | null = null,
  ) => {
    const window = nextPeriodWindow({ plan, periods, paidAt: at(paidAt), settings, seasonYear });
    return [window.startsAt.toISOString(), window.endsAt.toISOString(), window.seasonYear];
  };

  it("starts a first monthly period at payment", () => {
    expect(next("monthly", "2027-03-15T16:00:00Z")).toEqual([
      "2027-03-15T16:00:00.000Z",
      "2027-04-15T16:00:00.000Z",
      null,
    ]);
  });

  it("starts a purchase before the paywall on the paywall date", () => {
    expect(next("monthly", "2027-01-05T12:00:00Z")).toEqual([
      "2027-02-01T05:00:00.000Z",
      "2027-03-01T05:00:00.000Z",
      null,
    ]);
    expect(next("yearly", "2027-01-05T12:00:00Z")).toEqual([
      "2027-02-01T05:00:00.000Z",
      "2028-02-01T05:00:00.000Z",
      null,
    ]);
  });

  it("appends to two purchases made before the paywall", () => {
    const first = period("2027-02-01T05:00:00Z", "2027-03-01T05:00:00Z");
    expect(next("monthly", "2027-01-05T12:00:00Z", [first])).toEqual([
      "2027-03-01T05:00:00.000Z",
      "2027-04-01T04:00:00.000Z",
      null,
    ]);
  });

  it("appends after existing coverage, including a future period that touches", () => {
    expect(next("monthly", "2027-03-15T16:00:00Z", [march, april])).toEqual([
      "2027-05-01T04:00:00.000Z",
      "2027-06-01T04:00:00.000Z",
      null,
    ]);
    expect(next("yearly", "2027-03-15T16:00:00Z", [march])).toEqual([
      "2027-04-01T04:00:00.000Z",
      "2028-04-01T04:00:00.000Z",
      null,
    ]);
  });

  it("starts at payment after a gap", () => {
    expect(next("monthly", "2027-05-15T16:00:00Z", [march])).toEqual([
      "2027-05-15T16:00:00.000Z",
      "2027-06-15T16:00:00.000Z",
      null,
    ]);
  });

  it("ignores revoked periods", () => {
    expect(next("monthly", "2027-03-05T16:00:00Z", [revoked])[0]).toBe("2027-03-05T16:00:00.000Z");
  });

  it("gives a season pass its season's dates, whenever bought", () => {
    const season2027 = ["2027-08-01T04:00:00.000Z", "2028-02-01T05:00:00.000Z", 2027];
    expect(next("season", "2027-03-15T16:00:00Z", [], 2027)).toEqual(season2027);
    expect(next("season", "2027-11-15T16:00:00Z", [march], 2027)).toEqual(season2027);
    expect(next("season", "2027-11-15T16:00:00Z", [], 2028)).toEqual([
      "2028-08-01T04:00:00.000Z",
      "2029-02-01T05:00:00.000Z",
      2028,
    ]);
  });

  it("refuses a season pass without a season", () => {
    expect(() => next("season", "2027-03-15T16:00:00Z")).toThrow();
  });
});

describe("heldSeasonYears", () => {
  const pass = (year: number, extra: Partial<MembershipPeriod> = {}) =>
    period(`${year}-08-01T04:00:00Z`, `${year + 1}-02-01T05:00:00Z`, {
      plan: "season",
      seasonYear: year,
      ...extra,
    });

  it("lists unended, unrevoked season passes only", () => {
    const periods = [
      pass(2029),
      pass(2027),
      pass(2026),
      pass(2028, { revokedAt: "2027-09-01T00:00:00Z", revokedReason: "upgrade" }),
      march,
    ];
    expect(heldSeasonYears(periods, at("2027-09-15T00:00:00Z"))).toEqual([2027, 2029]);
  });

  it("drops a season at its end", () => {
    expect(heldSeasonYears([pass(2027)], at("2028-02-01T04:59:59Z"))).toEqual([2027]);
    expect(heldSeasonYears([pass(2027)], at("2028-02-01T05:00:00Z"))).toEqual([]);
  });
});
