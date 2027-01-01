import { describe, expect, it } from "vitest";
import { LINEUP, player, taken } from "@/components/mock-draft/draft/draft-fixtures";
import { compareRows, type CompareInput } from "./compare-rows";
import { previewLineup } from "./lineup-preview";
import { stackFor } from "./stacks";
import type { DraftPosition } from "@/lib/on-the-clock/board-types";

/** Stacks, the lineup preview and the compare rows, which all read the same pool entry. */

const at = (n: number, position: DraftPosition, nflTeam: string | null = "BUF") => player(n, { position, nflTeam });

describe("stackFor", () => {
  const allen = taken(player(1, { name: "Josh Allen", nflTeam: "BUF" }), 1);

  it("pairs a receiver or tight end with a drafted quarterback", () => {
    for (const position of ["WR", "TE"] as const) {
      expect(stackFor(at(2, position), [allen])).toEqual({
        tag: "Pairs with your quarterback",
        words: "Josh Allen is on your team, and both play for the Buffalo Bills.",
      });
    }
  });

  it("pairs a quarterback with the receivers and tight ends already drafted", () => {
    const mine = [taken(at(2, "WR"), 1), taken(at(3, "TE"), 2), taken(at(4, "RB"), 3)];
    expect(stackFor(at(1, "QB"), mine)).toEqual({
      tag: "Pairs with your pass catchers",
      words: "Player 2 and Player 3 are on your team, and all play for the Buffalo Bills.",
    });
  });

  it.each([
    ["a running back", at(2, "RB"), allen],
    ["another team", at(2, "WR", "KC"), allen],
    ["two free agents", at(2, "WR", null), taken(at(1, "QB", null), 1)],
    ["two unknown teams", at(2, "WR", "FA"), taken(at(1, "QB", "FA"), 1)],
    ["two quarterbacks", at(2, "QB"), allen],
  ])("never matches %s", (_, entry, pick) => {
    expect(stackFor(entry, [pick])).toBeNull();
  });
});

describe("previewLineup", () => {
  it("puts him in and says what is still open", () => {
    const preview = previewLineup(LINEUP, [taken(at(1, "RB"), 1)], at(2, "RB"));
    expect(preview.words).toBe("He would start at RB2.");
    expect(preview.starters.filter((spot) => spot.isNew).map((spot) => spot.label)).toEqual(["RB2"]);
    expect(preview.openWords).toBe("Still open: QB, WR1, WR2, WR3, TE, flex and superflex.");
  });

  it("names who he sends to the bench", () => {
    const only = { ...LINEUP, RB: 1, WR: 0, TE: 0, FLEX: 0, SUPER_FLEX: 0, QB: 0 };
    const mine = [taken(at(5, "RB"), 1)];
    expect(previewLineup(only, mine, at(2, "RB"))).toMatchObject({
      index: 0,
      words: "He would start at RB. Player 5 would go to your bench.",
      openWords: "No starting spots left open.",
    });
    expect(previewLineup(only, mine, at(9, "RB"))).toMatchObject({ index: null, words: "He would go to your bench." });
  });
});

describe("compareRows", () => {
  const input = (over: Partial<CompareInput> = {}): CompareInput => ({
    entries: [at(1, "QB"), at(2, "QB")],
    sourceName: "Market",
    teams: 12,
    team: null,
    draftedWords: () => null,
    ...over,
  });
  const find = (rows: ReturnType<typeof compareRows>, key: string) => rows.find((row) => row.key === key);

  it("marks the best figure, and a lower finish as the better one", () => {
    const rows = compareRows(input());
    expect(find(rows, "value")).toMatchObject({ label: "Market value", cells: [{ text: "999", best: true }, { best: false }] });
    expect(find(rows, "finish")?.cells).toEqual([{ text: "QB1", best: true }, { text: "QB2", best: false }]);
    // Level figures have no best.
    expect(find(rows, "ppg")?.cells.some((cell) => cell.best)).toBe(false);
  });

  it("does not rank finishes at different positions", () => {
    const rows = compareRows(input({ entries: [at(1, "QB"), at(2, "WR")] }));
    expect(find(rows, "finish")?.cells.some((cell) => cell.best)).toBe(false);
  });

  it("leaves out rows an older room or a watcher cannot have", () => {
    expect(compareRows(input()).map((row) => row.key)).toEqual([
      "position", "team", "value", "adp", "finish", "ppg", "points", "beat", "age", "injuries",
    ]);
  });

  it("says every missing figure in words", () => {
    const bare = { ...at(1, "QB", null), value: null, ageDecimal: null, stats: null, injury: null, trend30: null };
    const rows = compareRows(
      input({ entries: [bare, { ...at(2, "QB"), realDrafts: [113, 18, 41, 27, 2026] }], team: { lineup: LINEUP, picks: [] } }),
    );
    expect(Object.fromEntries(rows.map((row) => [row.key, row.cells[0].text]))).toEqual({
      position: "QB1",
      team: "Free agent",
      value: "No market value",
      trend: "No history",
      adp: "No ADP",
      drafts: "Fewer than 10 drafts",
      finish: "Not available",
      ppg: "Not available",
      points: "Not available",
      beat: "Not available",
      age: "Not available",
      injuries: "Not available",
      lineup: "He would start at QB.",
    });
    expect(rows.flatMap((row) => row.cells).some((cell) => cell.best)).toBe(false);
  });

  it("puts real draft picks in the room's team count", () => {
    const entries = [{ ...at(1, "QB"), realDrafts: [113, 18, 49, 27, 2026] as [number, number, number, number, number] }];
    expect(find(compareRows(input({ entries, teams: 10 })), "drafts")?.cells[0].text).toBe("Picks 15 to 41 in 113 drafts");
  });

  it("shows no lineup place for a player another team drafted", () => {
    const rows = compareRows(
      input({ team: { lineup: LINEUP, picks: [] }, draftedWords: (id) => (id === "p:1" ? "Drafted by Team 7, pick 18" : null) }),
    );
    expect(find(rows, "lineup")?.cells.map((cell) => cell.text)).toEqual(["Already drafted", "He would start at QB."]);
  });

  it("says who has been drafted", () => {
    const rows = compareRows(input({ draftedWords: (id) => (id === "p:1" ? "Drafted by Team 7, pick 18" : null) }));
    expect(rows[0].cells.map((cell) => cell.text)).toEqual(["Drafted by Team 7, pick 18", "Available"]);
  });
});
