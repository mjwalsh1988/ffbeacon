import { describe, expect, it } from "vitest";
import { linesForEvent, linesForSnapshot, type AnnounceContext } from "./announce-lines";
import { DEFAULT_ANNOUNCE_SETTINGS } from "./announce-settings";
import { goneRead, nameList, queueAtRisk, takenFromQueue, takenLately, takenLine } from "./draft-read";
import { rankedPool } from "./gone-before";
import { dynastyDefaultLineup } from "./kinds/dynasty-startup";
import { seatForRoomPick } from "./order";
import { roomSummaryText } from "./room-summary-text";
import { buildSyntheticPool } from "./test-fixtures";
import { savedPickFields, type PlayerEntry, type RoomEvent, type RoomPick, type Seat } from "./types";

const entries = buildSyntheticPool({ superflex: false });
const ranked = rankedPool(entries, 12) as PlayerEntry[];
const lineup = dynastyDefaultLineup({ isSuperflex: false });
const made = (count: number, from: readonly PlayerEntry[] = ranked): RoomPick[] =>
  from.slice(0, count).map((entry, i) => ({
    ...savedPickFields(entry), pickNo: i + 1, round: Math.ceil((i + 1) / 12), seat: seatForRoomPick(i + 1, 12, "snake"),
    seq: i + 1, pickedAt: "", madeBy: "computer", changed: false,
  }));
const seats: Seat[] = Array.from({ length: 12 }, (_, i) => ({
  seat: i + 1, occupant: "computer", displayName: null, teamName: `Team ${i + 1}`, badge: null, cpuPlan: null,
  resolvedCpuPlan: null, autopick: false, lastSeenAt: null,
}));

/** The room after `count` picks, for the person in `mySeat`. */
function room(count: number, mySeat: number | null, queue: string[], picks: AnnounceContext["settings"]["picks"] = "all", from = ranked): AnnounceContext {
  return {
    settings: { ...DEFAULT_ANNOUNCE_SETTINGS, picks }, mySeat, isOwner: false, seats, picks: made(count, from), teams: 12, rounds: 20,
    draftOrder: "snake", pickTimerSeconds: 60, cpuAutopick: true, status: "live", previousStatus: "live",
    previousPicks: [], chatViewOpen: false, lineup, reads: { entries, ranked, queue, isSuperflex: false },
  };
}
const event = (pickNo: number): RoomEvent => ({
  event: "pick",
  payload: {
    v: 1, actorName: null, pickNo, seat: 1, entryId: "", seq: pickNo, pickedAt: "", madeBy: "computer", nextPickNo: pickNo + 1, deadlineAt: null,
  },
});
const spoken = (context: AnnounceContext) => linesForEvent(event(context.picks.length), context).map((line) => line.text).filter(Boolean);

describe("a queued player who is taken", () => {
  const id = ranked[4].entryId;

  it("is named as queued in the pick's own line, once", () => {
    const lines = spoken(room(5, 11, [id])).filter((line) => line.includes(ranked[4].name));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^Pick 5, Team 5: .*, from your queue\.$/);
  });

  it("is spoken far from my turn too, but never with picks off", () => {
    expect(spoken(room(5, 11, [id], "before_mine")).join()).toContain("from your queue");
    expect(spoken(room(5, 11, [], "before_mine"))).toEqual([]);
    expect(spoken(room(5, 11, [id], "off"))).toEqual([]);
  });

  it("is not summed up with other waiting picks", () => {
    const line = linesForEvent(event(5), room(5, 11, [id])).find((one) => one.text.includes("queue"));
    expect(line).toMatchObject({ kind: "lost", channel: "polite", lost: [ranked[4].name] });
    expect(line?.pick).toBeUndefined();
  });

  it("is said in the turn line when my turn is next", () => {
    const lines = spoken(room(5, 6, [id]));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("from your queue, to Team 5.");
  });

  it("is named after a gap in live updates", () => {
    const lines = linesForSnapshot(room(2, 11, [id]), room(7, 11, [id])).map((line) => line.text);
    expect(lines).toContain(`Taken from your queue: ${ranked[4].name}.`);
  });

  it("is never my own pick or a rookie pick", () => {
    expect(takenFromQueue(made(5), new Set([id]), 5)).toEqual([]);
    expect(takenFromQueue([{ kind: "rookie_pick", entryId: "r:2027", seat: 2 } as RoomPick], new Set(["r:2027"]), 1)).toEqual([]);
    expect(takenFromQueue(made(5), new Set([id]), null)).toEqual([]);
  });
});

describe("a queued player at risk", () => {
  const queue = [ranked[200].entryId, ranked[3].entryId, ranked[4].entryId, ranked[5].entryId];

  it("is in my turn line, two names at most", () => {
    const [line] = spoken(room(2, 3, queue));
    expect(line).toContain(`${ranked[3].name}, ${ranked[4].name} and 1 more may not last to your next pick.`);
    expect(line).not.toContain(ranked[200].name);
  });

  it("is not spoken between my turns", () => {
    expect(spoken(room(3, 11, queue)).join()).not.toContain("may not last");
  });

  it("follows the order of the queue", () => {
    const { marks } = goneRead({ entries, ranked, picks: made(2), teams: 12, rounds: 20, draftOrder: "snake", lineup, isSuperflex: false }, 3);
    expect(queueAtRisk(entries, [ranked[4].entryId, ranked[3].entryId], marks).map((entry) => entry.name)).toEqual([ranked[4].name, ranked[3].name]);
  });
});

describe("the thin warning in the room", () => {
  const ends = ranked.filter((entry) => entry.position === "TE");
  const warned = (count: number, mySeat: number | null, picks: AnnounceContext["settings"]["picks"] = "all") =>
    linesForEvent(event(count), room(count, mySeat, [], picks, ends)).filter((line) => line.supply);

  it("is said on the pick that brings it, and only to a team that needs one", () => {
    const at = Array.from({ length: 11 }, (_, i) => i + 1).filter((count) => warned(count, 12).length > 0);
    expect(at.length).toBeGreaterThan(0);
    expect(at.length).toBeLessThanOrEqual(3);
    expect(warned(at[0], 12)[0]).toMatchObject({ kind: "news", channel: "polite" });
    expect(warned(at[0], 1)).toEqual([]);
    expect(warned(at[0], null)).toEqual([]);
    expect(warned(at[0], 12, "off")).toEqual([]);
  });
});

describe("words", () => {
  it("lists names and where a player went", () => {
    expect(nameList([])).toBe("");
    expect(nameList(["A"])).toBe("A");
    expect(nameList(["A", "B"])).toBe("A and B");
    expect(nameList(["A", "B", "C"])).toBe("A, B and 1 more");
    expect(nameList(["A", "B", "C"], 3)).toBe("A, B and C");
    expect(takenLine("Team 4", 19, 12)).toBe("Taken by Team 4 at 2.07");
    expect(takenLately(19, 24, 12)).toBe(true);
    // The last pick of round 2 is still shown in round 3.
    expect(takenLately(24, 25, 12)).toBe(true);
    expect(takenLately(24, 36, 12)).toBe(true);
    expect(takenLately(24, 37, 12)).toBe(false);
    expect(takenLately(19, null, 12)).toBe(false);
  });

  it("adds three names at most to the summary of the room", () => {
    const base = {
      status: "live" as const, mySeat: 3, msLeft: null, pickTimerSeconds: null, teams: 12, rounds: 20, draftOrder: "snake" as const, seats, picks: made(2),
    };
    expect(roomSummaryText(base)).not.toContain("Likely gone");
    expect(roomSummaryText({ ...base, likelyGone: ["A", "B", "C", "D"] })).toMatch(/Likely gone before your next pick: A, B and C\.$/);
  });
});

it("works out a pick in a few milliseconds", () => {
  const input = { entries, ranked, picks: made(100), teams: 12, rounds: 20, draftOrder: "snake" as const, lineup, isSuperflex: false };
  goneRead(input, 3);
  const start = performance.now();
  for (let i = 0; i < 20; i += 1) goneRead(input, 3);
  // The design's limit is 4 ms. This is loose, for a busy machine.
  expect((performance.now() - start) / 20).toBeLessThan(20);
});
