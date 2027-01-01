import { describe, expect, it } from "vitest";
import {
  chatLinesForSnapshot,
  createClockWarnings,
  linesForEvent as allLinesForEvent,
  linesForSnapshot as allLinesForSnapshot,
  type AnnounceContext,
  type AnnounceRoom,
  type ClockReading,
  type SpokenLine,
} from "./announce-lines";
import { DEFAULT_ANNOUNCE_SETTINGS, type AnnounceSettings } from "./announce-settings";
import { pickTimerWords } from "./clock-words";
import { roomSummaryText, type RoomSummaryInput } from "./room-summary-text";
import type { RoomEvent, RoomEventPayloads, RoomPick, Seat } from "./types";

const TEAMS = 10;

// "clear" lines say nothing, so the wording tests leave them out.
const heard = (lines: SpokenLine[]) => lines.filter((l) => l.kind !== "clear");
const linesForEvent = (event: RoomEvent, ctx: AnnounceContext) => heard(allLinesForEvent(event, ctx));
const linesForSnapshot = (before: AnnounceRoom | null, after: AnnounceRoom) =>
  heard(allLinesForSnapshot(before, after));

function seat(n: number, name: string | null = null): Seat {
  return {
    seat: n,
    occupant: name ? "member" : "computer",
    displayName: name,
    teamName: `Team ${n}`,
    badge: null,
    cpuPlan: null,
    resolvedCpuPlan: null,
    autopick: false,
    lastSeenAt: null,
  };
}

// Seat 1 is Jo, seat 6 is the reader (Sam), the rest are computer teams.
const seats = Array.from({ length: TEAMS }, (_, i) =>
  seat(i + 1, i === 0 ? "Jo" : i === 5 ? "Sam" : null),
);

function player(pickNo: number, seatNo: number, extra: Partial<RoomPick> = {}): RoomPick {
  return {
    kind: "player",
    entryId: `p:${pickNo}`,
    playerId: String(pickNo),
    name: `Player ${pickNo}`,
    position: "RB",
    nflTeam: "LV",
    overallRank: pickNo,
    value: 100,
    pickNo,
    round: Math.ceil(pickNo / TEAMS),
    seat: seatNo,
    seq: pickNo,
    pickedAt: "2026-12-30T00:00:00Z",
    madeBy: "computer",
    changed: false,
    ...extra,
  } as RoomPick;
}

/** Picks 1 to count in a linear first round. */
const made = (count: number) => Array.from({ length: count }, (_, i) => player(i + 1, i + 1));

function context(extra: Partial<AnnounceContext> = {}): AnnounceContext {
  return {
    settings: DEFAULT_ANNOUNCE_SETTINGS,
    mySeat: 6,
    isOwner: false,
    seats,
    picks: made(1),
    teams: TEAMS,
    rounds: 12,
    draftOrder: "snake",
    pickTimerSeconds: 60,
    cpuAutopick: true,
    status: "live",
    previousStatus: "live",
    previousPicks: [],
    chatViewOpen: false,
    ...extra,
  };
}

const settings = (extra: Partial<AnnounceSettings>): AnnounceSettings => ({
  ...DEFAULT_ANNOUNCE_SETTINGS,
  ...extra,
});

function pickEvent(
  pickNo: number,
  nextPickNo: number | null = pickNo + 1,
  actorName: string | null = null,
): RoomEvent {
  return {
    event: "pick",
    payload: {
      v: 1,
      actorName,
      pickNo,
      seat: 1,
      entryId: `p:${pickNo}`,
      seq: pickNo,
      pickedAt: "2026-12-30T00:00:00Z",
      madeBy: "computer",
      nextPickNo,
      deadlineAt: null,
    },
  };
}

function chatMessage(
  messageId: string,
  name: string | null,
  text: string,
  senderKey: string | null = "jo-key",
  seatNo: number | null = 1,
) {
  return { messageId, seat: name ? seatNo : null, senderKey: name ? senderKey : null, name, badge: null, text, sentAt: "" };
}

function chatEvent(name: string | null, text: string, seatNo: number | null = 1, senderKey = "jo-key"): RoomEvent {
  return { event: "chat", payload: { v: 1, ...chatMessage("m1", name, text, senderKey, seatNo) } };
}

const stateEventWith = (extra: Partial<RoomEventPayloads["state"]>): RoomEvent => ({
  event: "state",
  payload: {
    v: 1,
    actorName: "Michael",
    automatic: false,
    newOwnerSeat: null,
    status: "live",
    deadlineAt: null,
    pausedRemainingMs: null,
    settings: {},
    ...extra,
  },
});
const stateEvent = stateEventWith({});

const removedEvent = (extra: Partial<RoomEventPayloads["pick_removed"]> = {}): RoomEvent => ({
  event: "pick_removed",
  payload: {
    v: 2,
    actorName: "Michael",
    action: "remove",
    pickNos: [6],
    currentPickNo: 6,
    deadlineAt: null,
    ...extra,
  },
});

const seatEvent = (n: number, extra: Partial<RoomEventPayloads["seat"]>): RoomEvent => ({
  event: "seat",
  payload: { v: 3, actorName: "Michael", action: "open", ...seat(n), ...extra },
});

const texts = (lines: SpokenLine[]) => lines.map((l) => `${l.channel}: ${l.text}`);

describe("pick lines", () => {
  it("reads a pick by team name and position", () => {
    expect(texts(linesForEvent(pickEvent(1), context()))).toEqual([
      "polite: Pick 1, Jo: Player 1, running back.",
    ]);
  });

  it("reads a rookie pick with its number", () => {
    const rookie = {
      ...made(1)[0],
      pickNo: 2,
      seat: 2,
      seq: 2,
      kind: "rookie_pick",
      entryId: "r:2027",
      classYear: 2027,
    } as RoomPick;
    const lines = linesForEvent(pickEvent(2), context({ picks: [...made(1), rookie] }));
    expect(lines[0].text).toBe("Pick 2, Team 2: 2027 rookie pick 1.01.");
  });

  it("joins You pick next to the line before the reader's pick", () => {
    const lines = linesForEvent(pickEvent(4), context({ picks: made(4) }));
    expect(lines.map((l) => l.text)).toEqual(["Pick 4, Team 4: Player 4, running back. You pick next."]);
  });

  it("follows the Read picks aloud setting", () => {
    const early = (picks: AnnounceSettings["picks"]) =>
      linesForEvent(pickEvent(1), context({ settings: settings({ picks }) })).map((l) => l.text);
    expect(early("all")).toHaveLength(1);
    expect(early("before_mine")).toEqual([]);
    expect(early("off")).toEqual([]);

    const near = linesForEvent(
      pickEvent(2),
      context({ picks: made(2), settings: settings({ picks: "before_mine" }) }),
    );
    expect(near.map((l) => l.text)).toEqual(["Pick 2, Team 2: Player 2, running back."]);

    const off = linesForEvent(
      pickEvent(4),
      context({ picks: made(4), settings: settings({ picks: "off" }) }),
    );
    expect(off.map((l) => l.text)).toEqual(["You pick next."]);
  });

  it("gives a watcher no lines when only picks near their turn are wanted", () => {
    const ctx = context({ mySeat: null, settings: settings({ picks: "before_mine" }) });
    expect(linesForEvent(pickEvent(1), ctx)).toEqual([]);
  });

  it("reads the owner's pick for a team as a pick, under the picks setting", () => {
    const picks = [...made(2), player(3, 3, { madeBy: "owner" })];
    const event = pickEvent(3, 4, "Michael");
    const [line] = linesForEvent(event, context({ picks }));
    expect(line).toMatchObject({ kind: "pick", text: "Michael picked Player 3 for Team 3." });
    expect(line.pick?.count).toBe(1);
    expect(linesForEvent(event, context({ picks, settings: settings({ picks: "off" }) }))).toEqual([]);
    expect(linesForEvent(pickEvent(3), context({ picks }))[0].text).toBe(
      "The room owner picked Player 3 for Team 3.",
    );
  });

  it("says the owner's pick only in the turn message when the owner picks again", () => {
    const picks = [...made(3), player(4, 4, { madeBy: "owner" })];
    const ctx = context({ picks, mySeat: 1, isOwner: true, cpuAutopick: false });
    expect(linesForEvent(pickEvent(4, 5, "Michael"), ctx).map((l) => l.text)).toEqual([
      "Team 5 is on the clock. You pick for them. Pick 5. Last pick: Player 4, running back, to Team 4.",
    ]);
  });

  it("tells the reader about a pick the owner made for them, even with picks off", () => {
    const picks = [...made(5), player(6, 6, { madeBy: "owner" })];
    const ctx = context({ picks, settings: settings({ picks: "off" }) });
    expect(texts(linesForEvent(pickEvent(6, 7, "Michael"), ctx))).toEqual([
      "polite: Michael picked Player 6 for you.",
    ]);
  });

  it("confirms the reader's own pick when they are up again at once, with picks off", () => {
    const picks = [...made(9), player(10, 10, { madeBy: "member" })];
    const ctx = context({ picks, mySeat: 10, settings: settings({ picks: "off" }) });
    expect(linesForEvent(pickEvent(10), ctx).map((l) => l.text)).toEqual([
      "You drafted Player 10. You are on the clock. Pick 11. 1 minute.",
    ]);
  });

  it("does not double the period after a name that ends with one", () => {
    const name = "Marvin Harrison Jr.";
    const picks = [...made(5), player(6, 6, { madeBy: "member", name })];
    expect(linesForEvent(pickEvent(6), context({ picks }))[0].text).toBe(
      "You drafted Marvin Harrison Jr. You pick again in 8 picks.",
    );
  });

  it("confirms the reader's own pick and counts to the next one", () => {
    const picks = [...made(5), player(6, 6, { madeBy: "member" })];
    expect(texts(linesForEvent(pickEvent(6), context({ picks })))).toEqual([
      "polite: You drafted Player 6. You pick again in 8 picks.",
    ]);
    expect(linesForEvent(pickEvent(6), context({ picks, rounds: 1 }))[0].text).toBe(
      "You drafted Player 6. That was your last pick.",
    );
  });

  it("says when time ran out on the reader, even with picks off", () => {
    const picks = [...made(5), player(6, 6, { madeBy: "timer" })];
    const lines = linesForEvent(pickEvent(6), context({ picks, settings: settings({ picks: "off" }) }));
    expect(texts(lines)).toEqual(["assertive: Time ran out. Player 6 was drafted for you."]);
  });

  it("adds the third round reversal line after round 2", () => {
    const picks = made(20);
    const lines = linesForEvent(pickEvent(20), context({ picks, draftOrder: "snake_3rr" }));
    expect(lines.map((l) => l.text)).toContain(
      "Round 3, third round reversal: Team 10 picks first.",
    );
    // Pick 20 was removed and filled again while round 4 was on.
    const refilled = linesForEvent(pickEvent(20, 35), context({ picks: made(34), draftOrder: "snake_3rr" }));
    expect(refilled.some((l) => l.text.startsWith("Round 3"))).toBe(false);
    const plain = linesForEvent(pickEvent(20), context({ picks }));
    expect(plain.some((l) => l.text.startsWith("Round 3"))).toBe(false);
  });

  it("says the draft is finished once per key", () => {
    const lines = linesForEvent(pickEvent(120, null), context({ picks: [player(120, 1)] }));
    expect(lines.at(-1)).toMatchObject({
      text: "The draft is finished. Results are ready.",
      once: "finished",
    });
    const state = linesForEvent(stateEvent, context({ status: "complete" }));
    expect(state).toEqual([lines.at(-1)]);
  });
});

describe("turn messages", () => {
  it("says the last pick itself, with no pick line for it", () => {
    const lines = linesForEvent(pickEvent(5), context({ picks: made(5) }));
    expect(texts(lines)).toEqual([
      "assertive: You are on the clock. Pick 6. 1 minute. Last pick: Player 5, running back, to Team 5.",
    ]);
    expect(lines[0].kind).toBe("turn");
  });

  it("leaves out the last pick when picks are off, and says when there is no timer", () => {
    const lines = linesForEvent(
      pickEvent(5),
      context({ picks: made(5), settings: settings({ picks: "off" }), pickTimerSeconds: null }),
    );
    expect(lines.map((l) => l.text)).toEqual(["You are on the clock. Pick 6. No time limit."]);
  });

  it("tells the owner to pick for an empty team that waits", () => {
    const ctx = context({ picks: made(3), isOwner: true, cpuAutopick: false, mySeat: 1 });
    expect(texts(linesForEvent(pickEvent(3), ctx))).toEqual([
      "assertive: Team 4 is on the clock. You pick for them. Pick 4. Last pick: Player 3, running back, to Team 3.",
    ]);
    const notOwner = linesForEvent(pickEvent(3), { ...ctx, isOwner: false });
    expect(notOwner[0].text).toBe("Pick 3, Team 3: Player 3, running back.");
  });

  it.each([
    [6, "The draft has started. You are team 6. Pick 1, Jo."],
    [1, "The draft has started. You are on the clock. Pick 1. 1 minute."],
    [null, "The draft has started. You are watching. Pick 1, Jo."],
  ])("announces the start for seat %s", (mySeat, text) => {
    const ctx = context({ mySeat, picks: [], previousStatus: "lobby" });
    expect(texts(linesForEvent(stateEvent, ctx))).toEqual([`assertive: ${text}`]);
  });

  it("repeats the turn on resume and after a removed pick", () => {
    const ctx = context({ picks: made(5), previousStatus: "paused" });
    const [on, turn] = linesForEvent(stateEvent, ctx);
    expect(on.text).toBe("The draft is on again.");
    expect(turn.text).toMatch(/^You are on the clock\. Pick 6\. 1 minute\./);
    const late = linesForEvent(stateEvent, { ...ctx, msLeft: 12000 });
    expect(late[1].text).toMatch(/^You are on the clock\. Pick 6\. 12 seconds left\./);

    const live = linesForEvent(removedEvent(), context({ picks: made(5) }));
    expect(live.map((l) => l.kind)).toEqual(["notice", "turn"]);
    const paused = linesForEvent(removedEvent(), context({ picks: made(5), status: "paused" }));
    expect(texts(paused)).toEqual(["polite: Michael removed pick 6."]);
  });

  it("says the reader was removed, and nothing when they left their team", () => {
    expect(texts(linesForEvent(seatEvent(6, {}), context()))).toEqual([
      "assertive: The room owner removed you from this room.",
    ]);
    expect(texts(linesForEvent(seatEvent(6, {}), context({ isOwner: true })))).toEqual([
      "assertive: You opened your team. You are watching now.",
    ]);
    const left = seatEvent(6, { action: "leave", actorName: "Sam" });
    expect(linesForEvent(left, context({ status: "lobby", previousStatus: "lobby" }))).toEqual([]);
    expect(linesForEvent(left, context({ picks: made(5) }))).toEqual([]);
  });

  it("gives the owner the turn when the person on the clock leaves", () => {
    const ctx = context({ picks: made(3), mySeat: 1, isOwner: true, cpuAutopick: false });
    const left = seatEvent(4, { action: "leave", actorName: "Kim" });
    expect(linesForEvent(left, ctx)[0].text).toMatch(/^Team 4 is on the clock\. You pick for them\./);
    expect(linesForEvent(left, { ...ctx, isOwner: false })).toEqual([]);
  });
});

describe("the owner's action lines", () => {
  // Every one is heard with chat and picks off.
  const quiet = { settings: settings({ chat: "off", picks: "off" }) };

  it.each<[string, RoomEvent, Partial<AnnounceContext>]>([
    ["polite: Michael paused the draft.", stateEventWith({ status: "paused" }), { status: "paused" }],
    [
      "polite: The room owner paused the draft.",
      stateEventWith({ status: "paused", actorName: null }),
      { status: "paused" },
    ],
    [
      "polite: The draft is paused.",
      stateEventWith({ status: "paused", actorName: null, automatic: true }),
      { status: "paused" },
    ],
    ["polite: The draft is on again.", stateEvent, { previousStatus: "paused" }],
    ["assertive: Michael closed the room.", stateEventWith({ status: "closed" }), { status: "closed" }],
    ["polite: Michael set the clock to 1 minute.", stateEventWith({ settings: { pickTimerSeconds: 60 } }), {}],
    ["polite: Michael turned the clock off.", stateEventWith({ settings: { pickTimerSeconds: null } }), {}],
    ["polite: Jo is now the room owner.", stateEventWith({ newOwnerSeat: 1 }), {}],
    ["polite: You are now the room owner.", stateEventWith({ newOwnerSeat: 6 }), { isOwner: true }],
    ["polite: Michael removed pick 6.", removedEvent({ action: "undo" }), { status: "paused" }],
    [
      "polite: Michael went back to pick 4.",
      removedEvent({ action: "rewind", pickNos: [6, 5, 4], currentPickNo: 4 }),
      {},
    ],
    ["polite: Michael turned on autopick for Jo.", seatEvent(1, { action: "autopick", autopick: true }), {}],
    ["polite: Michael turned off autopick for you.", seatEvent(6, { action: "autopick" }), {}],
  ])("%s", (text, event, extra) => {
    expect(texts(linesForEvent(event, context({ ...quiet, ...extra })))).toEqual([text]);
  });

  it("names both players of a changed pick", () => {
    const event: RoomEvent = {
      event: "pick_changed",
      payload: {
        v: 4,
        actorName: "Michael",
        pickNo: 2,
        oldEntryId: "p:2",
        newEntryId: "p:99",
        seq: 9,
        pickedAt: "",
        madeBy: "owner",
      },
    };
    const picks = [player(1, 1), player(2, 2, { name: "Player 99" })];
    const lines = linesForEvent(event, context({ ...quiet, picks, previousPicks: made(2) }));
    expect(texts(lines)).toEqual(["polite: Michael changed pick 2 from Player 2 to Player 99."]);
  });

  it("stays quiet when autopick changes by itself or a seat is edited", () => {
    expect(linesForEvent(seatEvent(1, { action: "auto", autopick: true }), context())).toEqual([]);
    expect(linesForEvent(seatEvent(1, { action: "edit" }), context())).toEqual([]);
  });

  it("gives a new owner the empty team that is waiting", () => {
    const ctx = context({ picks: made(3), isOwner: true, cpuAutopick: false });
    expect(linesForEvent(stateEventWith({ newOwnerSeat: 6 }), ctx).map((l) => l.kind)).toEqual(["notice", "turn"]);
  });
});

describe("state reads", () => {
  const room = (count: number, extra: Partial<AnnounceContext> = {}): AnnounceRoom =>
    context({ picks: made(count), ...extra });
  const catchUp = (before: AnnounceRoom | null, after: AnnounceRoom) => texts(linesForSnapshot(before, after));

  it("says nothing when nothing changed", () => {
    expect(allLinesForSnapshot(room(5), room(5, { msLeft: 20000 }))).toEqual([]);
  });

  it("says the reader's turn after a gap, with the time really left", () => {
    expect(catchUp(room(2), room(5, { msLeft: 20000 }))).toEqual([
      "assertive: You are on the clock. Pick 6. 20 seconds left. Last pick: Player 5, running back, to Team 5.",
    ]);
  });

  it("sums up several picks in one line, and reads a single one in full", () => {
    expect(catchUp(room(1), room(3))).toEqual([
      "polite: 2 picks made. Latest, pick 3, Team 3: Player 3, running back.",
    ]);
    expect(catchUp(room(1), room(4))).toEqual([
      "polite: 3 picks made. Latest, pick 4, Team 4: Player 4, running back. You pick next.",
    ]);
    expect(catchUp(room(1), room(2))).toEqual(["polite: Pick 2, Team 2: Player 2, running back."]);
    const off = { settings: settings({ picks: "off" }) };
    expect(catchUp(room(1, off), room(3, off))).toEqual([]);
    expect(catchUp(room(1, off), room(4, off))).toEqual(["polite: You pick next."]);
  });

  it("says a pause, a resume and a closed room", () => {
    const paused = { status: "paused" } as const;
    expect(catchUp(room(5), room(5, paused))).toEqual(["polite: The draft is paused."]);
    expect(catchUp(room(5, paused), room(5))).toEqual([
      "polite: The draft is on again.",
      "assertive: You are on the clock. Pick 6. 1 minute. Last pick: Player 5, running back, to Team 5.",
    ]);
    expect(catchUp(room(5), room(5, { status: "closed" }))).toEqual(["assertive: The room is closed."]);
  });

  it("says the start and the finish", () => {
    expect(catchUp(room(0, { status: "lobby" }), room(0))).toEqual([
      "assertive: The draft has started. You are team 6. Pick 1, Jo.",
    ]);
    expect(catchUp(room(118), room(120, { status: "complete" })).at(-1)).toBe(
      "polite: The draft is finished. Results are ready.",
    );
  });

  it("tells the reader what happened to their own team", () => {
    const own = (madeBy: RoomPick["madeBy"], count = 7) =>
      room(0, { picks: made(count).map((p) => (p.seat === 6 ? { ...p, madeBy } : p)) });
    expect(catchUp(room(5), own("timer", 6))).toEqual([
      "assertive: Time ran out. Player 6 was drafted for you.",
    ]);
    expect(catchUp(room(5), own("member", 6))).toEqual([
      "polite: You drafted Player 6. You pick again in 8 picks.",
    ]);
    expect(catchUp(room(5), own("computer"))).toEqual([
      "polite: Player 6 was drafted for you.",
      "polite: Pick 7, Team 7: Player 7, running back.",
    ]);
    expect(catchUp(room(5), room(5, { mySeat: null }))).toEqual([
      "assertive: You no longer have a team. You are watching now.",
    ]);
  });

  it("says when picks were taken back or changed", () => {
    expect(catchUp(room(5), room(3))).toEqual(["polite: The draft went back to pick 4."]);
    expect(catchUp(room(4), room(3))).toEqual(["polite: Pick 4 was removed."]);
    const picks = [player(1, 1), player(2, 2, { seq: 40, name: "Player 99" }), player(3, 3)];
    expect(catchUp(room(3), room(3, { picks }))).toEqual(["polite: Pick 2 is now Player 99, to Team 2."]);
  });

  it("gives a new owner the empty team that is waiting", () => {
    const wait = { cpuAutopick: false };
    expect(catchUp(room(3, wait), room(3, { ...wait, isOwner: true }))).toEqual([
      "polite: You are now the room owner.",
      "assertive: Team 4 is on the clock. You pick for them. Pick 4. Last pick: Player 3, running back, to Team 3.",
    ]);
  });

  it("says only a turn that is already the reader's on the first read", () => {
    expect(catchUp(null, room(3))).toEqual([]);
    expect(catchUp(null, room(5))[0]).toMatch(/^assertive: You are on the clock\. Pick 6\./);
  });
});

describe("chat and system lines", () => {
  const spoken = (chat: AnnounceSettings["chat"], chatViewOpen: boolean) =>
    linesForEvent(chatEvent("Jo", "nice pick"), context({ settings: settings({ chat }), chatViewOpen }))
      .length;

  it("follows the Read chat aloud setting", () => {
    expect(spoken("all", true)).toBe(1);
    expect(spoken("when_closed", false)).toBe(1);
    expect(spoken("when_closed", true)).toBe(0);
    expect(spoken("off", false)).toBe(0);
    expect(linesForEvent(chatEvent("Jo", "nice pick"), context())[0]).toEqual({
      channel: "polite",
      kind: "chat",
      text: "Jo: nice pick",
      once: "chat:m1",
      chat: { items: [{ messageId: "m1", senderKey: "jo-key" }] },
    });
  });

  it("knows the reader's own message by sender key or id, never by seat", () => {
    const sam = context({ myKey: "sam-key" });
    expect(linesForEvent(chatEvent("Sam", "hi", 6, "sam-key"), sam)).toEqual([]);
    // Someone who wrote from the reader's seat before the reader took it.
    expect(linesForEvent(chatEvent("Jo", "hi", 6), sam)).toHaveLength(1);
    const watcher = context({ mySeat: null, ownMessageIds: new Set(["m1"]) });
    expect(linesForEvent(chatEvent("Kim", "hi", null), watcher)).toEqual([]);
  });

  it("does not read a muted member", () => {
    expect(linesForEvent(chatEvent("Jo", "hi"), context({ mutedKeys: new Set(["jo-key"]) }))).toEqual([]);
  });

  it("reads what a state read found, and nothing on the first read", () => {
    const held = [chatMessage("m1", "Jo", "old")];
    const read = [...held, chatMessage("m2", "Jo", "new"), chatMessage("m3", null, "Paused.")];
    expect(chatLinesForSnapshot(null, read, context())).toEqual([]);
    expect(chatLinesForSnapshot(held, read, context())).toMatchObject([{ text: "Jo: new", once: "chat:m2" }]);
    expect(chatLinesForSnapshot(read, read, context())).toEqual([]);
    const muted = context({ mutedKeys: new Set(["jo-key"]) });
    expect(chatLinesForSnapshot(held, read, muted)).toEqual([]);
    const off = context({ settings: settings({ chat: "off" }) });
    expect(chatLinesForSnapshot(held, read, off)).toEqual([]);
  });

  it.each([
    "Michael paused the draft.",
    "The draft is on again.",
    "Michael closed the room.",
    "Pick 18: Team 7 drafted Ashton Jeanty.",
  ])("never speaks the system line %s", (text) => {
    expect(linesForEvent(chatEvent(null, text), context())).toEqual([]);
  });
});

describe("clock warnings", () => {
  const reading = (msLeft: number, extra: Partial<ClockReading> = {}): ClockReading => ({
    pickNo: 6,
    msLeft,
    pickTimerSeconds: 60,
    myTurn: true,
    status: "live",
    settings: DEFAULT_ANNOUNCE_SETTINGS,
    ...extra,
  });
  const warn = (previousMsLeft: number | null, msLeft: number, extra: Partial<ClockReading> = {}) => {
    const next = createClockWarnings();
    if (previousMsLeft !== null) next(reading(previousMsLeft, extra));
    return next(reading(msLeft, extra))?.text ?? null;
  };
  /** The different keys given out over a run of readings. */
  const keys = (readings: ClockReading[]) => {
    const next = createClockWarnings();
    return [...new Set(readings.flatMap((r) => next(r)?.once ?? []))];
  };

  it("gives one key per pick when the clock jumps back or the draft is paused near the mark", () => {
    expect(keys([30500, 29800, 30300, 29900].map((ms) => reading(ms)))).toHaveLength(1);
    const paused = reading(30100, { status: "paused" });
    expect(keys([reading(30500), reading(29900), paused, reading(30100), reading(29500)])).toHaveLength(1);
  });

  it("warns again when the pick gets its time back", () => {
    expect(keys([30500, 29500, 60000, 30500, 29500].map((ms) => reading(ms)))).toHaveLength(2);
    // Pick 6 was made, then undone.
    const undone = [reading(30500), reading(29500), reading(60000, { pickNo: 7, myTurn: false })];
    expect(keys([...undone, reading(30500), reading(29500)])).toHaveLength(2);
  });

  it("marks a warning as a clock line, so it can be cleared", () => {
    const next = createClockWarnings();
    next(reading(10500));
    expect(next(reading(9500))).toMatchObject({ kind: "clock", channel: "assertive" });
  });

  it("warns at 30 and 10 seconds on the reader's turn", () => {
    expect(warn(30500, 29500)).toBe("30 seconds left.");
    expect(warn(10200, 9800)).toBe("10 seconds left.");
    expect(warn(29500, 28500)).toBeNull();
    expect(warn(45000, 5000)).toBe("10 seconds left.");
    expect(warn(null, 9000)).toBeNull();
  });

  it("stays quiet when it should", () => {
    expect(warn(30500, 29500, { myTurn: false })).toBeNull();
    expect(warn(30500, 29500, { status: "paused" })).toBeNull();
    expect(warn(30500, 29500, { settings: settings({ clock: false }) })).toBeNull();
    expect(warn(30500, 29500, { pickTimerSeconds: 30 })).toBeNull();
    expect(warn(10500, 9500, { pickTimerSeconds: 30 })).toBe("10 seconds left.");
  });
});

it("puts a time per pick in words", () => {
  expect([null, 30, 60, 90, 120, 300].map(pickTimerWords)).toEqual([
    "No timer",
    "30 seconds",
    "1 minute",
    "90 seconds",
    "2 minutes",
    "5 minutes",
  ]);
});

describe("Read the room", () => {
  const input: RoomSummaryInput = {
    status: "live",
    mySeat: 6,
    msLeft: 42000,
    pickTimerSeconds: 60,
    teams: TEAMS,
    rounds: 12,
    draftOrder: "snake",
    seats,
    picks: made(5),
  };

  it("reads who, time, the last three picks and the next pick", () => {
    expect(roomSummaryText(input)).toBe(
      "You are on the clock, pick 6, round 1. 42 seconds left. Last three picks: 5, Player 5 to Team 5. " +
        "4, Player 4 to Team 4. 3, Player 3 to Team 3. Your next pick is 15, in 9 picks.",
    );
  });

  it("says when the time left is not known", () => {
    expect(roomSummaryText({ ...input, msLeft: null })).toContain("round 1. The time left is not known.");
  });

  it("covers the variants", () => {
    const empty = { ...input, picks: [], pickTimerSeconds: null, msLeft: null, mySeat: null } as const;
    expect(roomSummaryText(empty)).toBe(
      "Jo is on the clock, pick 1, round 1. No timer. No picks yet. You are watching.",
    );
    expect(roomSummaryText({ ...input, status: "paused" })).toContain("The draft is paused.");
    expect(roomSummaryText({ ...input, rounds: 1, picks: made(6) })).toContain(
      "You have no picks left.",
    );
  });
});

describe("zero seconds and autopick (MD-T091)", () => {
  const onAutopick = seats.map((s) => (s.seat === 6 ? { ...s, autopick: true } : s));

  it("never says zero seconds in a turn message or the room summary", () => {
    const turn = linesForEvent(pickEvent(5), context({ picks: made(5), msLeft: 0 }))[0];
    expect(turn.text).toMatch(/^You are on the clock\. Pick 6\. Last pick:/);
    const summary = roomSummaryText({
      status: "live",
      mySeat: 6,
      msLeft: 0,
      pickTimerSeconds: 60,
      teams: TEAMS,
      rounds: 12,
      draftOrder: "snake",
      seats,
      picks: made(5),
    });
    expect(summary).toContain("The time has run out.");
    expect(summary).not.toContain("0 seconds");
  });

  it("does not call the reader to the clock while the computer picks for them", () => {
    const ctx = context({ picks: made(5), seats: onAutopick, msLeft: 0 });
    expect(linesForEvent(pickEvent(5), ctx).map((l) => l.kind)).not.toContain("turn");
    expect(linesForSnapshot(null, ctx)).toEqual([]);
  });

  it("gives the turn back when autopick goes off on the reader's pick", () => {
    const off: RoomEvent = {
      event: "seat",
      payload: { v: 3, actorName: "Sam", action: "autopick", ...seats[5] },
    };
    expect(linesForEvent(off, context({ picks: made(5) })).map((l) => l.text)).toEqual([
      "You turned off autopick.",
      "You are on the clock. Pick 6. 1 minute. Last pick: Player 5, running back, to Team 5.",
    ]);
  });
});

describe("the reader's own actions (MD-T091)", () => {
  const owner = { isOwner: true, picks: made(3) };

  it("says You, never the reader's own name", () => {
    const auto: RoomEvent = {
      event: "seat",
      payload: { v: 3, actorName: "Sam", action: "autopick", ...onSeat(6) },
    };
    expect(linesForEvent(auto, context(owner)).map((l) => l.text)).toEqual(["You turned on autopick."]);
    expect(
      linesForEvent(stateEventWith({ status: "paused", actorName: "Sam" }), context({ ...owner, status: "paused" })).map(
        (l) => l.text,
      ),
    ).toEqual(["You paused the draft."]);
    expect(
      linesForEvent(stateEventWith({ status: "closed", actorName: "Sam" }), context({ ...owner, status: "closed" })).map(
        (l) => l.text,
      ),
    ).toEqual(["You closed the room."]);
  });
});

function onSeat(n: number): Seat {
  return { ...seats[n - 1], autopick: true };
}

describe("more about a pick", () => {
  const LINEUP = { QB: 0, RB: 1, WR: 0, TE: 0, FLEX: 0, SUPER_FLEX: 0, K: 0, DEF: 0 };
  /** The reader, seat 6, takes a player ranked 1st with pick 46. */
  const late = () => {
    const before = Array.from({ length: 45 }, (_, i) =>
      player(i + 1, ((i + 1) % 5) + 1, { overallRank: i + 2, position: i % 2 ? "RB" : "WR" } as Partial<RoomPick>),
    );
    return [...before, player(46, 6, { overallRank: 1, madeBy: "member", position: "WR" } as Partial<RoomPick>)];
  };
  const text = (over: Partial<AnnounceContext>, next = 47) =>
    linesForEvent(pickEvent(46, next), context({ picks: late(), ...over })).map((line) => line.text);

  it("adds a steal to the one line for the reader's pick, never a second line", () => {
    const lines = text({ adp: new Map() });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^You drafted Player 46\. Robbery\. Ranked 1st\. 45 ranked players went before him\. You pick again in /);
  });

  it("says nothing of it with no pool or celebrations off, or for a timer pick", () => {
    expect(text({ adp: null })[0]).not.toContain("Ranked");
    const timed = late().map((pick) => (pick.pickNo === 46 ? { ...pick, madeBy: "timer" as const } : pick));
    expect(text({ adp: new Map(), picks: timed })[0]).toBe("Time ran out. Player 46 was drafted for you.");
  });

  it("adds one word for another person's steal, in the same line, and none for a computer's", () => {
    const by = (over: Partial<RoomPick>, adp: AnnounceContext["adp"] = new Map()) =>
      text({ adp, picks: late().map((pick) => (pick.pickNo === 46 ? ({ ...pick, seat: 1, ...over } as RoomPick) : pick)) });
    const lines = by({});
    expect(lines).toHaveLength(1);
    expect(lines[0].match(/ Steal\./g)).toHaveLength(1);
    expect(by({ madeBy: "computer" }).join()).not.toContain("Steal");
    expect(by({ madeBy: "timer" }).join()).not.toContain("Steal");
    expect(by({}, null).join()).not.toContain("Steal");
  });

  it("says the facts of the reader's own pick after a state read too, once", () => {
    // Seat 10 has picks 10 and 11, so the turn message alone names the pick.
    const before = context({ mySeat: 10, picks: made(9), lineup: LINEUP });
    const after = context({ mySeat: 10, picks: [...made(9), player(10, 10, { madeBy: "member" })], lineup: LINEUP });
    const lines = linesForSnapshot(before, after).map((line) => line.text);
    expect(lines.join(" ").match(/Your starting lineup is full\./g)).toHaveLength(1);
    expect(linesForSnapshot(after, after)).toEqual([]);
  });

  it("says once when the lineup is full", () => {
    const back = (pickNo: number) => player(pickNo, 6, { madeBy: "member" });
    const one = linesForEvent(pickEvent(6), context({ picks: [...made(5), back(6)], lineup: LINEUP }));
    expect(one[0].text).toContain("You drafted Player 6. Your starting lineup is full. You pick again");
    const two = linesForEvent(pickEvent(15), context({ picks: [...made(5), back(6), back(15)], lineup: LINEUP }));
    expect(two[0].text).not.toContain("lineup is full");
  });

  it("says a run as it starts, after the pick, and not on the reader's turn", () => {
    const at = (count: number) =>
      linesForEvent(pickEvent(count), context({ picks: made(count), lineup: LINEUP, mySeat: 9 })).map((line) => [line.kind, line.text]);
    expect(at(6)).not.toContainEqual(expect.arrayContaining(["news"]));
    const first = linesForEvent(pickEvent(5), context({ picks: made(5), lineup: LINEUP, mySeat: 9 }));
    expect(first.at(-1)).toMatchObject({ kind: "news", text: "Run on running backs: 5 of the last 8." });
    const mine = linesForEvent(pickEvent(5), context({ picks: made(5), lineup: LINEUP, mySeat: 6 }));
    expect(mine.map((line) => line.text).join(" ")).not.toContain("Run on");
    const off = linesForEvent(pickEvent(5), context({ picks: made(5), lineup: LINEUP, mySeat: 9, settings: settings({ picks: "off" }) }));
    expect(off.map((line) => line.text).join(" ")).not.toContain("Run on");
  });
});
