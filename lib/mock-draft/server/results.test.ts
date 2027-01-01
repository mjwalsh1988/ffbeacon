import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { attempt, callRoom, refuse } from "./results";
import { answer, FakeDatabase, ROOM_ID } from "./test-client";

const heartbeat = { p_room_id: ROOM_ID, p_member_id: "someone" };

function call(handler: () => unknown, messages = {}) {
  const db = new FakeDatabase();
  db.handlers.mock_draft_heartbeat = handler;
  return { db, result: callRoom(db.client, "mock_draft_heartbeat", heartbeat, messages) };
}

const REFUSALS = [
  "room_lobby", "room_live", "room_paused", "room_complete", "pick_moved", "not_your_turn", "not_your_seat",
  "not_owner", "not_due", "player_taken", "entry_not_in_room", "no_rookie_picks_left", "pick_not_made",
  "unchanged", "no_pool", "settings_moved", "seat_empty", "seat_moved", "already_seated", "seat_not_found",
  "seat_taken", "too_many_people", "bad_order", "chat_off", "not_in_room", "muted", "duplicate_message",
  "message_not_found",
];

describe("callRoom", () => {
  beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
  afterEach(() => void vi.restoreAllMocks());

  it("reads the room after an ok", async () => {
    const extra = { pick_no: 4, seq: 9, picked_at: "2026-12-31T00:00:00Z", seat: 4, deadline_at: "x" };
    expect(await call(() => answer("ok", extra)).result).toEqual({
      ok: true,
      data: {
        version: 6, status: "live", currentPickNo: 1, deadlineAt: "x", pausedRemainingMs: null,
        pickNo: 4, seq: 9, pickedAt: "2026-12-31T00:00:00Z", seat: 4, memberKey: null,
      },
    });
  });

  it.each(REFUSALS)("turns %s into a sentence and the room", async (status) => {
    const result = await call(() => answer(status)).result;
    expect(result).toMatchObject({ ok: false, code: status, room: { version: 6 } });
    expect(result.ok ? "" : result.message).toMatch(/^[A-Z][^_]+\.$/);
  });

  it("uses the sentence of the action when there is one", async () => {
    const result = await call(() => answer("player_taken"), { player_taken: "Jo is gone." }).result;
    expect(result).toMatchObject({ code: "player_taken", message: "Jo is gone." });
  });

  it("gives one answer for a closed room and one that never was", async () => {
    const gone = await call(() => answer("room_not_found", { version: null, room_status: null })).result;
    const closed = await call(() => answer("room_closed", { room_status: "closed" })).result;
    expect(gone).toEqual(closed);
    expect(closed).toEqual(refuse("room_closed"));
  });

  it.each([
    ["an error", () => new Error("boom")],
    ["an empty answer", () => null],
    ["an unknown status", () => answer("something_new")],
    ["ok without a room", () => answer("ok", { room_status: null })],
  ])("calls %s a failure, not a refusal", async (_label, handler) => {
    expect(await call(handler).result).toMatchObject({ ok: false, code: "failed" });
  });

  it("sends a deadlocked call again, once", async () => {
    let calls = 0;
    const once = call(() => (++calls === 1 ? Object.assign(new Error("deadlock"), { code: "40P01" }) : answer("ok")));
    expect((await once.result).ok).toBe(true);
    const always = call(() => Object.assign(new Error("deadlock"), { code: "40P01" }));
    expect(await always.result).toMatchObject({ code: "failed" });
    expect(always.db.calls).toHaveLength(2);
  });

  it("turns anything thrown into a failure", async () => {
    const result = await attempt("test", () => Promise.reject(new Error("boom")));
    expect(result).toMatchObject({ ok: false, code: "failed", message: expect.not.stringContaining("boom") });
  });
});
