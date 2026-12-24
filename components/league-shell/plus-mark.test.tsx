import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  premium: true,
  member: false,
  fail: false,
  checkFailed: false,
}));

vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}), createClient: vi.fn() }));
vi.mock("@/lib/membership/access", () => ({
  getMembershipAccess: async () => ({
    isAdmin: false,
    isMember: state.member,
    ...(state.checkFailed ? { checkFailed: true } : {}),
  }),
}));
vi.mock("@/lib/membership/settings", () => ({
  loadMembershipSettings: async () => {
    if (state.fail) throw new Error("read failed");
    return { programStartsOn: "2027-02-01", features: { "game-plan": { premium: state.premium } } };
  },
}));

import { NavLabel } from "@/components/app-shell/nav-mark";
import { leagueRailRows } from "./league-rail-sections";
import { readPlusMark } from "./read-plus-mark";

const BEFORE = new Date("2026-12-23T12:00:00Z");
const AFTER = new Date("2027-02-02T12:00:00Z");

/** The text a screen reader joins together, with the tags removed. */
const spoken = (html: string) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");

function planRow(options: { jobs: boolean; guest?: boolean; paywallOn?: boolean; off?: boolean }) {
  const rows = leagueRailRows({
    sleeperLeagueId: "1",
    viewer: null,
    jobs: options.jobs,
    guest: options.guest ?? false,
    plusMark: options.off ? undefined : "plus-feature",
    paywallOn: options.paywallOn,
  });
  return rows.find((row) => row.label.startsWith("Game Plan"))!;
}

beforeEach(() => {
  Object.assign(state, { premium: true, member: false, fail: false, checkFailed: false });
});

describe("the Beacon Plus mark", () => {
  it("is read as one name for a non-member", () => {
    const html = renderToStaticMarkup(<NavLabel label="Game Plan" mark="plus-feature" />);
    expect(spoken(html)).toBe("Game Plan, Beacon Plus feature");
    expect(html).toContain("ss-tag-lamp");
  });

  it("says it is included for a member, with no lamp fill", () => {
    const html = renderToStaticMarkup(<NavLabel label="Game Plan" mark="plus-included" />);
    expect(spoken(html)).toBe("Game Plan, included with your Beacon Plus");
    expect(html).not.toContain("ss-tag-lamp");
  });

  it("sits on the Game Plan row in both menus, and on no other row", () => {
    for (const jobs of [true, false]) {
      expect(planRow({ jobs }).mark).toBe("plus-feature");
      const marked = leagueRailRows({
        sleeperLeagueId: "1",
        viewer: null,
        jobs,
        guest: false,
        plusMark: "plus-feature",
      }).filter((row) => row.mark);
      expect(marked).toHaveLength(1);
      expect(planRow({ jobs, off: true }).mark).toBeUndefined();
    }
  });

  it("drops the free account words for a guest once the paywall is on", () => {
    expect(planRow({ jobs: true, guest: true }).label).toBe("Game Plan, free account");
    expect(planRow({ jobs: true, guest: true, paywallOn: true }).label).toBe("Game Plan");
  });
});

describe("readPlusMark", () => {
  it("marks the feature only from the paywall date, for a member too", async () => {
    expect(await readPlusMark(BEFORE)).toEqual({ paywallOn: false });
    state.member = true;
    expect(await readPlusMark(BEFORE)).toEqual({ paywallOn: false });
    state.member = false;
    expect(await readPlusMark(AFTER)).toEqual({ mark: "plus-feature", paywallOn: true });
  });

  it("tells a member it is included", async () => {
    state.member = true;
    expect((await readPlusMark(AFTER)).mark).toBe("plus-included");
  });

  it("has no mark when the membership could not be checked", async () => {
    state.checkFailed = true;
    expect(await readPlusMark(AFTER)).toEqual({ paywallOn: true });
  });

  it("has no mark when the switch is off or the read fails", async () => {
    state.premium = false;
    expect((await readPlusMark(AFTER)).mark).toBeUndefined();
    state.premium = true;
    state.fail = true;
    expect((await readPlusMark(AFTER)).mark).toBeUndefined();
  });
});
