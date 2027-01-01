import { describe, expect, it } from "vitest";
import {
  CODE,
  PLAYERS,
  chatEvent,
  event,
  pickEvent,
  pickRow,
  seatRow,
  snapshot,
  stateEvent,
  type SnapshotOver,
} from "./room-fixtures";
import {
  addChatLine,
  applyEvent,
  applySnapshot,
  indexEntries,
  latestPick,
  msLeftNow,
  openTeams,
  readEvent,
  roomTurn,
  stateFromSnapshot,
  type EventContext,
  type RoomState,
} from "./room-store";
import type { RoomEvent } from "./types";

const CONTEXT: EventContext = { entries: indexEntries(PLAYERS), myKey: "key-jo", ownMessageIds: new Set(["mine"]) };
const held = (over: SnapshotOver = {}) => stateFromSnapshot(snapshot(over));

function applied(state: RoomState, next: RoomEvent, context = CONTEXT): RoomState {
  const result = applyEvent(state, next, context);
  if (result.kind !== "applied") throw new Error(`Expected applied, got ${result.kind}`);
  return result.state;
}
const kindOf = (state: RoomState, next: RoomEvent, context = CONTEXT) => applyEvent(state, next, context).kind;

describe("state reads", () => {
  it("replaces the room with an equal or newer read and ignores an older one", () => {
    const state = held({ room: { version: 5 } });
    expect(applySnapshot(state, snapshot({ room: { version: 4 } }))).toBeNull();
    expect(applySnapshot(state, snapshot({ room: { version: 5 } }))?.room.version).toBe(5);
    expect(applySnapshot(state, snapshot({ room: { version: 9 } }))?.room.version).toBe(9);
    expect(applySnapshot(null, snapshot())?.room.code).toBe(CODE);
  });

  it("puts picks in pick order", () => {
    expect(held({ picks: [pickRow(3), pickRow(1)] }).picks.map((p) => p.pickNo)).toEqual([1, 3]);
  });
});

describe("versions", () => {
  it("ignores an event it already has", () => {
    expect(kindOf(held(), pickEvent(5, 1))).toBe("stale");
    expect(kindOf(held(), pickEvent(1, 1))).toBe("stale");
  });

  it("asks for a read when an event is missing", () => {
    expect(kindOf(held(), pickEvent(7, 1))).toBe("read");
  });

  it("does not change the room it was given", () => {
    const state = held();
    const copy = structuredClone(state);
    applyEvent(state, pickEvent(6, 1), CONTEXT);
    expect(state).toEqual(copy);
  });
});

describe("pick", () => {
  it("adds the pick from the player list and moves the clock on", () => {
    const state = applied(held(), pickEvent(6, 1));
    expect(state.picks[0]).toMatchObject({ pickNo: 1, round: 1, seat: 1, name: PLAYERS[0].name, changed: false });
    expect(state.room).toMatchObject({ version: 6, currentPickNo: 2, lastPickNo: 1, status: "live" });
    expect(state.room.deadlineAt).not.toBeNull();
  });

  it("finishes the draft with the last pick", () => {
    const state = applied(held(), pickEvent(6, 1, { nextPickNo: null }));
    expect(state.room).toMatchObject({ status: "complete", currentPickNo: null, deadlineAt: null });
    expect(state.room.completedAt).toBe(state.picks[0].pickedAt);
  });

  it("asks for a read when the player is not known", () => {
    expect(kindOf(held(), pickEvent(6, 1), { ...CONTEXT, entries: null })).toBe("read");
    expect(kindOf(held(), pickEvent(6, 1, { entryId: "p:nobody" }))).toBe("read");
  });

  it("takes a rookie pick without the player list", () => {
    const state = applied(held(), pickEvent(6, 1, { entryId: "r:2027" }), { ...CONTEXT, entries: null });
    expect(state.picks[0]).toMatchObject({ kind: "rookie_pick", classYear: 2027 });
  });
});

describe("pick_changed", () => {
  const change = (v: number, over = {}) =>
    event("pick_changed", v, {
      pickNo: 1,
      oldEntryId: PLAYERS[0].entryId,
      newEntryId: PLAYERS[8].entryId,
      seq: 30,
      pickedAt: "x",
      madeBy: "owner",
      ...over,
    });

  it("swaps the player and leaves the clock and the undo pick alone", () => {
    const state = applied(held({ picks: [pickRow(1), pickRow(2)] }), change(6));
    expect(state.picks[0]).toMatchObject({ name: PLAYERS[8].name, seq: 30, changed: true, seat: 1, round: 1 });
    expect(state.room).toMatchObject({ lastPickNo: 2, currentPickNo: 3 });
  });

  it("asks for a read when the pick or the player is not known", () => {
    expect(kindOf(held(), change(6))).toBe("read");
    expect(kindOf(held({ picks: [pickRow(1)] }), change(6, { newEntryId: "p:nobody" }))).toBe("read");
  });
});

describe("pick_removed", () => {
  const picks = [pickRow(1), pickRow(2), pickRow(3)];
  const removal = { action: "rewind" as const, pickNos: [2, 3], currentPickNo: 2, lastPickNo: 1, deadlineAt: null };

  it("takes the picks out and goes back", () => {
    const state = applied(
      held({ picks, room: { status: "paused", pausedRemainingMs: 4000 } }),
      event("pick_removed", 6, removal),
    );
    expect(state.picks.map((p) => p.pickNo)).toEqual([1]);
    expect(state.room).toMatchObject({ currentPickNo: 2, lastPickNo: 1, pausedRemainingMs: 4000 });
  });

  it("asks for a read without the undo pick", () => {
    const { lastPickNo: _gone, ...rest } = removal;
    expect(kindOf(held({ picks }), event("pick_removed", 6, rest))).toBe("read");
  });
});

describe("state", () => {
  it("pauses and changes the clock setting", () => {
    const state = applied(
      held(),
      stateEvent(6, { status: "paused", pausedRemainingMs: 9000, settings: { pickTimerSeconds: 30 } }),
    );
    expect(state.room).toMatchObject({ status: "paused", pausedRemainingMs: 9000, deadlineAt: null });
    expect(state.room.settings).toMatchObject({ pickTimerSeconds: 30, rounds: 10 });
  });

  it("asks for a read at the start, on a lobby setting and without the undo pick", () => {
    const lobby = held({ room: { status: "lobby" } });
    expect(kindOf(lobby, stateEvent(6))).toBe("read");
    expect(kindOf(lobby, stateEvent(6, { status: "lobby", settings: { teams: 12 } }))).toBe("read");
    expect(kindOf(held(), stateEvent(6, { lastPickNo: undefined }))).toBe("read");
  });

  it("hands the room over and reads it for the rights that are left", () => {
    const result = applyEvent(held(), stateEvent(6, { newOwnerSeat: 2 }), CONTEXT);
    expect(result).toMatchObject({
      kind: "applied",
      read: true,
      state: { me: { isOwner: false, canManage: false }, room: { ownerSeat: 2, ownerName: "Sam" } },
    });
    const mine = applied(held({ me: { seat: 2, isOwner: false } }), stateEvent(6, { newOwnerSeat: 2 }));
    expect(mine.me).toMatchObject({ isOwner: true, canModerate: true });
  });

  it("closes the room even when an event was missed", () => {
    expect(applied(held(), stateEvent(60, { status: "closed" })).room).toMatchObject({ status: "closed", version: 60 });
  });
});

describe("seat", () => {
  const { lastSeenAt: _seen, ...kim } = seatRow(3, "Kim");

  it("puts a person in a team and keeps when it was last seen", () => {
    const seats = held().seats.map((s) => (s.seat === 3 ? { ...s, lastSeenAt: "then" } : s));
    const state = applied(held({ seats: [...seats] }), event("seat", 6, { action: "take", ...kim }));
    expect(state.seats[2]).toMatchObject({ displayName: "Kim", occupant: "member", lastSeenAt: "then" });
    expect(state.seats[2]).not.toHaveProperty("action");
  });

  it("asks a reader with no team whether a team just taken is theirs", () => {
    const take = event("seat", 6, { action: "take", ...kim });
    expect(applyEvent(held({ me: { seat: null } }), take, CONTEXT)).toMatchObject({ kind: "applied", read: true });
    expect(applyEvent(held(), take, CONTEXT)).toMatchObject({ kind: "applied", read: false });
  });

  it("takes the reader's team away and asks for a read", () => {
    const { lastSeenAt: _s, ...open } = seatRow(1);
    const result = applyEvent(held(), event("seat", 6, { action: "open", ...open }), CONTEXT);
    expect(result).toMatchObject({ kind: "applied", read: true, state: { me: { seat: null } } });
  });

  it("knows a removal from leaving, and from the owner opening their own team", () => {
    const { lastSeenAt: _s, ...open } = seatRow(1);
    const removedBy = (action: "open" | "leave", isOwner: boolean) => {
      const result = applyEvent(held({ me: { isOwner } }), event("seat", 6, { action, ...open }), CONTEXT);
      return result.kind === "applied" && result.state.me.removed === true;
    };
    expect(removedBy("open", false)).toBe(true);
    expect(removedBy("leave", false)).toBe(false);
    expect(removedBy("open", true)).toBe(false);
  });

  it("reads the room again for an edit in the lobby, and applies one in the draft", () => {
    const edit = event("seat", 6, { action: "edit", ...kim });
    expect(kindOf(held({ room: { status: "lobby" } }), edit)).toBe("read");
    expect(kindOf(held(), edit)).toBe("applied");
  });
});

describe("chat", () => {
  it("adds a line once and knows the reader's own", () => {
    const state = applied(held(), chatEvent(6, "a"));
    expect(state.chat).toHaveLength(1);
    expect(state.chat[0].own).toBe(false);
    const again = applied(state, chatEvent(7, "a"));
    expect(again.chat).toHaveLength(1);
    expect(again.room.version).toBe(7);
    expect(applied(state, chatEvent(7, "mine")).chat[1].own).toBe(true);
    expect(applied(state, chatEvent(7, "b", { senderKey: "key-jo" })).chat[1].own).toBe(true);
  });

  it("never takes a system line for the reader's own", () => {
    const state = applied(held(), chatEvent(6, "a", { name: null, senderKey: null }), { ...CONTEXT, myKey: null });
    expect(state.chat[0].own).toBe(false);
  });

  it("removes a line, and adds a sent one only once", () => {
    const state = applied(held(), chatEvent(6, "a"));
    expect(applied(state, event("chat_removed", 7, { messageId: "a" })).chat).toEqual([]);
    expect(addChatLine(state, state.chat[0])).toBe(state);
  });
});

describe("messages from the channel", () => {
  it("accepts only known events with a version", () => {
    expect(readEvent("pick", { v: 3 })?.event).toBe("pick");
    expect(readEvent("other", { v: 3 })).toBeNull();
    expect(readEvent("pick", { v: "3" })).toBeNull();
    expect(readEvent("pick", null)).toBeNull();
  });
});

describe("figures for the screens", () => {
  it("says who is on the clock and how long the reader waits", () => {
    const turn = roomTurn(held({ picks: [pickRow(1)] }));
    expect(turn.pickNo).toBe(2);
    expect(turn.seat?.displayName).toBe("Sam");
    // Pick 20 is the reader's next in a snake of ten.
    expect(turn.picksUntilMine).toBe(18);
    expect(roomTurn(held({ me: { seat: null } })).picksUntilMine).toBeNull();
    expect(roomTurn(held({ room: { status: "complete" } })).pickNo).toBeNull();
  });

  it("finds the latest pick by commit, not by number", () => {
    expect(latestPick([pickRow(1, { seq: 9 }), pickRow(2)])?.pickNo).toBe(1);
    expect(latestPick([])).toBeNull();
  });

  it("lists the teams a person may take", () => {
    expect(openTeams(held().seats).map((s) => s.seat)).toEqual([3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it("counts time by the server's clock", () => {
    const state = held({ room: { deadlineAt: "2027-01-05T18:00:10.000Z" } });
    const now = Date.parse("2027-01-05T18:00:00.000Z");
    expect(msLeftNow(state, 0, now)).toBe(10_000);
    expect(msLeftNow(state, 4000, now)).toBe(6000);
    expect(msLeftNow(held({ room: { status: "paused", pausedRemainingMs: 7 } }), 0, now)).toBe(7);
    expect(msLeftNow(held(), 0, now)).toBeNull();
  });
});
