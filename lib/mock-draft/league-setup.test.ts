import { describe, expect, it } from "vitest";
import { dynastyStartupKind } from "./kinds/dynasty-startup";
import {
  isLeagueId,
  leagueSetup,
  leagueSetupLine,
  lineupChangeLine,
  lineupForFormat,
  mockLeagueHref,
  setupReturnPath,
  type LeagueFacts,
} from "./league-setup";
import { validateRoomSettings } from "./settings";
import type { FormatChoice } from "./types";

const format = (slug: string, displayName: string, isSuperflex: boolean, tePremiumBonus = 0): FormatChoice => ({
  slug,
  displayName,
  scoringType: "ppr",
  isSuperflex,
  isTePremium: tePremiumBonus > 0,
  tePremiumBonus,
});
const formats = [
  format("dynasty-ppr-std", "Dynasty PPR 1QB", false),
  format("dynasty-ppr-sflex", "Dynasty PPR SF", true),
  format("dynasty-ppr-tep-sflex", "Dynasty PPR SF TEP", true, 0.5),
  format("dynasty-ppr-tep", "Dynasty PPR 1QB TEP", false, 0.5),
];

const spots = (starters: string, bench: number) => [...starters.split(" "), ...Array<string>(bench).fill("BN")];
const ONE_QB = "QB RB RB WR WR WR TE FLEX FLEX";
const SUPERFLEX = `${ONE_QB} SUPER_FLEX`;

const league = (over: Partial<LeagueFacts> = {}): LeagueFacts => ({
  name: "DARN",
  totalRosters: 12,
  rosterPositions: spots(SUPERFLEX, 15),
  scoringSettings: { rec: 1, pass_td: 4 },
  settings: { type: 2 },
  ...over,
});
const setup = (over: Partial<LeagueFacts> = {}, resolvedFormatSlug: string | null = null) => {
  const made = leagueSetup(league(over), { kind: dynastyStartupKind, formats, resolvedFormatSlug });
  if (!made) throw new Error("no setup");
  // Whatever the league, the room it makes must be one the server accepts.
  const { notes: _notes, leagueName: _name, ...room } = made;
  expect(validateRoomSettings(room, { kind: dynastyStartupKind, formats, memberName: "" })).toMatchObject({ ok: true });
  const of = (kind: string) => made.notes.filter((note) => note.kind === kind).map((note) => note.text);
  return { ...made, said: made.notes.map((note) => note.text), different: of("different"), check: of("check"), about: of("about") };
};

describe("leagueSetup", () => {
  it("takes a superflex league as it is and says nothing", () => {
    expect(setup()).toMatchObject({
      leagueName: "DARN",
      roomName: "DARN mock draft",
      formatSlug: "dynasty-ppr-sflex",
      teams: 12,
      rounds: 25,
      lineup: { QB: 1, RB: 2, WR: 3, TE: 1, FLEX: 2, SUPER_FLEX: 1, K: 0, DEF: 0 },
      said: [],
    });
  });

  it("takes a one quarterback league, a two quarterback league and a tight end premium league", () => {
    expect(setup({ rosterPositions: spots(ONE_QB, 16) })).toMatchObject({ formatSlug: "dynasty-ppr-std", said: [] });
    expect(setup({ rosterPositions: spots(`QB ${ONE_QB}`, 16) })).toMatchObject({
      formatSlug: "dynasty-ppr-sflex",
      lineup: { QB: 2, SUPER_FLEX: 0 },
      said: [],
    });
    expect(setup({ scoringSettings: { rec: 1, bonus_rec_te: 0.5 } })).toMatchObject({
      formatSlug: "dynasty-ppr-tep-sflex",
      said: [],
    });
  });

  it("explains a tight end bonus that is not the one the values use, and does not call it different", () => {
    const words = (scoringSettings: Record<string, number>, slug: string | null = null) => {
      const made = setup({ scoringSettings: { rec: 1, ...scoringSettings } }, slug);
      expect(made.different).toEqual([]);
      expect(leagueSetupLine("DARN", made.notes)).toBe("Some of your settings were filled in from DARN.");
      return made.about;
    };
    const built = "Tight ends here are valued for 0.5 extra points per catch.";
    const three = [`${built} Your league gives 0.75, so they are worth a little more there.`];
    expect(words({ bonus_rec_te: 0.75 })).toEqual(three);
    expect(words({ rec_te: 0.75 })).toEqual(three);
    expect(words({ bonus_rec_te: 2 })).toEqual([`${built} Your league gives 2, so they are worth more there.`]);
    const none = "The values here have no tight end bonus. Your league gives 0.25 extra points per catch, so tight ends are worth a little more there.";
    expect(words({ bonus_rec_te: 0.25 })).toEqual([none]);
    expect(words({ bonus_rec_te: 0.5 })).toEqual([]);
    expect(words({ bonus_rec_te: 0 })).toEqual([]);
  });

  it("uses the singular for one extra point, and says less when the league gives less", () => {
    const only = [format("big", "Big", true, 1)];
    const made = leagueSetup(league({ scoringSettings: { rec: 1, bonus_rec_te: 0.5 } }), {
      kind: dynastyStartupKind,
      formats: only,
      resolvedFormatSlug: null,
    });
    expect(made!.notes.map((note) => note.text)).toEqual([
      "Tight ends here are valued for 1 extra point per catch. Your league gives 0.5, so they are worth a little less there.",
    ]);
  });

  it("uses the league's own resolved format, and the closest when it is not offered", () => {
    expect(setup({}, "dynasty-ppr-tep-sflex").formatSlug).toBe("dynasty-ppr-tep-sflex");
    expect(setup({ settings: { type: 2, best_ball: 1 } }, "bestball-dynasty-ppr-sflex")).toMatchObject({
      formatSlug: "dynasty-ppr-sflex",
      said: ["Your league is Best ball, Superflex, PPR. The closest format here is Superflex, PPR."],
    });
    expect(setup({ scoringSettings: { rec: 0.5 } }).said).toEqual([
      "Your league is Superflex, Half PPR. The closest format here is Superflex, PPR.",
    ]);
  });

  it("names an unusual catch score by its real number", () => {
    expect(setup({ scoringSettings: { rec: 0.75 } }).different).toEqual([
      "Your league is Superflex, 0.75 points per catch. The closest format here is Superflex, PPR.",
    ]);
    // Over a point still counts as PPR, and is not the same as PPR.
    expect(setup({ scoringSettings: { rec: 1.5 } }).different[0]).toContain("1.5 points per catch");
  });

  it.each([null, {}])("asks for a check when the scoring is unknown: %o", (scoringSettings) => {
    expect(setup({ scoringSettings })).toMatchObject({
      formatSlug: "dynasty-ppr-sflex",
      check: ["We could not tell how your league scores, so check the format."],
      different: [],
    });
  });

  it.each([10, 12, 14, 16])("keeps %i teams", (totalRosters) => {
    expect(setup({ totalRosters })).toMatchObject({ teams: totalRosters, said: [] });
  });

  it.each([
    [32, 16, "Your league has 32 teams. Mock drafts go up to 16, so this one has 16."],
    [8, 10, "Your league has 8 teams. Mock drafts start at 10, so this one has 10."],
    [11, 12, "Your league has 11 teams. The closest size here is 12."],
    [null, 12, "We could not tell how many teams your league has, so check the number."],
  ])("turns %s teams into %i and says so", (totalRosters, teams, words) => {
    expect(setup({ totalRosters })).toMatchObject({ teams, said: [words] });
  });

  it("counts starters and bench as rounds, and says taxi and injured reserve are left out", () => {
    expect(setup({ rosterPositions: [...spots(SUPERFLEX, 18), "IR", "TAXI"] })).toMatchObject({
      rounds: 28,
      said: ["Your league's 1 taxi spot and 1 injured reserve spot are left out of the rounds."],
      different: [],
    });
    const stored = (settings: object) => setup({ settings: { type: 2, ...settings } }).about;
    expect(stored({ taxi_slots: 4, reserve_slots: 3 })).toEqual([
      "Your league's 4 taxi spots and 3 injured reserve spots are left out of the rounds.",
    ]);
    expect(stored({ taxi_slots: 0, reserve_slots: 1 })).toEqual(["Your league's 1 injured reserve spot is left out of the rounds."]);
    expect(stored({ taxi_slots: 0, reserve_slots: 0 })).toEqual([]);
    // The usual rounds are not the league's, so there is nothing to leave out of them.
    expect(setup({ rosterPositions: null, settings: { type: 2, taxi_slots: 4 } }).about).toEqual([]);
  });

  it("keeps the rounds in range and says so", () => {
    expect(setup({ rosterPositions: spots(SUPERFLEX, 22) })).toMatchObject({
      rounds: 30,
      said: ["Your league has 32 roster spots. Mock drafts go up to 30 rounds, so this one has 30."],
    });
    expect(setup({ rosterPositions: spots("QB RB WR TE", 4) })).toMatchObject({
      rounds: 10,
      said: ["Your league has 8 roster spots. Mock drafts have at least 10 rounds, so this one has 10."],
    });
  });

  it("leaves defensive players and unknown spots out, with their rounds", () => {
    const made = setup({ rosterPositions: spots(`${SUPERFLEX} DL LB IDP_FLEX HC`, 15) });
    expect(made).toMatchObject({ rounds: 25, lineup: { QB: 1, SUPER_FLEX: 1 } });
    expect(made.said).toEqual([
      "Your league starts 3 defensive players. Mock drafts do not have them, so those spots and their rounds are left out.",
      "Your league has 1 starting spot that mock drafts do not have, so it and its round are left out.",
    ]);
  });

  it("keeps a kicker and a team defense", () => {
    expect(setup({ rosterPositions: spots(`${SUPERFLEX} K DEF`, 13) })).toMatchObject({
      lineup: { K: 1, DEF: 1 },
      said: [],
    });
  });

  it("turns a two position flex into a flex, and cuts spots to the limit", () => {
    expect(setup({ rosterPositions: spots(`${SUPERFLEX} REC_FLEX`, 15) })).toMatchObject({
      rounds: 26,
      lineup: { FLEX: 3 },
      said: ["Your league has 1 flex spot for two positions only. Here it takes a running back, wide receiver or tight end."],
    });
    expect(setup({ rosterPositions: spots(Array(10).fill("FLEX").join(" "), 15) })).toMatchObject({
      rounds: 25,
      lineup: { FLEX: 5 },
      said: ["Your league has 10 flex spots. Mock drafts allow up to 5, so this one has 5."],
    });
  });

  it("falls back to the usual lineup when computer teams cannot fill the league's", () => {
    const made = setup({ rosterPositions: spots(Array(6).fill("WR").join(" "), 4) });
    expect(made.lineup).toMatchObject({ QB: 1, WR: 3 });
    expect(made.said).toEqual(["Computer teams could not fill your league's lineup, so this is the usual one."]);
  });

  it("still says which spots and rounds were left out when it uses the usual lineup", () => {
    const made = setup({ rosterPositions: spots("WR WR WR WR WR WR REC_FLEX DL DL LB", 3) });
    expect(made).toMatchObject({ rounds: 10, lineup: { QB: 1, WR: 3 } });
    expect(made.said).toEqual([
      "Computer teams could not fill your league's lineup, so this is the usual one.",
      "Your league starts 3 defensive players. Mock drafts do not have them, so those spots and their rounds are left out.",
    ]);
    expect(setup({ rosterPositions: spots("WR WR WR WR WR WR DL", 2) }).said[2]).toBe(
      "Without the spots left out, your league has 8 roster spots. Mock drafts have at least 10 rounds, so this one has 10.",
    );
  });

  it.each([null, [], "QB", [""]])("names the format as a guess when it cannot read the roster: %o", (rosterPositions) => {
    const made = setup({ rosterPositions });
    expect(made).toMatchObject({ formatSlug: "dynasty-ppr-std", rounds: dynastyStartupKind.defaults.rounds, different: [] });
    expect(made.check).toEqual([
      "We could not tell how many quarterbacks your league starts, so this format is for one. Check the format.",
      "We could not read your league's lineup, so this is the usual one. Check the lineup and the rounds.",
    ]);
  });

  it("leaves the quarterbacks out of the league's name when it cannot read them", () => {
    expect(setup({ rosterPositions: null, scoringSettings: { rec: 0.5 } }).different).toEqual([
      "Your league is Half PPR. The closest format here is 1QB, PPR.",
    ]);
  });

  it("says when a league has only spots that mock drafts do not", () => {
    const made = setup({ rosterPositions: ["DL", "LB", "BN"] });
    expect(made.rounds).toBe(dynastyStartupKind.defaults.rounds);
    expect(made.check[1]).toMatch(/^We found no starting spots in your league that mock drafts have/);
  });

  it("has no answer without any format, which is a failed read", () => {
    expect(leagueSetup(league(), { kind: dynastyStartupKind, formats: [], resolvedFormatSlug: null })).toBeNull();
  });

  it("fits a long league name in the room name, and gives a league with no name none", () => {
    const long = setup({ name: "L".repeat(70) });
    expect(long.roomName).toHaveLength(60);
    expect(long.roomName).toMatch(/L mock draft$/);
    // A cut through an emoji must not leave half of it behind.
    const ball = String.fromCodePoint(0x1f3c8);
    for (const pad of ["", "L"]) {
      expect(setup({ name: pad + ball.repeat(40) }).roomName).not.toMatch(/\p{Surrogate}/u);
    }
    const blank = setup({ name: " " });
    expect(blank.leagueName).toBe("your league");
    expect(blank).not.toHaveProperty("roomName");
  });
});

describe("the address", () => {
  it("carries the id only", () => {
    expect(mockLeagueHref("1312")).toBe("/mock-draft/new?league=1312");
    expect(isLeagueId("1312")).toBe(true);
    for (const bad of ["", "12a", "1".repeat(33), ["1"], undefined]) expect(isLeagueId(bad)).toBe(false);
  });

  it("survives sign in, and a finished room comes first", () => {
    expect(setupReturnPath({ league: "1312", next: "//evil.test" })).toBe("/mock-draft/new?league=1312");
    expect(setupReturnPath({ league: "//evil" })).toBe("/mock-draft/new");
    expect(setupReturnPath({ league: "1312", from: "abc123def4" })).toBe("/mock-draft/new?from=abc123def4");
  });
});

it("moves only the quarterback spots for another format, and says which", () => {
  const lineup = { QB: 1, RB: 2, WR: 3, TE: 2, FLEX: 2, SUPER_FLEX: 1, K: 0, DEF: 0 };
  const one = lineupForFormat(lineup, false);
  expect(one).toEqual({ ...lineup, SUPER_FLEX: 0 });
  expect(lineupForFormat(one, true)).toEqual(lineup);
  expect(lineupForFormat({ ...lineup, QB: 2, SUPER_FLEX: 0 }, false)).toMatchObject({ QB: 1, SUPER_FLEX: 0 });
  expect(lineupForFormat({ ...lineup, QB: 0 }, false)).toMatchObject({ QB: 1, SUPER_FLEX: 0 });
  expect(lineupForFormat(lineup, true)).toBe(lineup);
  expect(lineupForFormat(one, false)).toBe(one);
  expect(lineupChangeLine(lineup, one)).toBe(
    "The starting lineup changed to fit this format: 1 superflex spot removed. The other spots are the same.",
  );
  expect(lineupChangeLine(one, lineup)).toContain("1 superflex spot added.");
  expect(lineupChangeLine(lineup, lineup)).toBeNull();
});

it("counts each setting that differs once, and what it could not tell apart", () => {
  expect(leagueSetupLine("DARN", [])).toBe("Some of your settings were filled in from DARN.");
  const note = (field: "teams" | "lineup", kind: "different" | "check" | "about" = "different") => ({ field, kind, text: "x" });
  const filled = "Some of your settings were filled in from DARN.";
  expect(leagueSetupLine("DARN", [note("teams", "about")])).toBe(filled);
  expect(leagueSetupLine("DARN", [note("teams", "check")])).toBe(`${filled} One setting needs a look.`);
  expect(leagueSetupLine("DARN", [note("teams", "check"), note("lineup", "check")])).toBe(`${filled} 2 settings need a look.`);
  expect(leagueSetupLine("DARN", [note("teams"), note("teams", "check"), note("lineup", "check")])).toBe(
    `${filled} One setting is different from your league. One setting needs a look.`,
  );
  expect(leagueSetupLine("DARN", [note("lineup"), note("lineup")])).toMatch(/One setting is different from your league\.$/);
  expect(leagueSetupLine("DARN", [note("lineup"), note("teams")])).toMatch(/2 settings are different from your league\.$/);
});
