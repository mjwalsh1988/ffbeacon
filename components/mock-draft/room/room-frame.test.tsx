import { button, buttonNames, everything, heard, mount, settle, text } from "./room-test-dom";
import { fakeDocument, fakeWindow, FakeElement, FakeEvent } from "@/app/tools/trade-calculator/characterization-dom";
import { click, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act, useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MaximizeButton } from "./maximize-button";
import { RoomFrame } from "./room-frame";
import { ring } from "./undock-motion";
import { MAXIMIZED_KEY } from "./use-room-maximized";
import { ROOM_MOVED_EVENT } from "./maximized-attribute";
import { RoomHeader } from "./room-header";
import { ViewLinks } from "./view-links";

const win = fakeWindow as unknown as Record<string, unknown>;
const given = { addEventListener: win.addEventListener, removeEventListener: win.removeEventListener };
let width = 1920;
let reduced = false;
let store: Map<string, string>;
let media: Set<() => void>;
let keys: Set<(event: FakeEvent) => void>;
let mounts = 0;

const isMaximized = () => fakeDocument.documentElement.hasAttribute("data-room-max");
const resize = (to: number) =>
  act(async () => {
    width = to;
    media.forEach((tell) => tell());
  });
const escape = async (over: Record<string, unknown> = {}) => {
  const event = new FakeEvent("keydown", { key: "Escape", ...over });
  await act(async () => [...keys].forEach((fn) => fn(event)));
  return event;
};

function Inside() {
  useEffect(() => {
    mounts += 1;
  }, []);
  return <input aria-label="Message" defaultValue="" />;
}
const room = () => (
  <RoomFrame>
    <MaximizeButton />
    <Inside />
  </RoomFrame>
);

beforeEach(() => {
  vi.useFakeTimers();
  width = 1920;
  reduced = false;
  mounts = 0;
  store = new Map();
  media = new Set();
  keys = new Set();
  win.localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  };
  win.matchMedia = (query: string) => ({
    get matches() {
      const least = /min-width: (\d+)px/.exec(query);
      return least ? width >= Number(least[1]) : query.includes("reduced-motion") && reduced;
    },
    addEventListener: (_type: string, fn: () => void) => media.add(fn),
    removeEventListener: (_type: string, fn: () => void) => media.delete(fn),
  });
  win.addEventListener = (type: string, fn: (event: FakeEvent) => void) => {
    if (type === "keydown") keys.add(fn);
  };
  win.removeEventListener = (_type: string, fn: (event: FakeEvent) => void) => keys.delete(fn);
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
  delete win.localStorage;
  delete win.matchMedia;
  Object.assign(win, given);
  fakeDocument.activeElement = fakeDocument.body;
});

describe("the button", () => {
  it("changes its words, keeps focus as the same element, and remounts nothing", async () => {
    await mount(room());
    const pressed = button("Maximize draft room");
    expect(pressed.hasAttribute("aria-pressed")).toBe(false);
    pressed.focus();
    await click(pressed);
    expect(isMaximized()).toBe(true);
    expect(button("Restore draft room")).toBe(pressed);
    expect(fakeDocument.activeElement).toBe(pressed);
    expect(text()).toContain("or press Escape");
    await click(pressed);
    expect(isMaximized()).toBe(false);
    expect(button("Maximize draft room")).toBe(pressed);
    expect(mounts).toBe(1);
  });

  it("is announced once each way, and not on arrival", async () => {
    store.set(MAXIMIZED_KEY, "on");
    await mount(room());
    await settle();
    expect(isMaximized()).toBe(true);
    expect(heard()).toBe("");
    await click(button("Restore draft room"));
    await settle();
    expect(heard()).toBe("Draft room restored.");
    await click(button("Maximize draft room"));
    await settle();
    expect(heard()).toBe("Draft room maximized.");
  });

  it("is not drawn outside a room or under 1024 px", async () => {
    await mount(<MaximizeButton />);
    expect(buttonNames()).toEqual([]);
    await unmount();
    width = 1023;
    await mount(room());
    expect(buttonNames()).toEqual([]);
  });
});

describe("the button's place", () => {
  const draft = () => (
    <RoomFrame>
      <RoomHeader
        status="live" roomName="Friday mock" myTeam={null} formatName="Superflex" teams={12} rounds={20}
        rookiePicks={false} thirdRoundReversal={false} isOwner canManage={false} canTakeTeam={false}
        onPause={vi.fn()} onResume={vi.fn()} onOpenControls={vi.fn()} onOpenSettings={vi.fn()} onTakeTeam={vi.fn()}
      />
      <ViewLinks view="board" pathname="/m" search="" chatOn unreadChat={0} />
    </RoomFrame>
  );

  it("is once in a draft, last in the row of the view links, in both states", async () => {
    await mount(draft());
    for (const name of ["Maximize draft room", "Restore draft room"]) {
      const all = buttonNames().filter((one) => /draft room$/.test(one));
      expect(all).toEqual([name]);
      const row = button(name).parentNode!.parentNode as FakeElement;
      expect(row.children[0]!.nodeName).toBe("NAV");
      expect(row.children[1]).toBe(button(name).parentNode);
      expect((row.parentNode as FakeElement).hasAttribute("data-room-bar")).toBe(true);
      await click(button(name));
    }
  });

  it("keeps the links from getting wider than in the normal room", async () => {
    await mount(draft());
    expect(everything().find((el) => el.nodeName === "NAV")!.getAttribute("class")).toContain("room-max:max-w-[1328px]");
  });

  it("has the words about Escape drawn before it", async () => {
    await mount(draft());
    await click(button("Maximize draft room"));
    const words = everything().find((el) => el.nodeName === "SPAN" && el.textContent === "or press Escape")!;
    expect(words.getAttribute("class")).toContain("order-first");
    expect(words.hasAttribute("aria-hidden")).toBe(false);
  });

  it("gives focus to the room's h1 when the window gets small under it, and only then", async () => {
    await mount(draft());
    const title = everything().find((el) => el.nodeName === "H1")!;
    button("Maximize draft room").focus();
    // The window itself lost focus. The button is still the focused element.
    await act(async () => void button("Maximize draft room").dispatchEvent(new FakeEvent("focusout", { relatedTarget: null })));
    await resize(1000);
    expect(fakeDocument.activeElement).toBe(title);
    await resize(1920);
    expect(fakeDocument.activeElement).toBe(title);
    button("Maximize draft room").focus();
    button("Settings").focus();
    await resize(1000);
    expect(fakeDocument.activeElement).toBe(button("Settings"));
  });
});

describe("the choice", () => {
  it("is kept in this browser", async () => {
    await mount(room());
    await click(button("Maximize draft room"));
    expect(store.get(MAXIMIZED_KEY)).toBe("on");
    await click(button("Restore draft room"));
    expect(store.get(MAXIMIZED_KEY)).toBe("off");
  });

  it("works for this visit where storage is blocked", async () => {
    win.localStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    await mount(room());
    await click(button("Maximize draft room"));
    expect(isMaximized()).toBe(true);
  });

  it("falls back under 1024 px without a word, and comes back", async () => {
    await mount(room());
    await click(button("Maximize draft room"));
    await settle();
    const said = heard();
    await resize(1000);
    expect(isMaximized()).toBe(false);
    expect(store.get(MAXIMIZED_KEY)).toBe("on");
    await resize(1100);
    expect(isMaximized()).toBe(true);
    await settle();
    expect(heard()).toBe(said);
  });

  it("gives the site back when the room goes, and keeps the choice", async () => {
    await mount(room());
    await click(button("Maximize draft room"));
    await unmount();
    expect(isMaximized()).toBe(false);
    expect(keys.size).toBe(0);
    expect(store.get(MAXIMIZED_KEY)).toBe("on");
  });
});

describe("Escape", () => {
  it("restores, and does nothing in the normal room", async () => {
    await mount(room());
    expect(keys.size).toBe(0);
    await click(button("Maximize draft room"));
    expect((await escape()).defaultPrevented).toBe(true);
    expect(isMaximized()).toBe(false);
  });

  it("does nothing while the key is held", async () => {
    await mount(room());
    await click(button("Maximize draft room"));
    expect((await escape({ repeat: true })).defaultPrevented).toBe(false);
    expect(isMaximized()).toBe(true);
    await escape();
    expect(isMaximized()).toBe(false);
  });

  it.each(["checkbox", "radio"])("restores from a %s, which takes no typing", async (type) => {
    await mount(room());
    await click(button("Maximize draft room"));
    const field = everything().find((el) => el.nodeName === "INPUT")!;
    field.setAttribute("type", type);
    field.focus();
    await escape();
    expect(isMaximized()).toBe(false);
  });

  it("is left to a field, a dialog, a part over the page and whoever used it", async () => {
    await mount(room());
    await click(button("Maximize draft room"));
    await escape({ defaultPrevented: true });
    expect(isMaximized()).toBe(true);
    everything().find((el) => el.nodeName === "INPUT")!.focus();
    await escape();
    expect(isMaximized()).toBe(true);
    button("Restore draft room").focus();
    for (const [name, value] of [["aria-modal", "true"], ["data-over-page", ""]]) {
      const over = new FakeElement("div", fakeDocument);
      over.setAttribute(name, value);
      fakeDocument.body.appendChild(over);
      await escape();
      expect(isMaximized()).toBe(true);
      fakeDocument.body.removeChild(over);
    }
  });
});

describe("the motion", () => {
  const played: { frames: Record<string, string>[]; cancel: ReturnType<typeof vi.fn> }[] = [];
  beforeEach(() => {
    played.length = 0;
    Object.assign(FakeElement.prototype, {
      getBoundingClientRect: () =>
        isMaximized()
          ? { left: 0, top: 0, right: 1905, bottom: 2000, width: 1905, height: 2000 }
          : { left: 180, top: 260, right: 1724, bottom: 2400, width: 1544, height: 2140 },
      animate(frames: Record<string, string>[]) {
        const one = { frames, cancel: vi.fn() };
        played.push(one);
        return one;
      },
    });
    Object.assign(fakeDocument.documentElement, { clientWidth: 1905 });
    Object.assign(win, { innerHeight: 950, scrollY: 0 });
  });
  afterEach(() => {
    const proto = FakeElement.prototype as unknown as Record<string, unknown>;
    delete proto.getBoundingClientRect;
    delete proto.animate;
  });

  it("starts where the room was, and a second press ends the first motion", async () => {
    await mount(room());
    expect(played).toHaveLength(0);
    await click(button("Maximize draft room"));
    expect(played).toHaveLength(2);
    expect(played[0].frames[0]).toEqual({ transform: "translate(180px, 260px)", clipPath: "inset(0px 361px 0px 0px)" });
    await click(button("Restore draft room"));
    expect(played[0].cancel).toHaveBeenCalledOnce();
    expect(played).toHaveLength(5);
    expect(played[2].frames[0]).toEqual({ transform: "translate(-180px, -260px)" });
  });

  it("tells the parts that measure the page at once, and again when it ends or is cut short", async () => {
    const told = vi.fn();
    win.dispatchEvent = (event: Event) => told(event.type, isMaximized());
    await mount(room());
    told.mockClear();
    await click(button("Maximize draft room"));
    expect(told.mock.calls).toEqual([[ROOM_MOVED_EVENT, true]]);
    act(() => (played[0] as unknown as { onfinish: () => void }).onfinish());
    expect(told).toHaveBeenCalledTimes(2);
    await click(button("Restore draft room"));
    expect(told).toHaveBeenCalledTimes(3);
    await click(button("Maximize draft room"));
    expect(told.mock.calls.slice(3)).toEqual([[ROOM_MOVED_EVENT, false], [ROOM_MOVED_EVENT, true]]);
    delete win.dispatchEvent;
  });

  it("starts the outline under a policy notice over the room", async () => {
    const proto = FakeElement.prototype as unknown as Record<string, unknown>;
    const plain = proto.getBoundingClientRect as () => { top: number };
    proto.getBoundingClientRect = () => ({ ...plain(), ...(isMaximized() ? { top: 45 } : {}) });
    await mount(room());
    await click(button("Maximize draft room"));
    expect(played[1].frames[1].clipPath).toBe(ring({ left: 0, top: 45, right: 1905, bottom: 950 }));
  });

  it("scrolls to what has focus, but not to a control already held at the top", async () => {
    await mount(room());
    const pressed = button("Maximize draft room") as FakeElement & Record<string, unknown>;
    const scrolled = vi.fn();
    Object.assign(pressed, { scrollIntoView: scrolled });
    pressed.focus();
    await click(pressed);
    expect(scrolled).toHaveBeenCalledOnce();
    const style = fakeDocument.documentElement.style as Record<string, unknown>;
    Object.assign(style, { "--md-band-h": "90px", "--md-links-h": "48px", getPropertyValue: (name: string) => style[name] });
    Object.assign(pressed, { closest: () => pressed, getBoundingClientRect: () => ({ top: 92, bottom: 136 }) });
    await click(pressed);
    expect(scrolled).toHaveBeenCalledOnce();
    for (const name of ["--md-band-h", "--md-links-h", "getPropertyValue"]) delete style[name];
  });

  it("does not play with reduced motion, or on arrival", async () => {
    reduced = true;
    await mount(room());
    await click(button("Maximize draft room"));
    expect(isMaximized()).toBe(true);
    await unmount();
    reduced = false;
    await mount(room());
    expect(isMaximized()).toBe(true);
    expect(played).toHaveLength(0);
  });

  it("draws every outline with the same number of points", () => {
    const points = (box: Parameters<typeof ring>[0]) => ring(box).split(",").length;
    expect(points({ left: 0, top: 0, right: 10, bottom: 10 })).toBe(points({ left: 180, top: -4, right: 1724, bottom: 954 }));
  });
});
