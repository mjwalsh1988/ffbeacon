import { describe, expect, it } from "vitest";
import { easternEpoch, easternParts } from "@/lib/relays/eastern-time";
import { usualSeasonStart } from "@/lib/relays/week";
import { periodForOffSeasonClose, periodForWeek, resolveCadence } from "./cadence";

const SETTINGS = { enabled: true, offSeasonMonthly: false, runWeekday: 2, runHourEt: 9 };
const STATE = { season: "2026", season_type: "regular", week: 2, season_start_date: "2026-09-10" };

describe("resolveCadence in season", () => {
  it("says week 1 is due from Tuesday 9 AM Eastern after Monday night", () => {
    const out = resolveCadence(STATE, SETTINGS, easternEpoch(2026, 9, 15, 9, 5));
    expect(out.period).toMatchObject({ week: 1, phase: "regular", cadence: "weekly" });
    expect(easternParts(out.period!.periodStart)).toMatchObject({ month: 9, day: 8, hour: 9 });
    expect(easternParts(out.period!.periodEnd)).toMatchObject({ month: 9, day: 15, hour: 9 });
    expect(out.period!.suggestedSlug).toBe("week-1-fantasy-football-news-injuries-2026");
  });

  it("before the close it still reports the previous period and the next close", () => {
    const out = resolveCadence(STATE, SETTINGS, easternEpoch(2026, 9, 21, 12));
    expect(out.period?.week).toBe(1);
    expect(easternParts(out.nextClose!)).toMatchObject({ month: 9, day: 22, hour: 9 });
  });

  it("counts the playoffs as post-season weeks", () => {
    const out = resolveCadence(STATE, SETTINGS, easternEpoch(2027, 1, 20, 12));
    expect(out.period).toMatchObject({ week: 19, phase: "post" });
  });

  it("never reports a period whose end is still in the future, across the November change", () => {
    // 2026-11-10 is the first Tuesday after daylight saving ends, and the cron
    // fires at 13:00 UTC, which is 8 AM Eastern that morning. A fixed seven-day
    // millisecond grid called week 9 closed an hour before it closed.
    const beforeClose = easternEpoch(2026, 11, 10, 8, 0);
    const before = resolveCadence(STATE, SETTINGS, beforeClose);
    expect(before.period?.week).toBe(8);
    expect(Date.parse(before.period!.periodEnd)).toBeLessThanOrEqual(beforeClose);
    expect(easternParts(before.nextClose!)).toMatchObject({ month: 11, day: 10, hour: 9 });

    const after = resolveCadence(STATE, SETTINGS, easternEpoch(2026, 11, 10, 9, 5));
    expect(after.period?.week).toBe(9);
    expect(easternParts(after.period!.periodEnd)).toMatchObject({ month: 11, day: 10, hour: 9 });
  });

  it("honors a different close weekday and hour", () => {
    const out = resolveCadence(STATE, { ...SETTINGS, runWeekday: 3, runHourEt: 6 }, easternEpoch(2026, 9, 16, 7));
    expect(out.period?.week).toBe(1);
    expect(easternParts(out.period!.periodEnd)).toMatchObject({ weekday: 3, hour: 6 });
  });
});

describe("resolveCadence around the season", () => {
  it("gives pre-season periods counted in weeks to kickoff", () => {
    const out = resolveCadence({ ...STATE, season_type: "pre" }, SETTINGS, easternEpoch(2026, 8, 26, 12));
    expect(out.period?.phase).toBe("pre");
    expect(out.period?.preSeasonWeek).toBe(3);
  });

  it("closes off-season periods on the 1st and 16th, or the 1st only when monthly", () => {
    const off = { ...STATE, season_type: "off" };
    const bi = resolveCadence(off, SETTINGS, easternEpoch(2026, 5, 20, 12));
    expect(bi.period).toMatchObject({ phase: "off", cadence: "biweekly" });
    expect(easternParts(bi.period!.periodStart)).toMatchObject({ month: 5, day: 1, hour: 9 });
    expect(easternParts(bi.period!.periodEnd)).toMatchObject({ month: 5, day: 16, hour: 9 });
    const monthly = resolveCadence(off, { ...SETTINGS, offSeasonMonthly: true }, easternEpoch(2026, 5, 20, 12));
    expect(monthly.period).toMatchObject({ cadence: "monthly" });
    expect(easternParts(monthly.period!.periodStart)).toMatchObject({ month: 4, day: 1 });
    expect(easternParts(monthly.period!.periodEnd)).toMatchObject({ month: 5, day: 1 });
  });

  it("hands over from the off-season to the pre-season with no uncovered days", () => {
    const off = { ...STATE, season_type: "off" };
    // Mid-July: the last close was the 16th.
    const july = resolveCadence(off, SETTINGS, easternEpoch(2026, 7, 25, 12));
    expect(easternParts(july.period!.periodEnd)).toMatchObject({ month: 7, day: 16, hour: 9 });
    // Early August, inside the first pre-season week: the August 1 close is
    // reported rather than the stale July one.
    const august = resolveCadence(off, SETTINGS, easternEpoch(2026, 8, 2, 12));
    expect(august.period?.phase).toBe("off");
    expect(easternParts(august.period!.periodStart)).toMatchObject({ month: 7, day: 16 });
    expect(easternParts(august.period!.periodEnd)).toMatchObject({ month: 8, day: 1, hour: 9 });
    // The first pre-season period picks up exactly where that one ended.
    const pre = resolveCadence({ ...STATE, season_type: "pre" }, SETTINGS, easternEpoch(2026, 8, 5, 12));
    expect(pre.period?.phase).toBe("pre");
    expect(pre.period!.periodStart).toBe(august.period!.periodEnd);
    expect(easternParts(pre.period!.periodEnd)).toMatchObject({ month: 8, day: 4, hour: 9 });
  });

  it("declares nothing when Sleeper is unreachable or the desk is off", () => {
    expect(resolveCadence(null, SETTINGS, Date.now()).period).toBeNull();
    expect(resolveCadence(STATE, { ...SETTINGS, enabled: false }, Date.now()).period).toBeNull();
  });
});

describe("overrides", () => {
  it("names a past week's exact window", () => {
    const p = periodForWeek(STATE, SETTINGS, 1)!;
    expect(easternParts(p.periodStart)).toMatchObject({ month: 9, day: 8, hour: 9 });
    expect(easternParts(p.periodEnd)).toMatchObject({ month: 9, day: 15, hour: 9 });
    expect(periodForWeek(STATE, SETTINGS, 40)).toBeNull();
  });

  it("names an off-season close and rejects a date that is not one", () => {
    expect(periodForOffSeasonClose(STATE, SETTINGS, "2026-07-16")).toMatchObject({ phase: "off" });
    expect(periodForOffSeasonClose(STATE, SETTINGS, "2026-07-10")).toBeNull();
  });
});

describe("the playoffs and the two-week Super Bowl edition", () => {
  const S2026 = { season: "2026", season_type: "post", week: 3, season_start_date: "2026-09-09" };
  /** Sleeper has already named the next season. */
  const FLIPPED = { season: "2027", season_type: "off", week: 0, season_start_date: "2027-09-09" };
  const S2027 = { season: "2027", season_type: "post", week: 3, season_start_date: "2027-09-09" };
  const at = (y: number, m: number, d: number, h = 12, min = 0) => easternEpoch(y, m, d, h, min);
  const open = (y: number, m: number, d: number) => new Date(easternEpoch(y, m, d, 9)).toISOString();

  it("runs week 18 and the first three playoff rounds a week at a time", () => {
    const cases = [
      [at(2027, 1, 12, 9, 5), 18, "regular", open(2027, 1, 5), open(2027, 1, 12)],
      [at(2027, 1, 19, 9, 5), 19, "post", open(2027, 1, 12), open(2027, 1, 19)],
      [at(2027, 1, 26, 9, 5), 20, "post", open(2027, 1, 19), open(2027, 1, 26)],
      [at(2027, 2, 2, 9, 5), 21, "post", open(2027, 1, 26), open(2027, 2, 2)],
    ] as const;
    for (const [now, week, phase, periodStart, periodEnd] of cases) {
      expect(resolveCadence(S2026, SETTINGS, now).period).toMatchObject({ week, phase, periodStart, periodEnd });
    }
  });

  describe.each([
    ["Sleeper on the season that is ending", S2026],
    ["Sleeper already on the next season", FLIPPED],
  ])("%s", (_name, state) => {
    const run = (now: number) => resolveCadence(state, SETTINGS, now);

    it("offers nothing new on February 9", () => {
      expect(run(at(2027, 2, 2, 9, 5)).nextClose).toBe(open(2027, 2, 16));
      for (const now of [at(2027, 2, 9, 9, 5), at(2027, 2, 10), at(2027, 2, 16, 8, 59)]) {
        const out = run(now);
        expect(out.period).toMatchObject({ season: "2026", week: 21, periodEnd: open(2027, 2, 2) });
        expect(out.nextClose).toBe(open(2027, 2, 16));
      }
    });

    it("publishes one Super Bowl period on February 16 and keeps it until March 1", () => {
      const superBowl = {
        season: "2026",
        week: 22,
        phase: "post",
        periodStart: open(2027, 2, 2),
        periodEnd: open(2027, 2, 16),
        suggestedSlug: "super-bowl-fantasy-football-news-injuries-2026",
      };
      const first = run(at(2027, 2, 16, 9, 0));
      expect(first.period).toMatchObject(superBowl);
      expect(first.nextClose).toBe(open(2027, 3, 1));
      expect(run(at(2027, 2, 23)).period).toMatchObject(superBowl);
      expect(run(at(2027, 3, 1, 8, 59)).period).toMatchObject(superBowl);
    });

    it("starts the off-season where the Super Bowl period ended", () => {
      // The off-season label is unchanged: the season Sleeper names, or the calendar year after March.
      expect(run(at(2027, 3, 2)).period).toMatchObject({
        season: state === FLIPPED ? "2027" : "2026",
        phase: "off",
        week: null,
        periodStart: open(2027, 2, 16),
        periodEnd: open(2027, 3, 1),
      });
      expect(run(at(2027, 3, 16)).period).toMatchObject({ phase: "off", periodStart: open(2027, 3, 1), periodEnd: open(2027, 3, 16) });
    });
  });

  it("follows the same rule a season later", () => {
    const run = (now: number) => resolveCadence(S2027, SETTINGS, now).period;
    expect(run(at(2028, 2, 8, 9, 5))).toMatchObject({ week: 21 });
    expect(run(at(2028, 2, 15, 9, 5))).toMatchObject({ season: "2027", week: 22 });
    expect(run(at(2028, 3, 7))).toMatchObject({ phase: "off", periodStart: open(2028, 2, 15), periodEnd: open(2028, 3, 1) });
  });

  it("keeps the overrides in step", () => {
    expect(periodForWeek(S2026, SETTINGS, 22)).toMatchObject({ periodStart: open(2027, 2, 2), periodEnd: open(2027, 2, 16) });
    for (const state of [S2026, FLIPPED]) {
      expect(periodForOffSeasonClose(state, SETTINGS, "2027-02-01")).toBeNull();
      expect(periodForOffSeasonClose(state, SETTINGS, "2027-02-16")).toBeNull();
      expect(periodForOffSeasonClose(state, SETTINGS, "2027-03-01")).toMatchObject({ periodStart: open(2027, 2, 16) });
    }
  });
});

describe("the Super Bowl edition when Sleeper's state is incomplete", () => {
  it.each([
    ["the next season, off, no start date", { season: "2027", season_type: "off", season_start_date: null }],
    ["the ending season, off, no start date", { season: "2026", season_type: "off", season_start_date: null }],
    ["the season value moved before the date", { season: "2027", season_type: "off", season_start_date: "2026-09-09" }],
  ])("is still offered and named for 2026: %s", (_name, state) => {
    const out = resolveCadence(state, SETTINGS, easternEpoch(2027, 2, 16, 9, 5));
    expect(out.period).toMatchObject({
      season: "2026",
      week: 22,
      phase: "post",
      suggestedSlug: "super-bowl-fantasy-football-news-injuries-2026",
      suggestedTitle: "Super Bowl Fantasy Football News and Injuries (2026)",
    });
  });
});

describe("every edition from 2026 through 2032", () => {
  it.each([
    ["twice a month off-season", SETTINGS],
    ["monthly off-season", { ...SETTINGS, offSeasonMonthly: true }],
  ])("has a length and starts where the last one ended: %s", (_name, settings) => {
    const bad: string[] = [];
    let last: { periodStart: string; periodEnd: string } | null = null;
    let count = 0;
    for (let day = Date.UTC(2026, 0, 1); day < Date.UTC(2033, 0, 1); day += 86_400_000) {
      const d = new Date(day);
      // Sleeper names the new season from March.
      const season = d.getUTCMonth() >= 2 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
      const state = { season: String(season), season_type: "off", season_start_date: usualSeasonStart(season) };
      const at = easternEpoch(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), 9, 5);
      const offered: { periodStart: string; periodEnd: string } = resolveCadence(state, settings, at).period!;
      const periodStart = offered.periodStart;
      const periodEnd = offered.periodEnd;
      if (last !== null && periodEnd === last.periodEnd && periodStart === last.periodStart) continue;
      if (periodStart >= periodEnd) bad.push(`empty: ${periodStart} to ${periodEnd}`);
      if (last && periodStart !== last.periodEnd) bad.push(`after ${last.periodEnd} comes ${periodStart} to ${periodEnd}`);
      last = { periodStart, periodEnd };
      count += 1;
    }
    expect(bad).toEqual([]);
    expect(count).toBeGreaterThan(200);
  });
});
