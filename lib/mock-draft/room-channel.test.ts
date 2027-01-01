import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openRoomChannel } from "./room-channel";
import { TOPIC, pickEvent } from "./room-fixtures";

type Status = (status: string) => void;
interface FakeChannel {
  topic: string;
  options: unknown;
  events: Record<string, (message: { payload?: unknown }) => void>;
  status: Status;
}

let made: FakeChannel[];
let order: string[];
let auth: (event: string, session: { user: { id: string } } | null) => void;
const removeChannel = vi.fn();
const setAuth = vi.fn();
const unsubscribe = vi.fn();

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: {
      onAuthStateChange: (fn: typeof auth) => {
        auth = fn;
        return { data: { subscription: { unsubscribe } } };
      },
    },
    realtime: { setAuth },
    removeChannel,
    channel: (topic: string, options: unknown) => {
      order.push("channel");
      const channel: FakeChannel = { topic, options, events: {}, status: () => {} };
      made.push(channel);
      // Only what a room may use. There is no track here, so using it would throw.
      const api = {
        on: (kind: string, { event }: { event: string }, fn: FakeChannel["events"][string]) => {
          expect(kind).toBe("broadcast");
          channel.events[event] = fn;
          return api;
        },
        subscribe: (fn: Status) => {
          channel.status = fn;
          return api;
        },
      };
      return api;
    },
  }),
}));

const handlers = { onEvent: vi.fn(), onJoined: vi.fn(), onDown: vi.fn(), onSignedOut: vi.fn() };
let room: ReturnType<typeof openRoomChannel>;
const wait = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

beforeEach(async () => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  made = [];
  order = [];
  setAuth.mockImplementation(async () => void order.push("setAuth"));
  removeChannel.mockResolvedValue("ok");
  room = openRoomChannel(TOPIC, handlers);
  await wait();
  await vi.dynamicImportSettled();
  await wait();
});
afterEach(async () => {
  room.close();
  await wait();
  vi.useRealTimers();
});

describe("the live channel", () => {
  it("is private, has no presence, and joins with the member's own token", () => {
    expect(made).toHaveLength(1);
    expect(made[0].topic).toBe(TOPIC);
    expect(made[0].options).toEqual({ config: { private: true } });
    expect(order).toEqual(["setAuth", "channel"]);
    expect(setAuth).toHaveBeenCalledWith();
    expect(Object.keys(made[0].events)).toEqual([
      "pick",
      "pick_changed",
      "pick_removed",
      "state",
      "seat",
      "chat",
      "chat_removed",
    ]);
  });

  it("passes events on and drops what is not one", () => {
    const { payload } = pickEvent(6, 1);
    made[0].events.pick({ payload });
    made[0].events.pick({ payload: { nothing: true } });
    made[0].events.pick({});
    expect(handlers.onEvent).toHaveBeenCalledExactlyOnceWith({ event: "pick", payload });
  });

  it("says it is down after ten seconds with no answer", async () => {
    await wait(9999);
    expect(handlers.onDown).not.toHaveBeenCalled();
    await wait(1);
    expect(handlers.onDown).toHaveBeenCalledOnce();
  });

  it("lets the client retry after an error", async () => {
    made[0].status("CHANNEL_ERROR");
    made[0].status("TIMED_OUT");
    expect(handlers.onDown).toHaveBeenCalledTimes(2);
    await wait(60_000);
    expect(made).toHaveLength(1);
    made[0].status("SUBSCRIBED");
    expect(handlers.onJoined).toHaveBeenCalledOnce();
  });

  it("builds a new channel with a fresh token after it closes, waiting longer each time", async () => {
    made[0].status("SUBSCRIBED");
    made[0].status("CLOSED");
    expect(removeChannel).toHaveBeenCalledOnce();
    await wait(1000);
    expect(made).toHaveLength(2);
    expect(setAuth).toHaveBeenCalledTimes(2);
    made[1].status("CLOSED");
    await wait(1000);
    expect(made).toHaveLength(2);
    await wait(1000);
    expect(made).toHaveLength(3);
    // The old channel's late words change nothing.
    handlers.onDown.mockClear();
    made[0].status("CLOSED");
    expect(handlers.onDown).not.toHaveBeenCalled();
  });

  it("joins at once when the tab comes back", async () => {
    made[0].status("CLOSED");
    room.wake();
    await wait();
    expect(made).toHaveLength(2);
    room.wake();
    await wait();
    expect(made).toHaveLength(2);
  });

  it("waits for the old channel to go before it asks for the same topic", async () => {
    let gone!: () => void;
    removeChannel.mockReturnValueOnce(new Promise<void>((resolve) => (gone = resolve)));
    room.close();
    room = openRoomChannel(TOPIC, handlers);
    await wait(100);
    expect(made).toHaveLength(1);
    gone();
    await wait();
    expect(made).toHaveLength(2);
  });

  it("leaves when the member signs out or someone else signs in, not on a new token", async () => {
    auth("INITIAL_SESSION", { user: { id: "a" } });
    auth("TOKEN_REFRESHED", { user: { id: "a" } });
    expect(handlers.onSignedOut).not.toHaveBeenCalled();
    auth("SIGNED_IN", { user: { id: "b" } });
    expect(handlers.onSignedOut).toHaveBeenCalledOnce();
    expect(removeChannel).toHaveBeenCalledOnce();
    expect(unsubscribe).toHaveBeenCalled();
    await wait(60_000);
    expect(made).toHaveLength(1);
  });

  it("tries again when the token cannot be read", async () => {
    room.close();
    setAuth.mockRejectedValueOnce(new Error("offline"));
    room = openRoomChannel(TOPIC, handlers);
    await wait();
    expect(handlers.onDown).toHaveBeenCalled();
    await wait(1000);
    expect(made).toHaveLength(2);
  });
});
