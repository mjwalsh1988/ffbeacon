import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiResult, RoomApi } from "./room-api";
import type { ChannelHandlers } from "./room-channel";
import {
  NOW,
  POOL_SNAPSHOT,
  TOPIC,
  at,
  chatEvent,
  event,
  pickEvent,
  pickRow,
  seatRow,
  snapshot,
  stateEvent,
} from "./room-fixtures";
import { HEARTBEAT_MS, POLL_FINISHED_MS, POLL_MS, READ_SOON_MS, createRoomSession } from "./room-session";
import type { RoomSnapshot } from "./server/read-room";

type Answer = ApiResult<unknown>;
const refusal = (code: string, status = 503): Answer => ({ ok: false, code, message: code, status, room: null });
const ok = (data: unknown): Answer => ({ ok: true, data });

const page = { visibilityState: "visible" };
const pageEvents: Record<string, () => void> = {};
let online = true;

let room: () => Answer;
let answers: Record<string, () => Answer>;
let channel: { topic: string; handlers: ChannelHandlers; wake: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> }[];
const get = vi.fn();
const post = vi.fn();
const onEvent = vi.fn();
const onRead = vi.fn();
let session: ReturnType<typeof createRoomSession>;

const reads = () => get.mock.calls.filter(([path]) => path === undefined || path === "").length;
const posts = (path: string) => post.mock.calls.filter(([to]) => to === path).length;
const state = () => session.getView().state!;
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const serve = (next: RoomSnapshot) => {
  room = () => ok({ ...next, serverNow: new Date().toISOString() });
};

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  page.visibilityState = "visible";
  online = true;
  const listen = (name: string, fn: () => void) => {
    pageEvents[name] = fn;
  };
  vi.stubGlobal("document", Object.assign(page, { addEventListener: listen, removeEventListener: vi.fn() }));
  vi.stubGlobal("window", { addEventListener: listen, removeEventListener: vi.fn() });
  vi.stubGlobal("navigator", {
    get onLine() {
      return online;
    },
  });
  serve(snapshot());
  answers = {
    "/heartbeat": () => ok({ version: 5, muted: false }),
    "/tick": () => ok({ outcome: "busy", picksMade: 0, dueAt: null }),
  };
  get.mockReset().mockImplementation(async (path?: string) => (path === "/pool" ? ok(POOL_SNAPSHOT) : room()));
  post.mockReset().mockImplementation(async (path: string) => answers[path]?.() ?? ok({}));
  onEvent.mockReset();
  onRead.mockReset();
  channel = [];
  session = createRoomSession({ get, post } as unknown as RoomApi, { onEvent, onRead }, (topic, handlers) => {
    const made = { topic, handlers, wake: vi.fn(), close: vi.fn() };
    channel.push(made);
    return made;
  });
});

afterEach(() => {
  session.stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function open() {
  session.start();
  await wait(0);
  channel[0]?.handlers.onJoined();
  await wait(0);
}
const send = (...events: Parameters<ChannelHandlers["onEvent"]>[0][]) =>
  events.forEach((next) => channel[0].handlers.onEvent(next));

describe("opening a room", () => {
  it("reads the room, joins its channel, loads the players and reads again once joined", async () => {
    await open();
    expect(channel[0].topic).toBe(TOPIC);
    expect(reads()).toBe(2);
    expect(get).toHaveBeenCalledWith("/pool");
    expect(onRead.mock.calls[0][0]).toBeNull();
    expect(session.getView()).toMatchObject({ phase: "ready", connection: "live" });
    expect(session.getView().pool).not.toBeNull();
  });

  it("says a first read failed and leaves trying again to the reader", async () => {
    room = () => refusal("no_answer", 0);
    session.start();
    await wait(60_000);
    expect(session.getView().phase).toBe("failed");
    expect(reads()).toBe(1);
    serve(snapshot());
    session.retry();
    expect(session.getView().phase).toBe("loading");
    await wait(0);
    expect(session.getView().phase).toBe("ready");
  });

  it.each([
    ["room_closed", "closed"],
    ["signed_out", "signed_out"],
    ["suspended", "suspended"],
  ])("leaves on %s", async (code, phase) => {
    await open();
    room = () => refusal(code, 404);
    await session.readNow();
    expect(session.getView().phase).toBe(phase);
    expect(channel[0].close).toHaveBeenCalled();
    const before = get.mock.calls.length + post.mock.calls.length;
    await wait(120_000);
    expect(get.mock.calls.length + post.mock.calls.length).toBe(before);
  });

  it("does not load the players in the lobby or once the draft is over", async () => {
    serve(snapshot({ room: { status: "lobby" } }));
    await open();
    expect(get).not.toHaveBeenCalledWith("/pool");
  });

  it("keeps the room when the player list fails, and tries it again", async () => {
    get.mockImplementation(async (path?: string) => (path === "/pool" ? refusal("failed") : room()));
    await open();
    expect(session.getView()).toMatchObject({ phase: "ready", poolFailed: true });
    get.mockImplementation(async (path?: string) => (path === "/pool" ? ok(POOL_SNAPSHOT) : room()));
    await wait(10_000);
    expect(session.getView()).toMatchObject({ poolFailed: false });
    expect(session.getView().pool).not.toBeNull();
  });
});

describe("opening twice, as React does in development", () => {
  it("joins the channel once", async () => {
    session.start();
    session.stop();
    session.start();
    await wait(50);
    expect(channel).toHaveLength(1);
  });
});

describe("events", () => {
  it("applies one and tells it with the room before and after", async () => {
    await open();
    send(pickEvent(6, 1));
    expect(state().picks).toHaveLength(1);
    expect(onEvent).toHaveBeenCalledOnce();
    expect(onEvent.mock.calls[0][1].picks).toHaveLength(0);
    expect(onEvent.mock.calls[0][2].picks).toHaveLength(1);
  });

  it("keeps events that come before the first read and applies only the newer ones", async () => {
    let answer!: (value: Answer) => void;
    await open();
    get.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    void session.readNow();
    send(pickEvent(6, 1));
    answer(ok(snapshot({ room: { version: 5 } })));
    await wait(0);
    expect(state().room.version).toBe(6);
    expect(state().picks).toHaveLength(1);
  });

  it("reads the room for a gap, once, then applies what waited", async () => {
    await open();
    const before = reads();
    serve(snapshot({ room: { version: 7 }, picks: [pickRow(1), pickRow(2)] }));
    send(pickEvent(7, 2), pickEvent(8, 3));
    expect(state().room.version).toBe(5);
    await wait(READ_SOON_MS);
    expect(reads()).toBe(before + 1);
    expect(state().room.version).toBe(8);
    expect(state().picks).toHaveLength(3);
  });

  it("reads the room once for the two events of a lobby swap", async () => {
    serve(snapshot({ room: { status: "lobby" } }));
    await open();
    const before = reads();
    serve(snapshot({ room: { status: "lobby", version: 7 } }));
    const { lastSeenAt: _a, ...one } = seatRow(1, "Sam");
    const { lastSeenAt: _b, ...two } = seatRow(2, "Jo");
    send(event("seat", 6, { action: "edit", ...one }), event("seat", 7, { action: "edit", ...two }));
    await wait(5000);
    expect(reads()).toBe(before + 1);
    expect(onEvent).not.toHaveBeenCalled();
    expect(state().room.version).toBe(7);
  });

  it("does not go back when a slow read lands after a newer event", async () => {
    await open();
    let answer!: (value: Answer) => void;
    get.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    void session.readNow();
    send(pickEvent(6, 1), pickEvent(7, 2));
    answer(ok(snapshot({ room: { version: 6 }, picks: [pickRow(1)] })));
    await wait(0);
    expect(state().room.version).toBe(7);
    expect(state().picks).toHaveLength(2);
  });

  it("keeps catching up when the read it waited for was an older answer", async () => {
    await open();
    let answer!: (value: Answer) => void;
    get.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    void session.readNow();
    // Version 8 is missing, and 6 and 7 are not.
    send(pickEvent(9, 4), pickEvent(6, 1), pickEvent(7, 2));
    const before = reads();
    let slow!: (value: Answer) => void;
    answer(ok(snapshot({ room: { version: 6 }, picks: [pickRow(1)] })));
    get.mockImplementationOnce(() => new Promise((resolve) => (slow = resolve)));
    await wait(READ_SOON_MS + 2000);
    slow(ok(snapshot({ room: { version: 6 }, picks: [pickRow(1)] })));
    serve(snapshot({ room: { version: 9 }, picks: [1, 2, 3, 4].map((n) => pickRow(n)) }));
    await wait(5000);
    expect(reads()).toBeGreaterThan(before + 1);
    expect(state().room.version).toBe(9);
  });

  it("keeps the room as it closed, from an event or a read", async () => {
    await open();
    serve(snapshot({ room: { version: 6, status: "closed" } }));
    await session.readNow();
    expect(session.getView()).toMatchObject({ phase: "closed", state: { room: { status: "closed" } } });
  });

  it("leaves when the room closes", async () => {
    await open();
    send(stateEvent(6, { status: "closed" }));
    expect(session.getView().phase).toBe("closed");
    expect(onEvent).toHaveBeenCalledOnce();
  });
});

describe("staying up to date", () => {
  it("catches a missed event by the heartbeat, also in a hidden tab", async () => {
    await open();
    page.visibilityState = "hidden";
    const before = reads();
    answers["/heartbeat"] = () => ok({ version: 8, muted: true });
    serve(snapshot({ room: { version: 8 }, me: { muted: true } }));
    await wait(HEARTBEAT_MS + 50);
    expect(posts("/heartbeat")).toBe(1);
    expect(reads()).toBe(before + 1);
    expect(state().room.version).toBe(8);
    expect(state().me.muted).toBe(true);
  });

  it("polls while the channel is down and stops when it is back", async () => {
    await open();
    channel[0].handlers.onDown();
    expect(session.getView().connection).toBe("reconnecting");
    const before = reads();
    await wait(POLL_MS * 3);
    expect(reads()).toBe(before + 3);
    channel[0].handlers.onJoined();
    await wait(0);
    const after = reads();
    await wait(POLL_MS * 3);
    expect(reads()).toBe(after);
    expect(session.getView().connection).toBe("live");
  });

  it("keeps the last good room when reads fail, asks less often and says so", async () => {
    await open();
    channel[0].handlers.onDown();
    room = () => refusal("no_answer", 0);
    const before = reads();
    await wait(60_000);
    expect(state().seats).toHaveLength(10);
    expect(session.getView().connection).toBe("offline");
    expect(reads() - before).toBeLessThan(8);
    serve(snapshot());
    await wait(60_000);
    expect(session.getView().connection).toBe("reconnecting");
  });

  it("does not ask in a tight loop when a wanted read fails with the channel up", async () => {
    await open();
    room = () => refusal("failed");
    const before = reads();
    send(pickEvent(9, 5));
    await wait(10_000);
    expect(reads() - before).toBeLessThan(5);
  });

  it("polls for a visitor who may not listen, and joins once they may", async () => {
    serve(snapshot({ me: { channel: null, seat: null, isOwner: false } }));
    await open();
    expect(channel).toHaveLength(0);
    expect(session.getView().connection).toBe("polling");
    const before = reads();
    await wait(POLL_MS);
    expect(reads()).toBe(before + 1);
    serve(snapshot({ me: { seat: 3 } }));
    await wait(POLL_MS);
    expect(channel[0].topic).toBe(TOPIC);
  });

  it("polls once a minute after the draft is over", async () => {
    serve(snapshot({ room: { status: "complete", currentPickNo: null }, me: { channel: null, seat: null } }));
    await open();
    const before = reads();
    await wait(POLL_FINISHED_MS - 1000);
    expect(reads()).toBe(before);
    await wait(2000);
    expect(reads()).toBe(before + 1);
  });

  it("polls every 10 seconds while the chat of a finished draft is open", async () => {
    const done = { status: "complete" as const, currentPickNo: null, completedAt: at(-29 * 60_000) };
    serve(snapshot({ room: done, me: { channel: null, seat: null } }));
    await open();
    let before = reads();
    await wait(10_500);
    expect(reads()).toBe(before + 1);
    // Closed a minute later, so it goes back to once a minute.
    await wait(60_000);
    before = reads();
    await wait(POLL_FINISHED_MS - 11_000);
    expect(reads()).toBeLessThanOrEqual(before + 1);
    await wait(POLL_FINISHED_MS * 3);
    expect(reads()).toBeLessThanOrEqual(before + 5);
  });

  it("polls slowly in a hidden tab", async () => {
    await open();
    page.visibilityState = "hidden";
    channel[0].handlers.onDown();
    const before = reads();
    await wait(POLL_MS * 4);
    expect(reads()).toBe(before);
  });

  it("wakes the channel and reads when the tab comes back", async () => {
    await open();
    const before = reads();
    pageEvents.visibilitychange();
    await wait(0);
    expect(channel[0].wake).toHaveBeenCalled();
    expect(reads()).toBe(before + 1);
  });

  it("shows the notice when the member signs out", async () => {
    await open();
    channel[0].handlers.onSignedOut();
    expect(session.getView()).toMatchObject({ phase: "signed_out", state: null, view: null, pool: null });
  });
});

describe("the clock nudge", () => {
  const due = (ms: number) => serve(snapshot({ room: { deadlineAt: at(ms) } }));

  it("asks the server at zero, after a short random wait", async () => {
    due(5000);
    await open();
    await wait(5200);
    expect(posts("/tick")).toBe(0);
    await wait(100);
    expect(posts("/tick")).toBe(1);
  });

  it("goes by the server's clock when the device's is wrong", async () => {
    // The server is ten seconds ahead of this device.
    room = () => ok(snapshot({ room: { deadlineAt: at(15_000) }, serverNow: at(10_000) }));
    await open();
    await wait(5300);
    expect(posts("/tick")).toBe(1);
  });

  it("asks again every 2 to 3 seconds until a new deadline arrives", async () => {
    due(1000);
    await open();
    await wait(1250);
    await wait(2500);
    await wait(2500);
    expect(posts("/tick")).toBe(3);
    send(pickEvent(6, 1, { deadlineAt: at(120_000) }));
    await wait(20_000);
    expect(posts("/tick")).toBe(3);
  });

  it("waits ten seconds after being told to slow down", async () => {
    answers["/tick"] = () => refusal("rate_limited", 429);
    due(1000);
    await open();
    await wait(1250);
    await wait(9000);
    expect(posts("/tick")).toBe(1);
    await wait(1500);
    expect(posts("/tick")).toBe(2);
  });

  it("asks at once when a hidden tab comes back or the channel joins again", async () => {
    due(-5000);
    session.start();
    await wait(0);
    channel[0].handlers.onJoined();
    await wait(0);
    expect(posts("/tick")).toBe(1);
    pageEvents.visibilitychange();
    await wait(0);
    expect(posts("/tick")).toBe(2);
  });

  it("asks with computer picking off too, and from a watcher's page", async () => {
    serve(
      snapshot({ room: { deadlineAt: at(1000) }, settings: { cpuAutopick: false }, me: { seat: null, isOwner: false } }),
    );
    await open();
    await wait(1300);
    expect(posts("/tick")).toBe(1);
  });

  it("does not ask without a deadline or while paused", async () => {
    await open();
    await wait(20_000);
    serve(snapshot({ room: { version: 6, status: "paused", pausedRemainingMs: 0 } }));
    await session.readNow();
    await wait(20_000);
    expect(posts("/tick")).toBe(0);
  });
});

describe("reading after a nudge", () => {
  const picked = () => ok({ outcome: "waiting", picksMade: 1, dueAt: at(60_000) });
  /** Opens a room that is due, and answers how many reads the nudge caused. */
  const nudge = async (then: () => void) => {
    serve(snapshot({ room: { deadlineAt: at(1000) } }));
    await open();
    const before = reads();
    await wait(1260);
    expect(posts("/tick")).toBe(1);
    then();
    await wait(1700);
    return reads() - before;
  };

  it("does not read when the pick's event follows", async () => {
    answers["/tick"] = picked;
    expect(await nudge(() => send(pickEvent(6, 1, { deadlineAt: at(60_000) })))).toBe(0);
  });

  it("does not read when the event came before the answer", async () => {
    answers["/tick"] = () => {
      send(pickEvent(6, 1, { deadlineAt: at(60_000) }));
      return picked();
    };
    expect(await nudge(() => {})).toBe(0);
  });

  it("reads once when no event comes", async () => {
    answers["/tick"] = picked;
    expect(
      await nudge(() => serve(snapshot({ room: { version: 6, deadlineAt: at(60_000) }, picks: [pickRow(1)] }))),
    ).toBe(1);
    expect(state().room.version).toBe(6);
  });

  it("does not take the same time in another form for a change", async () => {
    serve(snapshot({ room: { deadlineAt: at(1000).replace("Z", "+00:00") } }));
    answers["/tick"] = () => ok({ outcome: "waiting", picksMade: 0, dueAt: at(1000) });
    await open();
    const before = reads();
    await wait(1260 + 1700);
    expect(posts("/tick")).toBeGreaterThan(0);
    expect(reads()).toBe(before);
  });

  it("nudges less often after five failures, and at once when the tab comes back", async () => {
    answers["/tick"] = () => refusal("no_answer", 0);
    serve(snapshot({ room: { deadlineAt: at(1000) } }));
    await open();
    await wait(1260 + 4 * 2500);
    expect(posts("/tick")).toBe(5);
    await wait(9000);
    expect(posts("/tick")).toBe(5);
    pageEvents.visibilitychange();
    await wait(0);
    expect(posts("/tick")).toBe(6);
  });
});

describe("the reader's own changes", () => {
  it("does not lose a change to a read that began before it was saved", async () => {
    await open();
    const release = session.holdView();
    session.editView((view) => ({ ...view, queue: ["a"] }));
    await session.readNow();
    expect(session.getView().view?.queue).toEqual(["a"]);
    release();
    await session.readNow();
    expect(session.getView().view?.queue).toEqual([]);
  });

  it("waits for the event of a change, and reads when it does not come", async () => {
    await open();
    const before = reads();
    let done = false;
    void session.caughtUp({ version: 6 }).then(() => (done = true));
    await wait(100);
    expect(done).toBe(false);
    send(chatEvent(6, "a"));
    await wait(100);
    expect(done).toBe(true);
    expect(reads()).toBe(before);

    serve(snapshot({ room: { version: 7 } }));
    void session.caughtUp({ version: 7 });
    await wait(2000);
    expect(reads()).toBe(before + 1);
  });
});
