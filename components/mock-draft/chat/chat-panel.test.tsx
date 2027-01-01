import { fakeDocument } from "@/app/tools/trade-calculator/characterization-dom";
import {
  accessibleName,
  active,
  click,
  description,
  fire,
  mount,
  tick,
  type,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import { act, createElement, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { ToastProvider } from "@/components/toast";
import { button, hasButton, player, tags, text } from "../draft/draft-fixtures";
import { CardHostProvider } from "../card-host";
import { chatTime } from "./chat-line";
import {
  CHAT_REFUSALS,
  ChatPanel,
  EMPTY_COMPOSE,
  type ChatCompose,
  type ChatPanelProps,
  type ChatView,
} from "./chat-panel";
import { useChatToasts, type ChatMessage } from "./use-chat-toasts";

const said: string[] = [];
const announcer = { now: (line: string) => said.push(line) };
vi.mock("../room-announcer", () => ({
  useRoomAnnouncer: () => announcer,
  AnnouncerOutlet: () => null,
}));
vi.mock("next/link", () => ({
  default: ({ children, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a {...rest}>{children}</a>
  ),
}));

const SENT_AT = "2026-12-31T01:42:00Z";
/** "8:42 PM EST", with whatever space the runtime puts before PM. */
let at: string;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime("2026-12-31T02:00:00Z");
  at = chatTime(SENT_AT);
  said.length = 0;
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const line = (n: number, over: Partial<ChatMessage> = {}): ChatMessage => ({
  messageId: `m${n}`,
  seat: 2,
  senderKey: "jo",
  name: "Jo",
  badge: null,
  text: `Message ${n}`,
  sentAt: SENT_AT,
  ...over,
});
const own = (n: number) => line(n, { seat: 1, senderKey: "me", name: "Me" });
const lines = (count: number) => Array.from({ length: count }, (_, i) => line(i + 1));

type Over = Partial<ChatPanelProps> & { draft?: string; open?: boolean };
let set: (over: Over) => void;
let state: { compose: ChatCompose; view: ChatView };
const noop = () => {};

function Harness({ initial }: { initial: Over }) {
  const [over, setOver] = useState<Over>(initial);
  const [compose, setCompose] = useState<ChatCompose>({ ...EMPTY_COMPOSE, text: initial.draft ?? "" });
  const [view, setView] = useState<ChatView>(
    initial.view ?? { scrollTop: null, seenId: null, seenAt: null },
  );
  set = (next) => setOver((now) => ({ ...now, ...next }));
  state = { compose, view };
  if (over.open === false) return null;
  return (
    <ChatPanel
      messages={[line(1)]}
      myKey="me"
      onSend={async () => true}
      onReport={async () => true}
      onListChange={noop}
      {...over}
      compose={compose}
      onComposeChange={setCompose}
      view={view}
      onViewChange={setView}
    />
  );
}

const show = (initial: Over = {}) => mount(<Harness initial={initial} />);
const update = (over: Over) => act(async () => set(over));
const input = () => tags("input")[0];
const submit = async () => {
  await fire(tags("form")[0], "submit");
  await tick();
};
const list = () => tags("div").find((el) => el.getAttribute("role") === "log")!;
/** The message lines. The "New messages" line has no message of its own. */
const items = () => tags("li").filter((el) => el.hasAttribute("data-message"));
const newLine = () => tags("li").filter((el) => el.textContent === "New messages");
/** The paragraphs of one line, in page order. */
const paragraphs = (n: number) => items()[n].all().filter((el) => el.nodeName === "P");
const focus = (el: { focus(): void }) => act(async () => el.focus());
const key = (name: string, init: Record<string, unknown> = {}) =>
  fire(active(), "keydown", { key: name, ...init });
const scrollTop = () => (list() as unknown as { scrollTop: number }).scrollTop;
/** The fake DOM has no layout, so the scroll figures are set by hand. */
const scrollTo = async (top: number) => {
  Object.assign(list(), { scrollTop: top, scrollHeight: 1000, clientHeight: 200 });
  await fire(list(), "scroll");
};
const press = async (name: string) => {
  await click(button(name));
  await tick(300);
};
const more = () => button(`More about Jo's message, ${at}`);
/** Everything in the list that Tab reaches. */
const tabStops = () =>
  list()
    .all()
    .filter((el) => {
      const index = el.getAttribute("tabindex");
      return index === "0" || (index === null && ["BUTTON", "A", "INPUT"].includes(el.nodeName));
    });

describe("chat list", () => {
  it("is a quiet, named log with sender, time and text once", async () => {
    await show({ messages: [line(1, { text: "<b>hi</b> example.com" })] });
    expect(list().getAttribute("aria-live")).toBe("off");
    expect(accessibleName(list())).toBe("Chat messages");
    expect(tags("b")).toHaveLength(0);
    expect(tags("a")).toHaveLength(0);
    const [header, body, time] = paragraphs(0);
    expect(header.textContent).toBe("Jo");
    expect(time.textContent).toBe(at);
    expect(body.textContent).toBe("<b>hi</b> example.com");
    expect(body.getAttribute("dir")).toBe("auto");
    expect(body.getAttribute("class")).toContain("whitespace-normal");
    expect(accessibleName(items()[0])).toBe(`Jo ${at} <b>hi</b> example.com`);
    expect(at).toMatch(/^8:42\sPM\sEST$/);
  });

  it("adds the date to a line that is not from today", () => {
    expect(chatTime("2026-12-28T01:42:00Z")).toMatch(/^Dec 27, 8:42\sPM\sEST$/);
  });

  it("says whose message each one is in its name, with sender, time and text", async () => {
    await show({ messages: [line(1), line(2), own(3), own(4)] });
    expect(items().map(accessibleName)).toEqual([
      `Jo ${at} Message 1`,
      `Jo ${at} Message 2`,
      `You ${at} Message 3`,
      `You ${at} Message 4`,
    ]);
    // A grouped line keeps its name for a screen reader, with no name line or tile in view.
    expect(paragraphs(0)[0].getAttribute("class")).toBeNull();
    expect(paragraphs(1)[0].getAttribute("class")).toBe("sr-only");
    expect(paragraphs(2)[0].textContent).toBe("You");
    expect(paragraphs(2)[0].getAttribute("class")).not.toContain("sr-only");
    expect(paragraphs(3)[0].getAttribute("class")).toBe("sr-only");
    const tiles = (n: number) =>
      items()[n].all().filter((el) => el.nodeName === "SPAN" && el.getAttribute("aria-hidden") === "true");
    expect(tiles(0).map((el) => el.textContent)).toEqual(["J"]);
    expect(tiles(1).map((el) => el.textContent)).toEqual([""]);
    expect(tiles(2)).toHaveLength(0);
  });

  it("puts the reader's own in a violet bubble on the right, another's on the left", async () => {
    await show({ messages: [line(1), own(2)] });
    const bubble = (n: number) => (paragraphs(n)[1].parentNode as unknown as ReturnType<typeof items>[number]).getAttribute("class");
    expect(bubble(0)).toContain("bg-wash");
    expect(bubble(0)).toContain("border-l-4");
    expect(bubble(1)).toContain("bg-violet");
    expect(bubble(1)).toContain("text-on-violet");
    expect(items()[0].getAttribute("class")).not.toContain("flex-row-reverse");
    expect(items()[1].getAttribute("class")).toContain("flex-row-reverse");
  });

  it("draws the New line over the first unseen message, and drops it after a send", async () => {
    await show({ messages: [line(1), line(2)] });
    expect(newLine()).toHaveLength(0);
    await scrollTo(100);
    await update({ messages: [line(1), line(2), own(3), line(4), line(5)] });
    expect(newLine()).toHaveLength(1);
    // Drawn with borders, which forced colors keeps.
    const rules = newLine()[0].all().filter((el) => el.getAttribute("aria-hidden") === "true");
    expect(rules.map((el) => el.getAttribute("class"))).toEqual(
      Array(2).fill("h-0 flex-1 border-t border-accent"),
    );
    const all = tags("li");
    expect(all.indexOf(newLine()[0])).toBe(all.indexOf(items()[3]) - 1);
    // Under the line a message has its name in view again.
    expect(paragraphs(3)[0].getAttribute("class")).toBeNull();
    // The arrows pass it.
    await focus(items()[2]);
    await key("ArrowDown");
    expect(active()).toBe(items()[3]);
    await type(input(), "hello");
    await submit();
    expect(newLine()).toHaveLength(0);
  });

  it("draws the New line for what came while the chat was away", async () => {
    await show({ messages: [line(1), line(2)], view: { scrollTop: null, seenId: "m1", seenAt: SENT_AT } });
    expect(newLine()).toHaveLength(1);
    expect(tags("li")[1]).toBe(newLine()[0]);
  });

  it("offers Jump to latest only when up, and it focuses the newest line", async () => {
    await show({ messages: [line(1), line(2)] });
    expect(hasButton("Jump to latest")).toBe(false);
    await scrollTo(100);
    await click(button("Jump to latest"));
    expect(active()).toBe(items()[1]);
    expect(scrollTop()).toBe(1000);
    expect(hasButton("Jump to latest")).toBe(false);
    expect(said).toEqual([]);
  });

  it("takes the height it is given in the Chat view, and a short box beside the draft", async () => {
    await show({ fill: true });
    expect(list().getAttribute("class")).toContain("flex-1");
    expect(list().getAttribute("class")).not.toContain("max-h-");
    await update({ fill: false });
    expect(list().getAttribute("class")).toContain("max-h-[60vh]");
    await update({ compact: true });
    expect(list().getAttribute("class")).toContain("max-h-72");
  });

  it("words loading, failed and empty apart, and keeps lines under a problem", async () => {
    await show({ messages: null });
    expect(text()).toContain("Loading messages.");
    await update({ messages: [] });
    expect(text()).toContain("No messages yet. Say hello.");
    await update({ problem: "Chat did not load.", messages: [line(1)] });
    expect(text()).toContain("Chat did not load.");
    expect(items()).toHaveLength(1);
    expect(list().textContent).not.toContain("Chat did not load.");
  });

  it("draws a system line with no tile, and Enter opens the player it names", async () => {
    const openPlayer = vi.fn();
    await mount(
      <CardHostProvider playerCard={(id) => (openPlayer(id), null)} memberCard={() => null}>
        <Harness
          initial={{
            messages: [
              line(1, { name: null, seat: null, senderKey: null, text: "Pick 18: Team 7 drafted Player 3." }),
            ],
            systemPlayer: () => ({ entry: player(3) }),
          }}
        />
      </CardHostProvider>,
    );
    expect(items()[0].textContent).toBe("Pick 18: Team 7 drafted Player 3.");
    expect(items()[0].getAttribute("class")).toContain("justify-center");
    expect(tags("p").some((p) => p.getAttribute("class")?.includes("border-dashed"))).toBe(true);
    expect(tabStops()).toEqual([items()[0]]);
    await focus(items()[0]);
    await key("Enter");
    expect(openPlayer).toHaveBeenCalledWith("p:3");
  });

  it("is one tab stop for 100 lines, moved with the arrows, Home and End", async () => {
    await show({ messages: lines(100), canModerate: true });
    expect(list().getAttribute("tabindex")).toBe("-1");
    expect(tabStops()).toEqual([items()[99]]);
    expect(description(list())).toContain("up and down arrow keys");
    await focus(items()[99]);
    await key("ArrowUp");
    expect(active()).toBe(items()[98]);
    expect(tabStops()).toEqual([items()[98]]);
    await key("Home");
    expect(active()).toBe(items()[0]);
    await key("ArrowUp");
    expect(active()).toBe(items()[0]);
    await key("End");
    expect(active()).toBe(items()[99]);
    const event = await key("ArrowUp", { altKey: true });
    expect(event.defaultPrevented).toBe(false);
    expect(active()).toBe(items()[99]);
  });

  it("opens a line's named menu with Enter, and Escape and Tab give the line back", async () => {
    const openMember = vi.fn();
    await mount(
      <CardHostProvider playerCard={() => null} memberCard={(id) => (openMember(id), null)}>
        <Harness initial={{}} />
      </CardHostProvider>,
    );
    await focus(items()[0]);
    await key("Enter");
    const menu = tags("div").find((el) => el.getAttribute("role") === "menu")!;
    expect(accessibleName(menu)).toBe(`Actions for Jo's message, ${at}`);
    expect(active()).toBe(button("Report Jo's message"));
    await key("ArrowDown");
    expect(accessibleName(active())).toBe("Open Jo's card");
    await key("Escape");
    expect(more().getAttribute("aria-expanded")).toBe("false");
    expect(active()).toBe(items()[0]);
    await key("Enter");
    await key("Tab");
    expect(active()).toBe(items()[0]);
    expect(more().getAttribute("aria-expanded")).toBe("false");
    await key("Enter");
    await click(button("Open Jo's card"));
    // The sender key, not the seat number.
    expect(openMember).toHaveBeenCalledWith("jo");
  });

  it("stays put for a reader who moved up, and offers the new messages", async () => {
    await show({ messages: [line(1), line(2)] });
    await scrollTo(100);
    await update({
      messages: [line(1), line(2), line(3), own(4), line(5, { name: null, senderKey: null })],
    });
    expect(scrollTop()).toBe(100);
    expect(said).toEqual([]);
    expect(active()).not.toBe(items()[2]);
    await click(button("1 new message"));
    expect(active()).toBe(items()[2]);
    expect(hasButton("1 new message")).toBe(false);
  });

  it("counts from the time of the last seen line when that line is gone", async () => {
    const later = (n: number) => line(n, { sentAt: `2026-12-31T01:4${n}:00Z` });
    await show({ messages: [later(1), later(2), later(3)] });
    await scrollTo(100);
    await update({ messages: [later(1), later(2), later(4)] });
    expect(hasButton("1 new message")).toBe(true);
  });

  it("counts nothing when nothing was ever seen", async () => {
    await show({ messages: lines(3), view: { scrollTop: 10, seenId: null, seenAt: null } });
    expect(hasButton("3 new messages")).toBe(false);
  });

  it("follows new lines for a reader at the newest one", async () => {
    await show({ messages: [line(1)] });
    Object.assign(list(), { scrollHeight: 500, clientHeight: 200 });
    await update({ messages: [line(1), line(2)] });
    expect(scrollTop()).toBe(500);
    expect(state.view).toEqual({ scrollTop: null, seenId: "m2", seenAt: SENT_AT, compact: false });
  });

  it("does not scroll a focused line away", async () => {
    await show({ messages: [line(1)] });
    await focus(items()[0]);
    Object.assign(list(), { scrollTop: 0, scrollHeight: 500, clientHeight: 200 });
    await update({ messages: [line(1), line(2)] });
    expect(scrollTop()).toBe(0);
    expect(active()).toBe(items()[0]);
    expect(hasButton("1 new message")).toBe(true);
  });

  it("restores the scroll place it was left at", async () => {
    await show({ messages: [line(1), line(2)], view: { scrollTop: 40, seenId: "m1", seenAt: SENT_AT } });
    expect(scrollTop()).toBe(40);
    expect(hasButton("1 new message")).toBe(true);
  });

  it("draws the first unseen line when the side column takes over the view", async () => {
    await show({
      compact: true,
      messages: lines(100),
      view: { scrollTop: 900, seenId: "m60", seenAt: SENT_AT, compact: false },
    });
    expect(items()[0].textContent).toContain("Message 61");
    await click(button("40 new messages"));
    expect(active()).toBe(items()[0]);
  });

  it("shows 20 lines when compact, and keeps them while the reader is up", async () => {
    await show({ compact: true, messages: lines(25) });
    expect(accessibleName(tags("h3")[0])).toBe("Chat");
    expect(items()).toHaveLength(20);
    await scrollTo(100);
    await update({ messages: lines(27) });
    expect(items()).toHaveLength(22);
    expect(items()[0].textContent).toContain("Message 6");
    await scrollTo(800);
    expect(items()).toHaveLength(20);
  });

  it("keeps the held lines while a confirm is open", async () => {
    await show({ compact: true, messages: lines(20) });
    await focus(items()[0]);
    await key("Enter");
    await click(button("Report Jo's message"));
    await tick(300);
    await update({ messages: lines(25) });
    expect(items()[0].textContent).toContain("Message 1");
    expect(items()).toHaveLength(25);
  });
});

describe("a list that changes under the reader", () => {
  let resize: () => void;
  let seen: (on: boolean) => void;
  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          resize = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
          seen = (isIntersecting) => callback([{ isIntersecting }]);
        }
        observe() {}
        disconnect() {}
      },
    );
  });
  const shrink = async () => {
    Object.assign(list(), { scrollTop: 300, scrollHeight: 500, clientHeight: 170 });
    await act(async () => resize());
  };

  it("goes back to the end when it gets shorter, without moving focus or speaking", async () => {
    await show({ messages: [line(1), line(2)] });
    await focus(input());
    await shrink();
    expect(scrollTop()).toBe(500);
    expect(active()).toBe(input());
    expect(said).toEqual([]);
  });

  it("stays where a reader who moved up left it", async () => {
    await show({ messages: [line(1), line(2)] });
    await scrollTo(100);
    await shrink();
    expect(scrollTop()).toBe(300);
  });

  it("stays put while focus is on a message", async () => {
    await show({ messages: [line(1), line(2)] });
    await focus(items()[0]);
    await shrink();
    expect(scrollTop()).toBe(300);
    expect(active()).toBe(items()[0]);
  });

  it("does not mark as seen what arrives while the list is off screen", async () => {
    await show({ messages: [line(1)] });
    await act(async () => seen(false));
    Object.assign(list(), { scrollHeight: 500, clientHeight: 200 });
    await update({ messages: [line(1), line(2)] });
    // The list follows to its end, and the scroll that makes marks nothing either.
    await fire(list(), "scroll");
    expect(state.view.seenId).toBe("m1");
    await act(async () => seen(true));
    expect(state.view.seenId).toBe("m2");
    expect(newLine()).toHaveLength(1);
    expect(tags("li")[1]).toBe(newLine()[0]);
    expect(hasButton("Jump to latest")).toBe(false);
    expect(said).toEqual([]);
  });
});

describe("toasts", () => {
  it("hands out its list, so no toast shows while chat is on screen", async () => {
    let report: (on: boolean) => void = noop;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
          report = (isIntersecting) => callback([{ isIntersecting }]);
        }
        observe() {}
        disconnect() {}
      },
    );
    const real = { ...(window as unknown as Record<string, unknown>) };
    onTestFinished(() => {
      for (const name of ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame"]) {
        Object.assign(window, { [name]: real[name] });
      }
    });
    Object.assign(window, {
      setTimeout,
      clearTimeout,
      requestAnimationFrame: (fn: () => void) => setTimeout(fn, 0),
      cancelAnimationFrame: (id: number) => clearTimeout(id),
    });
    const onListChange = vi.fn();
    const onAtEndChange = vi.fn();
    let unread = -1;
    function Room() {
      const [node, setNode] = useState<HTMLElement | null>(null);
      const [messages, setMessages] = useState([line(1)]);
      const [view, setView] = useState<ChatView>({ scrollTop: null, seenId: null, seenAt: null });
      const [open, setOpen] = useState(true);
      set = (over) => {
        if (over.messages) setMessages([...over.messages]);
        if (over.open === false) setOpen(false);
      };
      unread = useChatToasts({ messages, list: node, renderTitle: (m) => m.name, isOwn: () => false });
      const [attach] = useState(() => (next: HTMLElement | null) => {
        onListChange(next);
        setNode(next);
      });
      return open ? (
        <ChatPanel
          messages={messages}
          myKey="me"
          compose={EMPTY_COMPOSE}
          onComposeChange={noop}
          view={view}
          onViewChange={setView}
          onSend={async () => true}
          onReport={async () => true}
          onListChange={attach}
          onAtEndChange={onAtEndChange}
        />
      ) : null;
    }
    const props = { children: createElement(Room) };
    await mount(createElement(ToastProvider, props));
    expect(onListChange.mock.calls).toEqual([[list()]]);
    expect(onAtEndChange).toHaveBeenLastCalledWith(true);
    await act(async () => report(true));
    await update({ messages: [line(1), line(2)] });
    await tick(0);
    expect(fakeDocument.body.all().filter((el) => el.hasAttribute("data-toast-id"))).toHaveLength(0);
    expect(unread).toBe(0);
    await update({ open: false });
    expect(onListChange).toHaveBeenLastCalledWith(null);
    expect(onAtEndChange).toHaveBeenLastCalledWith(false);
  });
});

describe("sending", () => {
  it("sends, clears, keeps focus in the field and says Sent", async () => {
    const onSend = vi.fn<ChatPanelProps["onSend"]>(async () => true);
    await show({ onSend });
    expect(accessibleName(input())).toBe("Message");
    expect(input().getAttribute("maxlength")).toBe("280");
    expect(description(input())).toBe("Press Enter to send. Up to 280 characters. One line only.");
    await type(input(), "  hello  ");
    await act(async () => button("Send").focus());
    await submit();
    expect(onSend).toHaveBeenCalledWith("hello", expect.stringMatching(/^[0-9a-f-]{36}$/));
    expect(state.compose).toEqual(EMPTY_COMPOSE);
    expect(active()).toBe(input());
    expect(said).toEqual(["Sent."]);
  });

  it.each(Object.entries(CHAT_REFUSALS))("keeps the text and says why: %s", async (why, words) => {
    await show({ onSend: async () => why as keyof typeof CHAT_REFUSALS });
    await type(input(), "hello");
    await submit();
    expect(state.compose.text).toBe("hello");
    expect(said).toEqual([words]);
    expect(description(input())).toContain(words);
    expect(input().getAttribute("aria-invalid")).toBe(why === "filtered" ? "true" : null);
    await type(input(), "hello there");
    expect(description(input())).not.toContain(words);
  });

  it("tells only a reader with a team that they can still draft", async () => {
    await show({ blocked: "muted" });
    expect(description(input())).toContain("You are muted in this room.");
    expect(description(input())).not.toContain("You can still draft.");
    await update({ canDraft: true });
    expect(description(input())).toContain("You can still draft.");
  });

  it("drops a muted refusal once the reader is unmuted", async () => {
    await show({ onSend: async () => "muted" });
    await type(input(), "hello");
    await submit();
    await update({ blocked: "muted" });
    await update({ blocked: null });
    expect(description(input())).not.toContain("muted");
  });

  it("shows the server's words, treats a rejection as a failure and reuses that id", async () => {
    const ids: string[] = [];
    let answer: ChatPanelProps["onSend"] = () => Promise.reject(new Error("offline"));
    await show({ onSend: (t, id) => (ids.push(id), answer(t, id)) });
    await type(input(), "hello");
    await submit();
    expect(said.at(-1)).toBe(CHAT_REFUSALS.failed);
    answer = async () => ({ problem: "Chat is off." });
    await submit();
    expect(said.at(-1)).toBe("Chat is off.");
    await submit();
    expect(ids[1]).toBe(ids[0]);
    expect(ids[2]).not.toBe(ids[1]);
  });

  it("clears the text when a send it could not confirm shows up", async () => {
    let id = "";
    await show({ onSend: async (_, messageId) => ((id = messageId), "failed") });
    await type(input(), "hello");
    await submit();
    await update({ messages: [line(1), { ...own(2), messageId: id, text: "hello" }] });
    expect(state.compose).toEqual(EMPTY_COMPOSE);
    expect(description(input())).not.toContain(CHAT_REFUSALS.failed);
  });

  it("does not send twice when the panel is closed and opened mid send", async () => {
    let finish = () => {};
    const onSend = vi.fn<ChatPanelProps["onSend"]>(
      () => new Promise((yes) => (finish = () => yes(true))),
    );
    await show({ onSend });
    await type(input(), "one");
    await submit();
    await update({ open: false });
    await update({ open: true });
    expect(button("Sending").getAttribute("aria-disabled")).toBe("true");
    await submit();
    expect(onSend).toHaveBeenCalledTimes(1);
    await type(input(), "two");
    await act(async () => finish());
    expect(state.compose).toEqual({ ...EMPTY_COMPOSE, text: "two" });
  });

  it("keeps the id of a failed send across a change of view", async () => {
    const ids: string[] = [];
    await show({ onSend: async (_, id) => (ids.push(id), "failed") });
    await type(input(), "hello");
    await submit();
    await update({ open: false });
    await update({ open: true });
    await submit();
    expect(ids[1]).toBe(ids[0]);
  });

  it("ignores a second press while sending and keeps text typed meanwhile", async () => {
    let finish = () => {};
    const onSend = vi.fn<ChatPanelProps["onSend"]>(
      () => new Promise((yes) => (finish = () => yes(true))),
    );
    await show({ onSend });
    await type(input(), "one");
    await submit();
    await submit();
    expect(onSend).toHaveBeenCalledTimes(1);
    await type(input(), "one two");
    await act(async () => finish());
    expect(state.compose.text).toBe("one two");
  });

  it("refuses an empty message, and every send when muted or closed", async () => {
    const onSend = vi.fn<ChatPanelProps["onSend"]>(async () => true);
    await show({ onSend });
    await submit();
    expect(said).toEqual(["Type a message first."]);
    expect(input().getAttribute("aria-invalid")).toBe("true");
    await type(input(), "hi");
    await update({ blocked: "muted" });
    expect(button("Send").getAttribute("aria-disabled")).toBe("true");
    expect(description(input())).toContain(CHAT_REFUSALS.muted);
    await submit();
    await update({ blocked: "closed" });
    await submit();
    expect(said.at(-1)).toBe("This room is closed. No new messages can be sent.");
    expect(onSend).not.toHaveBeenCalled();
    expect(state.compose.text).toBe("hi");
  });

  it("announces the limit only as it gets near", async () => {
    await show();
    await type(input(), "a".repeat(240));
    expect(said).toEqual([]);
    await type(input(), "a".repeat(241));
    await type(input(), "a".repeat(242));
    await type(input(), "a".repeat(270));
    await type(input(), "a".repeat(280));
    expect(said).toEqual(["39 characters left", "10 characters left", "No characters left"]);
    expect(description(input())).toBe("No characters left");
  });
});

describe("report, remove and mute", () => {
  it("names the More button and describes the actions with the message", async () => {
    await show({ canModerate: true, onRemove: async () => true, onMute: async () => true });
    expect(more().getAttribute("aria-describedby")).toBeNull();
    await click(more());
    expect(more().getAttribute("aria-expanded")).toBe("true");
    for (const name of ["Report Jo's message", "Remove message from Jo", "Mute Jo"]) {
      expect(description(button(name))).toBe("Message 1");
    }
  });

  it("offers no action it has no way to do", async () => {
    await show({ canModerate: true });
    expect(hasButton("Remove message from Jo")).toBe(false);
    expect(hasButton("Mute Jo")).toBe(false);
  });

  it("gives a member no moderator actions, and nobody a report or mute on their own", async () => {
    await show({ messages: [own(1)] });
    expect(tags("button").map(accessibleName)).toEqual(["Send"]);
    await update({ canModerate: true, onRemove: async () => true, onMute: async () => true });
    expect(hasButton(`More about your message, ${at}`)).toBe(true);
    expect(hasButton("Remove message of yours")).toBe(true);
    expect(hasButton("Mute Me")).toBe(false);
    expect(hasButton("Report Me's message")).toBe(false);
  });

  it("knows its own lines by sender key, never by seat", async () => {
    // Jo wrote from seat 1, which the reader holds now.
    await show({ messages: [line(1, { seat: 1 })] });
    expect(hasButton("Report Jo's message")).toBe(true);
  });

  it("reports after a confirm, says it once and then reads Reported", async () => {
    const onReport = vi.fn(async () => true);
    await show({ onReport });
    await click(more());
    await click(button("Report Jo's message"));
    expect(text()).toContain("Report this message?");
    expect(text()).toContain("Jo is not told.");
    expect(onReport).not.toHaveBeenCalled();
    await press("Report");
    expect(onReport).toHaveBeenCalledWith("m1");
    expect(said).toEqual(["Reported. Thank you."]);
    expect(active()).toBe(items()[0]);
    await update({ reportedIds: new Set(["m1"]) });
    const done = button("Reported Jo's message");
    expect(done.getAttribute("aria-disabled")).toBe("true");
    await click(done);
    expect(said.at(-1)).toBe("You already reported this message.");
  });

  it("closes a second confirm while the first request is still running", async () => {
    const onReport = vi.fn(() => new Promise<boolean>(() => {}));
    await show({ messages: [line(1), line(2)], onReport });
    const report = async (n: number) => {
      await focus(items()[n]);
      await key("Enter");
      await click(active());
      await press("Report");
    };
    await report(0);
    await report(1);
    expect(onReport).toHaveBeenCalledTimes(1);
    expect(text()).not.toContain("Report this message?");
    expect(said).toEqual(["Still working on the last one. Try again in a moment."]);
  });

  it("says so when the message in a confirm is removed by someone else", async () => {
    await show();
    await click(more());
    await click(button("Report Jo's message"));
    await update({ removedIds: new Set(["m1"]) });
    expect(text()).not.toContain("Report this message?");
    expect(said).toEqual(["That message was already removed."]);
  });

  it("does nothing on Cancel and says a failure in words", async () => {
    const onReport = vi.fn(async () => false);
    await show({ onReport });
    await click(more());
    await click(button("Report Jo's message"));
    await press("Cancel");
    expect(onReport).not.toHaveBeenCalled();
    await click(button("Report Jo's message"));
    await press("Report");
    expect(said).toEqual(["That did not work. Nothing changed."]);
    expect(text()).toContain("That did not work. Nothing changed.");
  });

  it("puts focus on the line it removed", async () => {
    const onRemove = vi.fn(async () => {
      set({ removedIds: new Set(["m1"]) });
      return true;
    });
    await show({ canModerate: true, onRemove });
    await click(more());
    await click(button("Remove message from Jo"));
    await press("Remove");
    expect(onRemove).toHaveBeenCalledWith("m1");
    expect(items()[0].textContent).toBe("Message removed.");
    expect(active()).toBe(items()[0]);
    expect(said).toEqual(["Message removed."]);
  });

  it("mutes and unmutes by message, and shows the lines again", async () => {
    const onMute = vi.fn(async () => {
      set({ mutedKeys: new Set(["jo"]) });
      return true;
    });
    const onUnmute = vi.fn(async () => {
      set({ mutedKeys: new Set() });
      return true;
    });
    // A watcher, who has no seat.
    await show({ messages: [line(1, { seat: null })], canModerate: true, onMute, onUnmute });
    await click(more());
    await click(button("Mute Jo"));
    expect(text()).toContain("Mute Jo?");
    expect(text()).toContain("You can undo this.");
    await press("Mute");
    expect(onMute).toHaveBeenCalledWith("m1");
    expect(said).toEqual(["Jo is muted in this room."]);
    expect(items()[0].textContent).toContain("Message from Jo hidden. Jo is muted.");
    expect(items()[0].textContent).not.toContain("Message 1");
    expect(active()).toBe(items()[0]);
    expect(tabStops()).toEqual([items()[0]]);
    await click(button("Show message from Jo"));
    expect(items()[0].textContent).toContain("Message 1");
    expect(hasButton("Mute Jo")).toBe(false);
    await click(button("Hide message from Jo"));
    expect(items()[0].textContent).not.toContain("Message 1");
    await click(button("Unmute Jo"));
    expect(onUnmute).toHaveBeenCalledWith("m1");
    expect(said.at(-1)).toBe("Jo can send messages again.");
    expect(items()[0].textContent).toContain("Message 1");
    expect(active()).toBe(items()[0]);
  });
});
