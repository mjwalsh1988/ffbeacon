import { describe, expect, it } from "vitest";
import { findCompletedWeek, pickCompletedWeek } from "./completed-week";

describe("pickCompletedWeek", () => {
  it("skips a week at 7 percent of the prior week", () => {
    expect(pickCompletedWeek(9, 151, 2052)).toBe(8);
  });

  it("keeps a week at or above 60 percent", () => {
    expect(pickCompletedWeek(8, 2052, 2067)).toBe(8);
    expect(pickCompletedWeek(8, 1200, 2000)).toBe(8);
  });

  it("skips week 1 under 1,500 rows", () => {
    expect(pickCompletedWeek(1, 1499, 0)).toBeNull();
    expect(pickCompletedWeek(1, 1500, 0)).toBe(1);
  });

  it("returns null with no weeks", () => {
    expect(pickCompletedWeek(null, 0, 0)).toBeNull();
  });
});

/** Latest week 15, with the given row counts for weeks 15 and 14. */
function statsClient(latest: number, prior: number, week = 15) {
  return {
    from: () => ({
      select: (_cols: string, opts?: { head?: boolean }) => {
        let asked = 0;
        const q = {
          eq: (col: string, v: number) => {
            if (col === "week") asked = v;
            return q;
          },
          order: () => q,
          limit: () => Promise.resolve({ data: [{ week }], error: null }),
          then: (resolve: (v: unknown) => void) => resolve({ count: asked === week ? latest : prior, error: null }),
        };
        void opts;
        return q;
      },
    }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

describe("findCompletedWeek around the Monday night game", () => {
  const at = async (iso: string, latest = 2248, week = 15) =>
    (await findCompletedWeek(statsClient(latest, 2242, week), 2026, new Date(iso))).week;

  it("does not count the latest week on a Monday build", async () => {
    // Monday December 21, noon Eastern: the night game has not been played.
    expect(await at("2026-12-21T17:00:00Z")).toBe(14);
  });

  it("holds it back until Tuesday 6:00 AM Eastern", async () => {
    expect(await at("2026-12-20T05:00:00Z", 2401)).toBe(14); // Sunday 00:00
    expect(await at("2026-12-22T10:59:00Z", 2401)).toBe(14); // Tuesday 05:59
    expect(await at("2026-12-22T11:00:00Z", 2401)).toBe(15); // Tuesday 06:00
    expect(await at("2026-12-22T17:00:00Z", 2401)).toBe(15);
  });

  it("answers null when week 1 is the only week", async () => {
    expect(await at("2026-09-14T17:00:00Z", 2000, 1)).toBeNull();
  });

  it("counts the last week once the regular season is over", async () => {
    expect(await at("2027-01-18T17:00:00Z", 2248, 18)).toBe(18);
  });
});
