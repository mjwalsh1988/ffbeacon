import { describe, expect, it } from "vitest";
import {
  isMissedThroughInjury,
  joinWeeks,
  playerIdFor,
  rosterStatusOf,
  type FileRow,
  type PlayerLinks,
} from "./weekly-reports";

const roster = (status: string, code: string, extra: FileRow = {}): FileRow => ({
  gsis_id: "00-1",
  sleeper_id: "11",
  full_name: "Test Player",
  birth_date: "2000-01-01",
  position: "WR",
  game_type: "REG",
  week: "1",
  status,
  status_description_abbr: code,
  ...extra,
});
const report = (status: string, primary = "Knee", secondary = "", extra: FileRow = {}): FileRow => ({
  gsis_id: "00-1",
  full_name: "Test Player",
  position: "WR",
  game_type: "REG",
  week: "1",
  report_status: status,
  report_primary_injury: primary,
  report_secondary_injury: secondary,
  ...extra,
});

describe("reserve codes", () => {
  it.each([
    ["R01", "injured_reserve", true],
    ["R04", "physically_unable_to_perform", true],
    ["R05", "non_football_injury", true],
    ["R48", "designated_to_return", true],
    ["R27", "non_football_illness", false],
    ["R47", "non_football_illness_designated_to_return", false],
    ["R49", "non_football_illness_designated_to_return", false],
    ["R40", "suspended", false],
    ["R33", "suspended_by_club", false],
    ["R03", "did_not_report", false],
    ["R06", "left_team", false],
    ["R02", "retired", false],
    ["R09", "other_reserve", false],
    ["R34", "other_reserve", false],
    ["R36", "other_reserve", false],
    ["A01", "injured_reserve", true],
    ["", "other_reserve", false],
  ])("reads RES %s as %s", (code, status, missed) => {
    const row = roster("RES", code);
    expect(rosterStatusOf(row)).toBe(status);
    expect(isMissedThroughInjury(null, row)).toBe(missed);
  });

  // Every other pair of status and code in the 2024 and 2025 regular seasons.
  it.each([
    ...["A01", "I01", "I02", "P01", "P03", "P06", "P07", "R04", "R48"].map((c) => ["ACT", c]),
    ...["A01", "I01", "I02", "P01", "P06", "P07", "R01", "R40", "W03"].map((c) => ["INA", c]),
    ...["A01", "P01", "P02", "P03", "P04", "P06", "P07"].map((c) => ["DEV", c]),
    ...["A01", "F01", "I01", "P01", "P02", "P03", "P04", "P06", "P07"].map((c) => ["CUT", c]),
    ...["R01", "R05", "R36", "R40", "R48", "W03", "W04"].map((c) => ["CUT", c]),
    ...["A01", "P01", "P06", "P07", "W03"].flatMap((c) => [["TRC", c], ["TRD", c]]),
    ["RET", "R02"],
    ["RET", "A01"],
    ["EXE", "E02"],
    ["E01", "E01"],
  ])("does not read %s with %s as a reserve list", (status, code) => {
    expect(rosterStatusOf(roster(status, code))).toBeNull();
    expect(isMissedThroughInjury(null, roster(status, code))).toBe(false);
  });
});

describe("isMissedThroughInjury from the report", () => {
  const active = roster("ACT", "A01");
  const inactive = roster("INA", "A01");

  it("counts Out and nothing milder", () => {
    expect(isMissedThroughInjury(report("Out"), active)).toBe(true);
    expect(isMissedThroughInjury(report("Out"), null)).toBe(true);
    for (const status of ["Doubtful", "Questionable", "Note", ""]) {
      expect(isMissedThroughInjury(report(status), active)).toBe(false);
    }
  });

  it("counts Questionable or Doubtful when the player was then inactive", () => {
    // Tee Higgins 2024: listed Questionable, made inactive on game day.
    for (const status of ["Questionable", "Doubtful"]) {
      expect(isMissedThroughInjury(report(status, "Hamstring"), inactive)).toBe(true);
      expect(isMissedThroughInjury(report(status, "Hamstring"), active)).toBe(false);
      expect(isMissedThroughInjury(report(status, "Not injury related - personal matter"), inactive)).toBe(false);
      expect(isMissedThroughInjury(report(status, "personal matter"), inactive)).toBe(false);
    }
    expect(isMissedThroughInjury(report("Note"), inactive)).toBe(false);
    expect(isMissedThroughInjury(null, inactive)).toBe(false);
  });

  it("leaves out a player ruled out only for a reason that is not an injury", () => {
    expect(isMissedThroughInjury(report("Out", "Not injury related - personal matter"), active)).toBe(false);
    expect(isMissedThroughInjury(report("Out", "Not injury related - other", "Hamstring"), active)).toBe(true);
    expect(isMissedThroughInjury(report("Out", "Knee", "Not injury related - other"), active)).toBe(true);
    expect(isMissedThroughInjury(report("Out", "Illness"), active)).toBe(true);
    expect(isMissedThroughInjury(report("Out", "personal matter"), active)).toBe(false);
    expect(isMissedThroughInjury(report("Out", ""), active)).toBe(true);
  });

  it("does not count a suspended or retired player listed Out", () => {
    for (const code of ["R40", "R33", "R02"]) {
      expect(isMissedThroughInjury(report("Out"), roster("RES", code))).toBe(false);
    }
    expect(isMissedThroughInjury(report("Out"), roster("RES", "A01"))).toBe(true);
  });
});

describe("joinWeeks", () => {
  it("joins both files and keeps the full original rows", () => {
    const r = report("Out");
    const w = roster("RES", "R01");
    expect(joinWeeks([r], [w])).toEqual([
      {
        gsisId: "00-1",
        sleeperId: "11",
        name: "Test Player",
        birthDate: "2000-01-01",
        position: "WR",
        week: 1,
        reportStatus: "Out",
        rosterStatus: "injured_reserve",
        missedThroughInjury: true,
        metadata: { injury_report: r, weekly_roster: w },
      },
    ]);
  });

  it("keeps reported or reserve weeks of the regular season only", () => {
    const weeks = joinWeeks(
      [report("", "Knee"), report("Out", "Knee", "", { week: "19", game_type: "WC" })],
      [
        roster("ACT", "A01"),
        roster("ACT", "A01", { week: "2" }),
        roster("RES", "R40", { week: "3" }),
        roster("RES", "R01", { week: "20", game_type: "DIV" }),
        roster("RES", "R01", { gsis_id: "", week: "4" }),
      ],
    );
    expect(weeks.map((w) => [w.week, w.reportStatus, w.rosterStatus, w.missedThroughInjury])).toEqual([
      [1, null, null, false],
      [3, null, "suspended", false],
    ]);
  });

  it("keeps the later of two reports for one week, in either order", () => {
    const first = report("Questionable", "Illness", "", { date_modified: "2024-12-15T03:34:33Z" });
    const last = report("Out", "Illness", "", { date_modified: "2024-12-15T14:17:06Z" });
    for (const pair of [[first, last], [last, first]]) {
      expect(joinWeeks(pair, []).map((w) => w.reportStatus)).toEqual(["Out"]);
    }
  });
});

describe("playerIdFor", () => {
  const links = (over: Partial<Record<"history" | "sleeper" | "metadata", [string, string][]>>): PlayerLinks => ({
    history: new Map(over.history),
    sleeper: new Map(over.sleeper),
    metadata: new Map(over.metadata),
    people: new Map([
      ["a", { name: "Test Player Jr.", birthDate: "2000-01-01" }],
      ["b", { name: "Test Player", birthDate: null }],
      ["wrong", { name: "Someone Else", birthDate: "1999-09-09" }],
      ["renamed", { name: "New Name", birthDate: "2000-01-01" }],
    ]),
  });
  const who = { gsisId: "00-1", sleeperId: "11", name: "Test Player", birthDate: "2000-01-01" };

  it("takes player history first, then the Sleeper id, then the stored league id", () => {
    expect(
      playerIdFor(who, links({ history: [["00-1", "a"]], sleeper: [["11", "b"]], metadata: [["00-1", "b"]] })),
    ).toBe("a");
    expect(playerIdFor(who, links({ sleeper: [["11", "b"]], metadata: [["00-1", "a"]] }))).toBe("b");
    expect(playerIdFor(who, links({ metadata: [["00-1", "a"]] }))).toBe("a");
    expect(playerIdFor(who, links({}))).toBeNull();
  });

  it("passes over a link to a different person", () => {
    expect(playerIdFor(who, links({ history: [["00-1", "wrong"]], sleeper: [["11", "a"]] }))).toBe("a");
    expect(playerIdFor(who, links({ history: [["00-1", "wrong"]] }))).toBeNull();
    // A changed name with the same birth date is the same person.
    expect(playerIdFor(who, links({ history: [["00-1", "renamed"]] }))).toBe("renamed");
  });
});
