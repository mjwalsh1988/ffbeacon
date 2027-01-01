import { describe, expect, it } from "vitest";
import { getKind } from "./kinds";
import {
  carriedComputerSettings,
  fillCpuPlans,
  lostCpuPlans,
  runAgainHref,
  runAgainPrefill,
  runAgainReturnPath,
  seatCpuPlans,
} from "./run-again";
import type { FormatChoice, RoomSettings } from "./types";

const format = (slug: string, isSuperflex: boolean): FormatChoice => ({
  slug,
  displayName: slug,
  scoringType: "ppr",
  isSuperflex,
  isTePremium: false,
  tePremiumBonus: 0,
});

const KIND = getKind("dynasty-startup")!;
const FORMATS = [format("dynasty-ppr-sflex", true), format("dynasty-ppr-1qb", false)];
const OFFER = { kind: KIND, formats: FORMATS, savedFormatSlug: null };

const NO_PLANS = ["mix", "mix"];

// Every value differs from the kind's default.
const ROOM: RoomSettings = {
  roomName: "Jo's mock draft",
  draftKind: "dynasty-startup",
  formatSlug: "dynasty-ppr-1qb",
  teams: 14,
  rounds: 28,
  lineup: { QB: 1, RB: 2, WR: 4, TE: 1, FLEX: 2, SUPER_FLEX: 0, K: 1, DEF: 1 },
  draftOrder: "linear",
  seatOrder: "manual",
  pickTimerSeconds: null,
  cpuAutopick: false,
  cpuPickSpeedSeconds: 8,
  rookiePicks: true,
  rookieRounds: 2,
  watch: "seated",
  chat: false,
};
const { roomName: _name, draftKind: _kind, ...CARRIED } = ROOM;

describe("the address", () => {
  it("names the finished room and nothing else", () => {
    expect(runAgainHref("abc123def4")).toBe("/mock-draft/new?from=abc123def4");
  });

  it("keeps a well formed code through sign in, and no other key", () => {
    expect(runAgainReturnPath({ from: "abc123def4", teams: "10", next: "//evil.test" })).toBe(
      "/mock-draft/new?from=abc123def4",
    );
    for (const from of [undefined, "", "ABC123DEF4", "abc", "abc123def4&x=1", ["abc123def4"]]) {
      expect(runAgainReturnPath({ from })).toBe("/mock-draft/new");
    }
  });
});

describe("the computer modes", () => {
  const NEW_ROOM = { draftKind: "dynasty-startup", formatSlug: "dynasty-ppr-1qb", teams: 4 } as const;

  it("reads the computer teams by place, and says random for a person", () => {
    const seats = [
      { seat: 3, occupant: "computer", cpuPlan: "rebuild" },
      { seat: 1, occupant: "member", cpuPlan: "win_now" },
      { seat: 2, occupant: "computer", cpuPlan: "win_now" },
    ] as const;
    expect(seatCpuPlans(seats)).toEqual(["mix", "win_now", "rebuild"]);
  });

  it("is carried only when a team has a mode of its own", () => {
    expect(runAgainPrefill(ROOM, NO_PLANS, OFFER)).not.toHaveProperty("cpuPlans");
    expect(runAgainPrefill(ROOM, ["mix", "win_now"], OFFER).cpuPlans).toEqual(["mix", "win_now"]);
  });

  it("falls back to random for a mode that is gone, and counts it", () => {
    const plans = ["win_now", "retired_mode", "mix", "rebuild", "balanced"];
    expect(fillCpuPlans(plans, NEW_ROOM)).toEqual(["win_now", "mix", "mix", "rebuild"]);
    // The fifth team is past the end of a four team room.
    expect(lostCpuPlans(plans, NEW_ROOM)).toEqual({ notOffered: 1, noTeam: 1 });
    expect(lostCpuPlans(plans, { ...NEW_ROOM, teams: 5 })).toEqual({ notOffered: 1, noTeam: 0 });
    expect(lostCpuPlans(["mix", "mix"], NEW_ROOM)).toEqual({ notOffered: 0, noTeam: 0 });
    expect(fillCpuPlans(["win_now"], NEW_ROOM)).toEqual(["win_now", "mix", "mix", "mix"]);
  });

  it.each([undefined, null, "win_now", [1, {}, null, ["win_now"]]])("takes nothing from %o", (plans) => {
    expect(fillCpuPlans(plans, NEW_ROOM)).toEqual(["mix", "mix", "mix", "mix"]);
  });
});

describe("what is carried", () => {
  it("is every setting, and no name, kind, person or code", () => {
    expect(runAgainPrefill(ROOM, NO_PLANS, OFFER)).toStrictEqual(CARRIED);
  });

  it("carries the computer settings as the room stores them", () => {
    expect(carriedComputerSettings(ROOM)).toStrictEqual({ cpuAutopick: false, cpuPickSpeedSeconds: 8 });
  });

  it.each([
    ["teams", { teams: 8 }],
    ["rounds", { rounds: 40 }],
    ["draftOrder", { draftOrder: "auction" }],
    ["seatOrder", { seatOrder: "by_age" }],
    ["pickTimerSeconds", { pickTimerSeconds: 45 }],
    ["cpuAutopick", { cpuAutopick: null }],
    ["cpuPickSpeedSeconds", { cpuPickSpeedSeconds: 1 }],
    ["rookiePicks", { rookiePicks: "yes" }],
    ["rookieRounds", { rookieRounds: 9 }],
    ["watch", { watch: "nobody" }],
    ["chat", { chat: null }],
    ["lineup", { lineup: { ...ROOM.lineup, QB: 9 } }],
    ["lineup", { lineup: { QB: 1 } }],
  ])("drops a %s that is no longer allowed and names it: %o", (field, change) => {
    const prefill = runAgainPrefill({ ...ROOM, ...change } as RoomSettings, NO_PLANS, OFFER);
    expect(prefill.notAllowed).toEqual([field]);
    expect(prefill).not.toHaveProperty(field);
    expect(prefill.watch ?? prefill.chat).toBeDefined();
  });

  it("drops a lineup the admin's computer limits no longer allow", () => {
    const kind = { ...KIND, cpuProfile: { ...KIND.cpuProfile, kickerDefenseFinalRounds: 1 } };
    expect(runAgainPrefill(ROOM, NO_PLANS, { ...OFFER, kind }).notAllowed).toEqual(["lineup"]);
  });

  it("drops rookie picks for a draft type that has none", () => {
    const kind = { ...KIND, supportsRookiePicks: false };
    expect(runAgainPrefill(ROOM, NO_PLANS, { ...OFFER, kind }).notAllowed).toEqual(["rookiePicks"]);
  });

  it("checks the lineup again once the rounds fall back", () => {
    const prefill = runAgainPrefill({ ...ROOM, rounds: 40, lineup: { ...ROOM.lineup, K: 3 } }, NO_PLANS, OFFER);
    expect(prefill.notAllowed).toEqual(["rounds", "lineup"]);
  });

  it("says a format that is not offered is gone, and keeps the lineup", () => {
    const prefill = runAgainPrefill({ ...ROOM, formatSlug: "gone" }, NO_PLANS, OFFER);
    expect(prefill.formatMissing).toBe(true);
    expect(prefill).not.toHaveProperty("formatSlug");
    expect(prefill).not.toHaveProperty("notAllowed");
    expect(prefill.lineup).toEqual(ROOM.lineup);
  });

  it("calls no format gone when the format list did not load", () => {
    expect(runAgainPrefill(ROOM, NO_PLANS, { ...OFFER, formats: [] })).not.toHaveProperty("formatMissing");
  });
});
