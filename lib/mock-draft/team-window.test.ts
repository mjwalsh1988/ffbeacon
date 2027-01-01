import { describe, expect, it } from "vitest";
import { teamAges, teamWindow } from "./team-window";
import { savedPickFields, type PoolEntry, type RoomPick } from "./types";
import { buildSyntheticPool } from "./test-fixtures";

const base = buildSyntheticPool().filter((entry) => entry.kind === "player");
/** Seat 1 gets `ages`, seat 2 gets players of 25. */
function room(ages: (number | null)[], value = 1000) {
  const entries: PoolEntry[] = [];
  const picks: RoomPick[] = [];
  [...ages.map((age) => [1, age] as const), ...ages.map(() => [2, 25] as const)].forEach(([seat, ageDecimal], i) => {
    const entry = { ...base[i], ageDecimal, value };
    entries.push(entry);
    picks.push({ ...savedPickFields(entry), pickNo: i + 1, round: 1, seat, seq: i + 1, pickedAt: "", madeBy: "member", changed: false });
  });
  return teamAges(entries, picks, 2);
}

describe("win now or later", () => {
  it("leans by the gap to the room", () => {
    expect(teamWindow(room([29, 29, 29, 29, 29]), 1)).toMatchObject({ lean: "now", age: "29.0", roomAge: "27.0", early: true });
    expect(teamWindow(room([21, 21, 21, 21, 21]), 1)?.lean).toBe("later");
    expect(teamWindow(room([25, 26, 25, 25, 25]), 1)?.lean).toBe("even");
    expect(teamWindow(room([29, 29, 29, 29, 29]), 1)!.at).toBeLessThan(0.5);
    expect(teamWindow(room([21, 21, 21, 21, 21]), 1)!.at).toBeGreaterThan(0.5);
    expect(teamWindow(room([60, 60, 60, 60, 60]), 1)!.at).toBe(0);
  });

  it("waits for five players with an age and a value", () => {
    expect(teamWindow(room([29, 29, 29, 29]), 1)).toBeNull();
    expect(teamWindow(room([29, 29, 29, 29, null]), 1)).toBeNull();
    expect(teamWindow(teamAges([], [], 12), 1)).toBeNull();
  });

  it("counts a player worth more for more", () => {
    const [old, young] = [{ ...base[0], ageDecimal: 30, value: 3000 }, { ...base[1], ageDecimal: 20, value: 1000 }];
    const picks = [old, young].map((entry, i) => ({ ...savedPickFields(entry), pickNo: i + 1, seat: 1, seq: i + 1 })) as RoomPick[];
    expect(teamAges([old, young], picks, 12).get(1)?.age).toBeCloseTo(27.5);
  });

  it("counts a rookie pick as a young player", () => {
    const rookies = buildSyntheticPool({ rookieRounds: 4 }).filter((entry) => entry.kind === "rookie_pick");
    const picks = [{ ...savedPickFields(rookies[0]), pickNo: 1, seat: 1, seq: 1 }] as RoomPick[];
    expect(teamAges(rookies, picks, 12).get(1)).toMatchObject({ age: 22, counted: 1 });
  });
});
