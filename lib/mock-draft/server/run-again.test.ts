import { beforeEach, describe, expect, it, vi } from "vitest";
import { callerFor, CODE, type FakeDatabase, MEMBER, OWNER, roomDatabase, WATCHER } from "./test-client";

const mocks = vi.hoisted(() => ({
  db: null as unknown as { client: unknown },
  claim: vi.fn(),
  permitted: vi.fn(),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => mocks.db.client }));
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: mocks.claim }));
vi.mock("@/lib/permissions/check", () => ({ hasPermissionForUser: mocks.permitted }));

import { readRunAgainRoom } from "./run-again";

let db: FakeDatabase;
const DONE = { status: "complete", current_pick_no: null, completed_at: "2026-12-31T01:00:00+00:00" };
const use = (room: Record<string, unknown> = {}) => {
  db = roomDatabase({ ...DONE, ...room });
  mocks.db = db;
};
const read = (userId: string, code: unknown = CODE) => readRunAgainRoom(callerFor(userId), code);

beforeEach(() => {
  vi.restoreAllMocks();
  mocks.claim.mockReset().mockResolvedValue(true);
  mocks.permitted.mockReset().mockResolvedValue(false);
  use();
});

describe("readRunAgainRoom", () => {
  it("gives the settings to the owner and to a drafter, and joins nobody", async () => {
    const before = structuredClone(db.tables);
    for (const userId of [OWNER, MEMBER]) {
      const result = await read(userId);
      expect(result).toMatchObject({ ok: true, data: { settings: { teams: 10, rounds: 20, watch: "anyone" } } });
      for (const id of [OWNER, MEMBER, CODE, "Olive", "Max"]) expect(JSON.stringify(result)).not.toContain(id);
    }
    expect(db.tables).toEqual(before);
    expect(db.calls).toEqual([]);
  });

  it("gives each computer team's mode by place, and nothing about a person's", async () => {
    for (const seat of db.tables.mock_draft_seats) if (seat.is_computer) seat.cpu_plan = "rebuild";
    const result = await read(OWNER);
    if (!result.ok) throw new Error("no answer");
    const people = db.tables.mock_draft_seats.map((seat) => !seat.is_computer);
    expect(people).toContain(true);
    expect(result.data.cpuPlans).toEqual(people.map((person) => (person ? "mix" : "rebuild")));
    expect(Object.keys(result.data)).toEqual(["settings", "cpuPlans"]);
  });

  it("gives an owner with no team the settings too", async () => {
    use({ owner_id: WATCHER });
    expect(await read(WATCHER)).toMatchObject({ ok: true });
  });

  it("answers a stranger, a missing room, a bad code and an unfinished room the same", async () => {
    const answers = [
      await read(WATCHER),
      await read(MEMBER, "zzzzzzzzzz"),
      await read(MEMBER, "nope"),
      await read(MEMBER, [CODE]),
    ];
    use({ watch: "seated" });
    answers.push(await read(WATCHER));
    use({ closed_at: "2026-12-31T02:00:00+00:00" });
    answers.push(await read(OWNER));
    use({ status: "live", completed_at: null });
    answers.push(await read(OWNER));
    for (const answer of answers) expect(answer).toEqual(answers[0]);
    expect(answers[0]).toMatchObject({ ok: false, code: "room_closed" });
  });

  it("does not let staff who can open the room copy it", async () => {
    mocks.permitted.mockResolvedValue(true);
    use({ watch: "seated" });
    expect(await read(WATCHER)).toMatchObject({ ok: false, code: "room_closed" });
  });

  it("claims a slot before it looks the room up", async () => {
    mocks.claim.mockResolvedValue(false);
    db.broken.add("mock_draft_rooms");
    expect(await read(WATCHER)).toMatchObject({ ok: false, code: "rate_limited" });
    mocks.claim.mockClear();
    await read(WATCHER, "nope");
    expect(mocks.claim).not.toHaveBeenCalled();
  });

  it("says a failed read failed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.broken.add("mock_draft_rooms");
    expect(await read(OWNER)).toMatchObject({ ok: false, code: "failed" });
  });
});
