import { beforeEach, describe, expect, it, vi } from "vitest";
import { bustMemo } from "@/lib/memo-ttl";
import { withCurrentLetter } from "@/lib/draft-grading/scale";
import { DEFAULT_ON_THE_CLOCK_SETTINGS } from "@/lib/on-the-clock/default-settings";
import { callerFor, type FakeDatabase, FakeDatabase as Database, MEMBER, OWNER, roomRow } from "./test-client";

const mocks = vi.hoisted(() => ({ db: null as unknown as { client: unknown }, claim: vi.fn(), grading: vi.fn() }));
vi.mock("@/lib/on-the-clock/settings", async (original) => ({
  ...(await original<object>()),
  readOnTheClockSettings: mocks.grading,
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => mocks.db.client }));
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: mocks.claim }));

import { readMyRooms } from "./my-rooms";

let db: FakeDatabase;
let made = 0;
const time = (minute: number) => new Date(Date.UTC(2026, 11, 31, 0, minute)).toISOString();

/** A room with its owner. `seated` and `seat` stand for the joined seat row the filter reads. */
function add(name: string, minute: number, extra: Record<string, unknown> = {}, seated: string | null = null, seat = 2) {
  made += 1;
  db.tables.mock_draft_rooms.push(
    roomRow({
      id: `room-${String(made).padStart(4, "0")}`, share_code: `code${String(made).padStart(6, "0")}`, name,
      last_activity_at: time(minute), mock_draft_seats: [{ member_id: seated, seat }], ...extra,
    }),
  );
}
const finished = (minute: number) => ({ status: "complete", current_pick_no: null, completed_at: time(minute) });

const grading = (enabled: boolean) => ({
  ok: true,
  settings: { ...DEFAULT_ON_THE_CLOCK_SETTINGS, grades: { ...DEFAULT_ON_THE_CLOCK_SETTINGS.grades, enabled } },
});
/** Stored results, one team per score. The letter and the rank stored are wrong on purpose. */
const graded = (scores: number[], resultsVersion = 3) => {
  const grades = scores.map((score, i) => ({ rosterId: i + 1, score, letter: "F", rank: 9, review: "F.", components: [] }));
  // The two columns the read names, as the database answers them.
  return { results: { resultsVersion, grades }, resultsVersion, grades };
};
const letterOf = (score: number) => withCurrentLetter({ score, letter: "F", review: "F." }).letter;

beforeEach(() => {
  vi.restoreAllMocks();
  mocks.grading.mockReset().mockResolvedValue(grading(true));
  mocks.claim.mockReset().mockResolvedValue(true);
  bustMemo("mock-draft");
  made = 0;
  db = new Database();
  db.tables = {
    mock_draft_rooms: [],
    format_configs: [
      { slug: "dynasty-ppr-sflex", display_name: "Superflex", league_type: "dynasty", scoring_type: "ppr", is_active: true, is_superflex: true, te_premium_bonus: 0, display_order: 1 },
    ],
  };
  mocks.db = db;
});

const read = async () => {
  const result = await readMyRooms(callerFor(MEMBER));
  if (!result.ok) throw new Error(result.code);
  return result.data;
};
const names = (rooms: { name: string }[]) => rooms.map((room) => room.name);

describe("readMyRooms", () => {
  it("lists rooms the member owns or has a team in, once each, and nobody else's", async () => {
    add("Mine", 1, { owner_id: MEMBER });
    add("Mine with a team", 2, { owner_id: MEMBER }, MEMBER);
    add("A friend's", 3, {}, MEMBER);
    add("Not mine", 4);
    add("Closed", 5, { owner_id: MEMBER, closed_at: time(6) }, MEMBER);
    add("Done", 7, { owner_id: MEMBER, ...finished(7) }, MEMBER);
    const rooms = await read();
    expect(names(rooms.open)).toEqual(["A friend's", "Mine with a team", "Mine"]);
    expect(names(rooms.finished)).toEqual(["Done"]);
    expect(rooms).toMatchObject({ moreOpen: false, moreFinished: false });
  });

  it("gives only what the list shows, with no account id", async () => {
    add("Done", 7, { owner_id: OWNER, ...finished(9) }, MEMBER);
    const rooms = await read();
    expect(rooms.finished).toEqual([
      {
        code: "code000001", name: "Done", status: "complete", teams: 10, formatName: "Superflex",
        currentPickNo: null, at: time(9), myTurn: false,
      },
    ]);
    for (const id of [OWNER, MEMBER, "room-0001"]) expect(JSON.stringify(rooms)).not.toContain(id);
  });

  it("keeps the latest ten of each, says there are more, and orders ties the same way every time", async () => {
    for (let i = 0; i < 12; i += 1) add(`Owned ${i}`, i, { owner_id: MEMBER });
    for (let i = 0; i < 1100; i += 1) add(`Done ${i}`, 50, finished(50), MEMBER);
    const rooms = await read();
    expect(names(rooms.open)).toEqual([11, 10, 9, 8, 7, 6, 5, 4, 3, 2].map((i) => `Owned ${i}`));
    expect(names(rooms.finished)).toEqual(Array.from({ length: 10 }, (_, i) => `Done ${i}`));
    expect(rooms).toMatchObject({ moreOpen: true, moreFinished: true });
  });

  it("says your turn only for the reader's own team, in a live room", async () => {
    const at = (current_pick_no: number | null, extra = {}) => ({ current_pick_no, ...extra });
    add("My turn", 9, { owner_id: MEMBER, ...at(2) }, MEMBER, 2);
    add("Comes back around", 8, at(19), MEMBER, 2);
    add("Straight order", 7, at(19, { draft_order: "linear" }), MEMBER, 2);
    add("Someone else", 6, at(3), MEMBER, 2);
    add("Paused", 5, at(2, { status: "paused" }), MEMBER, 2);
    add("Lobby", 4, at(null, { status: "lobby" }), MEMBER, 1);
    add("Owner with no team", 3, { owner_id: MEMBER, ...at(2) });
    const rooms = await read();
    expect(rooms.open.filter((room) => room.myTurn).map((room) => room.name)).toEqual(["My turn", "Comes back around"]);
  });

  it("gives the reader's own grade on the current scale, and ties share a place", async () => {
    add("Tied", 9, { ...finished(9), ...graded([90, 70, 90, 50]) }, MEMBER, 3);
    add("Third", 8, { ...finished(8), ...graded([90, 70, 90, 50], 2) }, MEMBER, 2);
    add("Watched", 6, { owner_id: MEMBER, ...finished(6), ...graded([90, 70]) });
    const { finished: rooms } = await read();
    expect(rooms.map((room) => room.grade)).toEqual([
      { mark: { letter: letterOf(90) }, rank: 1, tied: true },
      { mark: { letter: letterOf(70) }, rank: 3, tied: false },
      undefined,
    ]);
    expect(JSON.stringify(rooms)).not.toContain("score");
  });

  // Opening the results works them out, so nothing is said yet. Stored with none is final.
  it("tells results not stored yet from results stored with no grades", async () => {
    add("Not stored", 9, { ...finished(9), results: null, resultsVersion: null, grades: null }, MEMBER, 2);
    add("No grades", 8, { ...finished(8), results: { resultsVersion: 3, grades: null }, resultsVersion: 3, grades: null }, MEMBER, 2);
    const [notStored, noGrades] = (await read()).finished;
    expect(notStored).not.toHaveProperty("grade");
    expect(noGrades!.grade).toBeNull();
  });

  it("reads the grades of every listed room at once", async () => {
    for (let i = 0; i < 12; i += 1) add(`Done ${i}`, i, { ...finished(i), ...graded([60, 80]) }, MEMBER, 2);
    const from = vi.spyOn(db.client, "from");
    Object.defineProperty(db, "client", { value: { ...db.client, from } });
    const rooms = await read();
    expect(rooms.finished.map((room) => room.grade?.rank)).toEqual(Array(10).fill(1));
    // Two reads for each list, and one for the grades.
    expect(from.mock.calls.filter(([table]) => (table as string) === "mock_draft_rooms")).toHaveLength(5);
  });

  it.each([
    ["off", grading(false)],
    ["not read", { ok: false }],
  ])("says nothing about grades while the switch is %s", async (_label, setting) => {
    mocks.grading.mockResolvedValue(setting);
    add("Done", 9, { ...finished(9), ...graded([90, 70]) }, MEMBER, 2);
    const [room] = (await read()).finished;
    expect(room.name).toBe("Done");
    expect(room).not.toHaveProperty("grade");
  });

  it("keeps the list when a stored grade is of a kind it does not know", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    add("Newer", 9, { ...finished(9), ...graded([90, 70], 99) }, MEMBER, 2);
    add("Known", 8, { ...finished(8), ...graded([90, 70]) }, MEMBER, 2);
    expect((await read()).finished.map((room) => room.grade?.rank ?? null)).toEqual([null, 2]);
    expect(console.error).toHaveBeenCalled();
  });

  it("leaves out only the format name when that format is gone", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    add("Mine", 1, { owner_id: MEMBER, format_slug: "gone" });
    expect((await read()).open).toMatchObject([{ name: "Mine", formatName: null }]);
  });

  it("fails on a failed read, which is not an empty list", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.broken.add("mock_draft_rooms");
    expect(await readMyRooms(callerFor(MEMBER))).toMatchObject({ ok: false, code: "failed" });
  });

  it("asks the switch first, then for a slot, before it reads", async () => {
    db.broken.add("mock_draft_rooms");
    mocks.claim.mockResolvedValue(false);
    expect(await readMyRooms(callerFor(MEMBER))).toMatchObject({ code: "rate_limited" });
    mocks.claim.mockClear();
    const caller = callerFor(MEMBER);
    caller.settings.feature.enabled = false;
    expect(await readMyRooms(caller)).toMatchObject({ code: "feature_off" });
    expect(mocks.claim).not.toHaveBeenCalled();
  });
});
