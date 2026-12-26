import { describe, expect, it } from "vitest";
import { mergeMembershipSettings } from "./default-settings";
import { gamePlanNoticeStart } from "./game-plan-notice";
import type { FeatureKey, MembershipPeriod } from "./types";

const BEFORE = new Date("2026-12-24T17:00:00Z");
const START = "2027-02-01T05:00:00.000Z";

const period = (startsAt: string, endsAt: string, over: Partial<MembershipPeriod> = {}) =>
  ({ id: "p", plan: "monthly", startsAt, endsAt, revokedAt: null, ...over }) as MembershipPeriod;

const start = (over: {
  settings?: Record<string, unknown>;
  periods?: MembershipPeriod[] | null;
  now?: Date;
  feature?: FeatureKey;
} = {}) =>
  gamePlanNoticeStart({
    settings: mergeMembershipSettings({
      sales: { enabled: true },
      programStartsOn: "2027-02-01",
      ...over.settings,
    }),
    periods: over.periods === undefined ? [] : over.periods,
    now: over.now ?? BEFORE,
    feature: over.feature,
  })?.toISOString() ?? null;

describe("the Game Plan notice", () => {
  it("shows the settings' own date until that date", () => {
    expect(start()).toBe(START);
    expect(start({ settings: { programStartsOn: "2027-03-15" } })).toBe("2027-03-15T04:00:00.000Z");
    expect(start({ now: new Date("2027-02-01T04:59:59Z") })).toBe(START);
    expect(start({ now: new Date(START) })).toBeNull();
  });

  it("needs sales on and the Game Plan switch on", () => {
    expect(start({ settings: { sales: { enabled: false } } })).toBeNull();
    expect(start({ settings: { features: { "game-plan": { premium: false } } } })).toBeNull();
  });

  it("follows another feature's own switch", () => {
    const feature = "ranking-boards" as const;
    expect(start({ feature })).toBeNull();
    expect(start({ feature, settings: { features: { [feature]: { premium: true } } } })).toBe(START);
  });

  it("is not shown to a membership that covers the start date", () => {
    expect(start({ periods: [period(START, "2027-03-01T05:00:00Z")] })).toBeNull();
    expect(start({ periods: [period("2026-12-01T05:00:00Z", "2027-12-01T05:00:00Z", { plan: "comp" })] })).toBeNull();
  });

  it("is shown to one that does not", () => {
    for (const other of [
      period("2027-08-01T04:00:00Z", "2028-02-01T05:00:00Z", { plan: "season" }),
      period("2026-12-01T05:00:00Z", START),
      period(START, "2027-03-01T05:00:00Z", { revokedAt: "2027-01-02T05:00:00Z" }),
    ]) {
      expect(start({ periods: [other] })).toBe(START);
    }
  });

  it("sells nothing when the membership could not be read", () => {
    expect(start({ periods: null })).toBeNull();
  });
});
