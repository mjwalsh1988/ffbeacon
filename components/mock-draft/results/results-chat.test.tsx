import { button, heard, mount, tags, text } from "../room/room-test-dom";
import { fakeDocument, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { accessibleName, click, tick, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChannelHandlers } from "@/lib/mock-draft/room-channel";
import { CODE, chatEvent, snapshot, stateEvent } from "@/lib/mock-draft/room-fixtures";
import { ResultsChat } from "./results-chat";

const live = vi.hoisted(() => ({ handlers: null as unknown }));
vi.mock("@/lib/mock-draft/room-channel", () => ({
  openRoomChannel: (_topic: string, handlers: unknown) => {
    live.handlers = handlers;
    return { wake: () => {}, close: () => {} };
  },
}));

let fails: boolean;
const finished = (agoMs: number) =>
  snapshot({
    room: { status: "complete", currentPickNo: null, completedAt: new Date(Date.now() - agoMs).toISOString() },
  });
let served: ReturnType<typeof snapshot>;

beforeEach(() => {
  vi.useFakeTimers();
  fails = false;
  served = finished(60_000);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      if (fails) throw new TypeError("offline");
      return { ok: true, status: 200, json: async () => ({ ok: true, data: served }) };
    }),
  );
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const open = async () => {
  await mount(createElement(ResultsChat, { code: CODE }));
  await tick(50);
  await act(async () => (live.handlers as ChannelHandlers | null)?.onJoined());
  await tick(50);
};
const field = () => tags("input").find((el) => accessibleName(el) === "Message");

describe("ResultsChat", () => {
  it("draws the messages as bubbles in one column", async () => {
    await open();
    await act(async () => (live.handlers as ChannelHandlers).onEvent(chatEvent(6, "a", { text: "Good game" })));
    await tick(50);
    const bubble = tags("p").find((el) => el.textContent === "Good game")!.parentNode as unknown as FakeElement;
    expect(bubble.getAttribute("class")).toContain("bg-wash");
    const log = tags("div").find((el) => el.getAttribute("role") === "log")!;
    expect(log.getAttribute("class")).toContain("max-h-[60vh]");
    expect(tags("section")[0].getAttribute("class")).toContain("max-w-3xl");
    expect(tags("div").some((el) => el.getAttribute("class")?.includes("grid-cols"))).toBe(false);
  });

  it("opens without a word, and reads a new message", async () => {
    await open();
    await tick(5000);
    expect(heard("polite")).toBe("");
    expect(field()).toBeDefined();
    expect(text()).toContain("Chat is open until");
    await act(async () => (live.handlers as ChannelHandlers).onEvent(chatEvent(6, "a", { text: "Good game" })));
    await tick(3000);
    expect(heard("polite")).toContain("Sam: Good game");
    expect(text()).toContain("Good game");
  });

  const sentTo = (path: string) =>
    vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith(path));
  const turnChatOff = async () => {
    await click(button("Your room settings"));
    await tick(500);
    // All messages, Only when chat is closed, Off.
    await click(tags("input").filter((el) => el.getAttribute("name")?.endsWith("-chat"))[2]);
    await tick(500);
  };

  it("has the reader's own settings, and saves them", async () => {
    await open();
    await turnChatOff();
    expect(sentTo("/view")).toHaveLength(1);
  });

  it("keeps a choice here for someone with no view of their own", async () => {
    served = snapshot({
      room: { status: "complete", currentPickNo: null, completedAt: new Date(Date.now() - 60_000).toISOString() },
      view: { memberKey: null },
    });
    await open();
    await turnChatOff();
    expect(sentTo("/view")).toHaveLength(0);
    // A later read of the room does not undo it.
    await act(async () => (live.handlers as ChannelHandlers).onJoined());
    await tick(5000);
    await act(async () => (live.handlers as ChannelHandlers).onEvent(chatEvent(6, "a", { text: "Good game" })));
    await tick(3000);
    expect(heard("polite")).not.toContain("Good game");
    expect(text()).toContain("Good game");
  });

  it("speaks no room news", async () => {
    served = snapshot({
      room: { status: "complete", currentPickNo: null, completedAt: new Date(Date.now() - 60_000).toISOString() },
      me: { isOwner: false, canManage: false },
    });
    await open();
    await act(async () => (live.handlers as ChannelHandlers).onEvent(stateEvent(6, { status: "complete", newOwnerSeat: 1 })));
    await tick(50);
    expect(heard("polite")).not.toContain("owner");
  });

  it("says chat may be late while the live channel is down", async () => {
    await open();
    await act(async () => (live.handlers as ChannelHandlers).onDown());
    await tick(5000);
    expect(text()).toContain("Chat may be up to a minute late.");
    expect(text()).not.toContain("new picks");
  });

  it("is read only after the lock", async () => {
    served = finished(31 * 60_000);
    await open();
    expect(field()).toBeUndefined();
    expect(text()).toContain("Chat is closed.");
  });

  it("offers another try, and keeps focus in the section", async () => {
    fails = true;
    await open();
    expect(text()).toContain("The chat did not load.");
    fails = false;
    await click(button("Try again"));
    await tick(50);
    expect((fakeDocument.activeElement as unknown as FakeElement).textContent).toBe("Chat");
    expect(field()).toBeDefined();
  });
});
