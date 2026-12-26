import { afterEach, describe, expect, it, vi } from "vitest";
import { seasonOptions } from "./season-options";

/** Midday on the 15th, so server time and Eastern time agree on the month. */
const at = (year: number, month: number) => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(Date.UTC(year, month - 1, 15, 17)));
};

describe("seasonOptions", () => {
  afterEach(() => vi.useRealTimers());

  it.each([1, 2])("month %i opens on last year's season and offers the new year last", (month) => {
    at(2027, month);
    expect(seasonOptions()).toEqual(["2026", "2025", "2027"]);
  });

  it.each([3, 4, 5, 6, 7, 8, 9, 10, 11, 12])(
    "month %i offers the season and the one before",
    (month) => {
      at(2026, month);
      expect(seasonOptions()).toEqual(["2026", "2025"]);
    },
  );

  it("still offers no new year on December 31 in Eastern time", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-01T02:00:00Z"));
    expect(seasonOptions()).toEqual(["2026", "2025"]);
  });

  it("moves to the new season on March 1", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-03-01T17:00:00Z"));
    expect(seasonOptions()).toEqual(["2027", "2026"]);
  });
});
