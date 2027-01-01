import { describe, expect, it } from "vitest";
import { DYNASTY_CPU_WEIGHTS, DYNASTY_DEFAULTS, dynastyStartupKind } from "./kinds/dynasty-startup";
import {
  defaultRoomName,
  lineupProblem,
  maxAtPosition,
  validateLiveSettings,
  validateRoomSettings,
  type ValidateRoomSettingsOptions,
} from "./settings";
import type { FormatChoice, LineupSlots } from "./types";

function format(slug: string, isSuperflex: boolean): FormatChoice {
  return { slug, displayName: slug, scoringType: "ppr", isSuperflex, isTePremium: false, tePremiumBonus: 0 };
}

const options: ValidateRoomSettingsOptions = {
  kind: dynastyStartupKind,
  formats: [format("dynasty-ppr-sflex", true), format("dynasty-ppr-std", false)],
  memberName: "Sam",
};

const EMPTY: LineupSlots = { QB: 0, RB: 0, WR: 0, TE: 0, FLEX: 0, SUPER_FLEX: 0, K: 0, DEF: 0 };
const ZERO_WIDTH_SPACE = String.fromCodePoint(0x200b);
const NUL = String.fromCodePoint(0);
const GRIN = String.fromCodePoint(0x1f600);

function check(input: unknown, extra: Partial<ValidateRoomSettingsOptions> = {}) {
  return validateRoomSettings(input, { ...options, ...extra });
}

function fields(result: ReturnType<typeof check>) {
  return result.ok ? [] : result.errors.map((e) => e.field);
}

describe("room names", () => {
  it("builds a default inside the limit", () => {
    expect(defaultRoomName("Sam")).toBe("Sam's mock draft");
    // 60 less the 13 characters of "'s mock draft" leaves 47.
    expect(defaultRoomName("x".repeat(100))).toBe(`${"x".repeat(47)}'s mock draft`);
    expect(defaultRoomName("  ")).toBe("Mock draft");
    expect(defaultRoomName(ZERO_WIDTH_SPACE)).toBe("Mock draft");
  });

  it("never cuts an emoji in half", () => {
    expect(defaultRoomName(GRIN.repeat(70))).toBe(`${GRIN.repeat(47)}'s mock draft`);
  });

  it("strips control and zero width characters", () => {
    const result = check({ roomName: ` Fri${NUL}day${ZERO_WIDTH_SPACE} mock ` });
    expect(result.ok && result.settings.roomName).toBe("Friday mock");
  });

  it("refuses a name that is empty once cleaned, too long, or not text", () => {
    for (const roomName of ["", "   ", ZERO_WIDTH_SPACE, NUL, "x".repeat(61), 5, null]) {
      expect(fields(check({ roomName }))).toEqual(["roomName"]);
    }
    expect(check({ roomName: "x".repeat(60) }).ok).toBe(true);
  });
});

describe("validateRoomSettings", () => {
  it("fills every default from the kind", () => {
    expect(check({})).toEqual({
      ok: true,
      settings: {
        ...DYNASTY_DEFAULTS,
        roomName: "Sam's mock draft",
        draftKind: "dynasty-startup",
        lineup: { QB: 1, RB: 2, WR: 3, TE: 1, FLEX: 2, SUPER_FLEX: 1, K: 0, DEF: 0 },
      },
    });
  });

  it("uses another kind's format, lineup and rounds, and its lack of rookie picks", () => {
    const lineup = { ...EMPTY, QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 1 };
    const kind = {
      ...dynastyStartupKind,
      defaults: { ...DYNASTY_DEFAULTS, formatSlug: "redraft-ppr-std", rounds: 15 },
      defaultLineup: () => lineup,
      supportsRookiePicks: false,
    };
    const redraft = { kind, formats: [format("redraft-ppr-std", false)] };
    const result = check({}, redraft);
    expect(result.ok && result.settings).toMatchObject({ formatSlug: "redraft-ppr-std", rounds: 15, lineup });
    expect(fields(check({ rookiePicks: true }, redraft))).toEqual(["rookiePicks"]);
  });

  it("accepts no timer and instant computer picks", () => {
    const result = check({ pickTimerSeconds: null, cpuPickSpeedSeconds: 0 });
    expect(result.ok && result.settings.pickTimerSeconds).toBeNull();
    expect(result.ok && result.settings.cpuPickSpeedSeconds).toBe(0);
  });

  it("picks instantly or after 2 or 5 seconds, and 2 unless told", () => {
    expect(DYNASTY_DEFAULTS.cpuPickSpeedSeconds).toBe(2);
    for (const cpuPickSpeedSeconds of [0, 2, 5]) expect(check({ cpuPickSpeedSeconds }).ok).toBe(true);
    // 3 and 8 were the choices before 2027-01-01.
    for (const cpuPickSpeedSeconds of [1, 3, 8]) {
      expect(fields(check({ cpuPickSpeedSeconds }))).toEqual(["cpuPickSpeedSeconds"]);
    }
  });

  it("reports every bad field at once", () => {
    const result = check({
      roomName: "   ",
      draftKind: "redraft",
      teams: 11,
      rounds: 31,
      draftOrder: "auction",
      pickTimerSeconds: 45,
      chat: "yes",
      watch: "nobody",
      rookieRounds: 5,
    });
    expect(fields(result)).toEqual([
      "roomName",
      "draftKind",
      "teams",
      "rounds",
      "draftOrder",
      "pickTimerSeconds",
      "rookieRounds",
      "watch",
      "chat",
    ]);
  });

  it("rejects a format that is not offered, chosen or by default", () => {
    expect(fields(check({ formatSlug: "redraft-anything" }))).toEqual(["formatSlug"]);
    expect(fields(check({}, { formats: [] }))).toEqual(["formatSlug"]);
  });

  it("rejects input that is not an object", () => {
    expect(fields(check(null))).toEqual([null]);
    expect(fields(check([]))).toEqual([null]);
  });
});

describe("lineups", () => {
  it("rejects one that is incomplete, empty or longer than the draft", () => {
    expect(fields(check({ lineup: { QB: 1 } }))).toEqual(["lineup"]);
    expect(fields(check({ lineup: "QB" }))).toEqual(["lineup"]);
    expect(fields(check({ lineup: EMPTY }))).toEqual(["lineup"]);
    // 11 spots in 10 rounds.
    const long = { ...EMPTY, QB: 1, RB: 3, WR: 3, TE: 1, FLEX: 2, SUPER_FLEX: 1 };
    expect(fields(check({ lineup: long, rounds: 10 }))).toEqual(["lineup"]);
    expect(check({ lineup: long, rounds: 11 }).ok).toBe(true);
  });

  it("allows one kicker and one defense, not two", () => {
    const base = { ...EMPTY, QB: 1, RB: 2, WR: 3, TE: 1 };
    expect(check({ lineup: { ...base, K: 1, DEF: 1 } }).ok).toBe(true);
    const result = check({ lineup: { ...base, K: 2 } });
    expect(!result.ok && result.errors).toEqual([
      { field: "lineup", message: "These lineup spots need a whole number in range: kicker 0 to 1." },
    ]);
  });

  it("refuses more spots at a position than half the rounds", () => {
    const lineup = { ...EMPTY, QB: 1, RB: 1, WR: 6, TE: 1 };
    const result = check({ lineup, rounds: 10 });
    expect(!result.ok && result.errors).toEqual([
      {
        field: "lineup",
        message:
          "Computer teams take at most 5 wide receivers in 10 rounds. Use fewer wide receiver spots or add rounds.",
      },
    ]);
    // Half of 11 rounds is still only 5 whole players.
    expect(check({ lineup, rounds: 11 }).ok).toBe(false);
    expect(check({ lineup, rounds: 12 }).ok).toBe(true);
  });

  it("does not judge the lineup against rounds that were refused", () => {
    const lineup = { ...EMPTY, QB: 3, RB: 5, WR: 6, TE: 3, FLEX: 5, SUPER_FLEX: 2, K: 1 };
    expect(fields(check({ lineup, rounds: 31 }))).toEqual(["rounds"]);
    expect(check({ lineup, rounds: 30 }).ok).toBe(true);
  });

  it("follows the kind's own limits", () => {
    // 20 percent of 10 rounds is 2 per position, so only one tight end is left for flex.
    const tight = { ...DYNASTY_CPU_WEIGHTS, maxPositionShare: 0.2 };
    const lineup = { ...EMPTY, QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 2 };
    expect(lineupProblem(lineup, 10, false, tight)).toMatch(/flex/);
    expect(lineupProblem({ ...lineup, FLEX: 1 }, 10, false, tight)).toBeNull();
    const oneLate = { ...DYNASTY_CPU_WEIGHTS, kickerDefenseFinalRounds: 1 };
    expect(lineupProblem({ ...lineup, K: 1, DEF: 1 }, 20, false, oneLate)).toMatch(/kicker and defense/);
  });

  it("caps each position as the computer drafter must", () => {
    expect(maxAtPosition("QB", 20, false, DYNASTY_CPU_WEIGHTS, { ...EMPTY, QB: 1, TE: 1 })).toBe(3);
    expect(maxAtPosition("QB", 20, true, DYNASTY_CPU_WEIGHTS, { ...EMPTY, QB: 1, TE: 1 })).toBe(4);
    expect(maxAtPosition("TE", 20, true, DYNASTY_CPU_WEIGHTS, { ...EMPTY, QB: 1, TE: 1 })).toBe(4);
    expect(maxAtPosition("RB", 21, true, DYNASTY_CPU_WEIGHTS, { ...EMPTY, QB: 1, TE: 1 })).toBe(10);
  });

  it("allows one more for each extra quarterback or tight end spot", () => {
    const cap = (position: "QB" | "TE", spots: object) =>
      maxAtPosition(position, 20, false, DYNASTY_CPU_WEIGHTS, { ...EMPTY, QB: 1, TE: 1, ...spots });
    expect(cap("TE", { TE: 2 })).toBe(5);
    expect(cap("QB", { QB: 2 })).toBe(4);
    expect(cap("QB", { QB: 1, SUPER_FLEX: 2 })).toBe(5);
  });
});

describe("validateLiveSettings", () => {
  it("returns only what was sent", () => {
    expect(validateLiveSettings({ cpuAutopick: false })).toEqual({ ok: true, changes: { cpuAutopick: false } });
    expect(validateLiveSettings({ pickTimerSeconds: null })).toEqual({
      ok: true,
      changes: { pickTimerSeconds: null },
    });
  });

  it.each([[{ pickTimerSeconds: 45 }], [{ cpuAutopick: true, teams: 10 }], [{}], [null], [[]]])(
    "refuses %j",
    (input) => {
      expect(validateLiveSettings(input).ok).toBe(false);
    },
  );
});
