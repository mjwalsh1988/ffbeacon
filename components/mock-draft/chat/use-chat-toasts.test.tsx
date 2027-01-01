import { fakeDocument } from "@/app/tools/trade-calculator/characterization-dom";
import { mount, tick, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act, createElement, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/toast";
import { useChatToasts, type ChatMessage } from "./use-chat-toasts";

let report: (visible: boolean) => void;
let observed: unknown = null;

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(window, {
    setTimeout,
    clearTimeout,
    requestAnimationFrame: (fn: () => void) => setTimeout(fn, 0),
    cancelAnimationFrame: (id: number) => clearTimeout(id),
  });
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        report = (isIntersecting) => callback([{ isIntersecting }]);
      }
      observe(target: unknown) {
        observed = target;
      }
      disconnect() {
        observed = null;
      }
    },
  );
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const message = (id: string, name: string | null = "Jo"): ChatMessage => ({
  messageId: id,
  seat: 1,
  senderKey: name === null ? null : `${name}-key`,
  name,
  badge: null,
  text: `text ${id}`,
  sentAt: "",
});

let add: (m: ChatMessage) => void;
let unread = 0;
let setList: (list: HTMLElement | null) => void;
const element = () => fakeDocument.createElement("div") as unknown as HTMLElement;

function Chat() {
  const [messages, setMessages] = useState<ChatMessage[]>([message("old")]);
  const [list, setListState] = useState<HTMLElement | null>(null);
  setList = setListState;
  add = (m) => setMessages((list) => [...list, m]);
  unread = useChatToasts({
    messages,
    list,
    renderTitle: (m) => m.name,
    isOwn: (m) => m.name === "Sam",
  });
  return null;
}

const toasts = () => fakeDocument.body.all().filter((el) => el.hasAttribute("data-toast-id"));
const receive = async (m: ChatMessage) => {
  await act(async () => add(m));
  await tick(0);
};

const mountChat = () => {
  const props = { children: createElement(Chat) };
  return mount(createElement(ToastProvider, props));
};

describe("useChatToasts", () => {
  it("shows and counts lines from others only, not history or system lines", async () => {
    await mountChat();
    expect(toasts()).toHaveLength(0);
    await receive(message("a"));
    await receive(message("mine", "Sam"));
    await receive(message("system", null));
    expect(toasts().map((el) => el.getAttribute("data-toast-id"))).toEqual(["a"]);
    expect(unread).toBe(1);
  });

  it("stays quiet and clears the count while the list is on screen", async () => {
    await mountChat();
    await act(async () => setList(element()));
    await receive(message("a"));
    expect(unread).toBe(1);
    await act(async () => report(true));
    expect(unread).toBe(0);
    await receive(message("b"));
    expect(toasts().map((el) => el.getAttribute("data-toast-id"))).toEqual(["a"]);
    expect(unread).toBe(0);
  });

  it("follows the list when a tab change draws a new one", async () => {
    await mountChat();
    await act(async () => setList(element()));
    await act(async () => report(true));
    await act(async () => setList(null));
    await receive(message("a"));
    expect(unread).toBe(1);

    const back = element();
    await act(async () => setList(back));
    expect(observed).toBe(back);
    await act(async () => report(true));
    await receive(message("b"));
    expect(toasts().map((el) => el.getAttribute("data-toast-id"))).toEqual(["a"]);
    expect(unread).toBe(0);
  });
});
