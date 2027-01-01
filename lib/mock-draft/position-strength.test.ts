import { expect, it } from "vitest";
import { positionStrengths } from "./position-strength";
import type { LineupSlots, RoomPick } from "./types";

const LINEUP: LineupSlots = { QB: 1, RB: 0, WR: 3, TE: 1, FLEX: 1, SUPER_FLEX: 1, K: 0, DEF: 0 };
let pickNo = 0;
const pick = (seat: number, position: string, value: number | null) =>
  ({ kind: "player", pickNo: (pickNo += 1), seat, position, value }) as RoomPick;
const at = (picks: RoomPick[], position: string, teams = 3) =>
  positionStrengths(picks, LINEUP, teams).find((row) => row.position === position)!;

it("counts only as many as the lineup starts plus two, with superflex as a quarterback spot", () => {
  expect(positionStrengths([], LINEUP, 2).map((row) => [row.position, row.counted])).toEqual([
    ["QB", 4], ["RB", 2], ["WR", 5], ["TE", 3],
  ]);
  const backs = at([pick(1, "RB", 500), pick(1, "RB", 400), pick(1, "RB", 300), pick(2, "RB", 1000)], "RB");
  expect(backs.teams).toEqual([
    { seat: 3, value: null, rank: null },
    { seat: 1, value: 900, rank: 2 },
    { seat: 2, value: 1000, rank: 1 },
  ]);
});

it("shares a place on a tie", () => {
  const ends = at([pick(1, "TE", 700), pick(2, "TE", 700), pick(3, "TE", 100)], "TE");
  expect(ends.teams.map((team) => [team.seat, team.rank])).toEqual([[3, 3], [2, 1], [1, 1]]);
});

it("leaves out a player with no market value, and says how many", () => {
  const ends = at([pick(1, "TE", null), pick(1, "TE", 200), pick(2, "TE", null)], "TE");
  expect(ends.unpriced).toBe(2);
  expect(ends.teams.find((team) => team.seat === 1)?.value).toBe(200);
  expect(ends.teams.find((team) => team.seat === 2)).toEqual({ seat: 2, value: null, rank: null });
});
