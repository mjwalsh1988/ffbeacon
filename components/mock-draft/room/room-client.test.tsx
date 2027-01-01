import { button, buttonNames, buttons, everything, heard, mount, pushState, replaceState, tags, text } from "./room-test-dom";
import { fakeDocument, fakeWindow, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { description, accessibleName, click, fire, tick, type, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act, createElement, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BreadcrumbLabelProvider } from "@/components/app-shell/breadcrumb-label";
import { MobileNavProvider } from "@/components/app-shell/sidebar-state";
import { MobileTabBar } from "@/components/mobile-tab-bar";
import type { ChannelHandlers } from "@/lib/mock-draft/room-channel";
import {
  CODE,
  FORMAT,
  PLAYERS,
  POOL_SNAPSHOT,
  chatEvent,
  event,
  pickEvent,
  pickRow,
  seatRow,
  snapshot,
  stateEvent,
  type SnapshotOver,
} from "@/lib/mock-draft/room-fixtures";
import { getKind } from "@/lib/mock-draft/kinds";
import type { RoomEvent } from "@/lib/mock-draft/types";
import { SEE_RESULTS_LINK_ID } from "./clock-band";
import { RoomClient, type RoomPageData } from "./room-client";

/** Goes up each time a player's picture is drawn, which every row of the list has. */
const draws = vi.hoisted(() => ({ count: 0 }));
vi.mock("../player-parts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../player-parts")>();
  const { createElement: create } = await import("react");
  return {
    ...actual,
    EntryPhoto: (props: Parameters<typeof actual.EntryPhoto>[0]) => {
      draws.count += 1;
      return create(actual.EntryPhoto, props);
    },
  };
});

// A real browser gives focus back to the page when the focused control goes or is
// hidden, and a hidden one takes no focus. The fake one keeps pointing at it.
let focused: FakeElement | null = null;
const canHold = (el: FakeElement | null) => {
  for (let node = el; node; node = node.parentNode as FakeElement | null) {
    if (node === (fakeDocument.body as unknown)) return true;
    if (node.hasAttribute("hidden")) return false;
  }
  return false;
};
Object.defineProperty(fakeDocument, "activeElement", {
  get: () => (focused && canHold(focused) ? focused : fakeDocument.body),
  set: (el: FakeElement) => {
    if (canHold(el)) focused = el;
  },
  configurable: true,
});

/** The address, which the mocked hooks follow. */
const address = vi.hoisted(() => ({ search: "", listeners: new Set<() => void>() }));
vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const listen = (fn: () => void) => {
    address.listeners.add(fn);
    return () => address.listeners.delete(fn);
  };
  return {
    usePathname: () => "/mock-draft/abcde12345",
    useSearchParams: () =>
      new URLSearchParams(
        useSyncExternalStore(
          listen,
          () => address.search,
          () => address.search,
        ),
      ),
    useRouter: () => ({ push: vi.fn() }),
    unstable_rethrow: () => {},
  };
});
const ranks = vi.hoisted(() => vi.fn());
const saveLayout = vi.hoisted(() => vi.fn());
vi.mock("@/app/mock-draft/actions", () => ({ formatRanksAction: ranks, saveTrayLayoutAction: saveLayout }));

const live = vi.hoisted(() => ({ handlers: null as unknown, closed: 0 }));
vi.mock("@/lib/mock-draft/room-channel", () => ({
  openRoomChannel: (_topic: string, handlers: unknown) => {
    live.handlers = handlers;
    return { wake: () => {}, close: () => (live.closed += 1) };
  },
}));

type Reply = { status: number; body: unknown };
const ok = (data: unknown = {}): Reply => ({ status: 200, body: { ok: true, data } });
const no = (code: string, error: string, status = 409, more = {}): Reply => ({
  status,
  body: { ok: false, code, error, ...more },
});
let room: () => Reply | null;
let replies: Record<string, (body: Record<string, unknown>) => Reply | null | Promise<Reply | null>>;
let sent: { path: string; body: Record<string, unknown>; headers: Record<string, string> }[];

const serve = (over: SnapshotOver = {}) => {
  room = () => ok(snapshot(over));
};
const change = (version: number) => ok({ version });
const posts = (path: string) => sent.filter((x) => x.path === path).map((x) => x.body);

beforeEach(() => {
  vi.useFakeTimers();
  address.search = "";
  address.listeners.clear();
  pushState.mockReset().mockImplementation((_state: unknown, _title: string, href: string) => {
    address.search = href.split("?")[1] ?? "";
    address.listeners.forEach((fn) => fn());
  });
  replaceState.mockReset().mockImplementation((_state: unknown, _title: string, href: string) => {
    address.search = href.split("?")[1] ?? "";
    address.listeners.forEach((fn) => fn());
  });
  ranks.mockReset();
  live.handlers = null;
  live.closed = 0;
  sent = [];
  replies = {};
  serve();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: { method: string; body?: string; headers: Record<string, string> }) => {
      const path = url.replace(`/api/mock-draft/${CODE}`, "").replace("/api/mock-draft", "");
      const body = init.body ? JSON.parse(init.body) : {};
      sent.push({ path, body, headers: init.headers });
      const reply =
        path === ""
          ? room()
          : path in replies
            ? await replies[path](body)
            : path === "/pool"
              ? ok(POOL_SNAPSHOT)
              : path === "/boards"
                ? ok({ boardOffer: "member", myBoards: [], staffBoards: [], boardsProblem: null })
                : path === "/heartbeat"
                  ? ok({ version: 5, muted: false })
                  : ok();
      if (!reply) throw new TypeError("offline");
      return { ok: reply.status < 400, status: reply.status, json: async () => reply.body };
    }),
  );
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const PAGE: RoomPageData & { code: string } = {
  code: CODE,
  formats: [FORMAT],
  cpuProfile: getKind("dynasty-startup")!.cpuProfile,
  sourceName: "FF Beacon",
  memberId: "u1",
  memberName: "Jo",
  needsName: false,
  rookieClassYear: 2027,
  trayLayout: { dock: "side", wide: false },
};

async function open(over: Partial<RoomPageData> = {}) {
  await mount(
    createElement(
      MobileNavProvider,
      null,
      createElement(MobileTabBar),
      createElement(
        BreadcrumbLabelProvider,
        null,
        createElement(RoomClient, { ...PAGE, ...over }),
      ),
    ),
  );
  await tick(20);
  await act(async () => (live.handlers as ChannelHandlers | null)?.onJoined());
  await tick(20);
}
const send = async (...events: RoomEvent[]) => {
  await act(async () => events.forEach((next) => (live.handlers as ChannelHandlers).onEvent(next)));
};
/** Every line said from now on. */
async function listen(run: () => Promise<unknown>, ms = 12_000): Promise<string> {
  const lines: string[] = [];
  // What was said while the room opened is not part of it.
  await tick(8000);
  const last = { polite: heard("polite"), assertive: heard("assertive") };
  const note = () => {
    for (const channel of ["polite", "assertive"] as const) {
      const now = heard(channel);
      if (now && last[channel] !== now) lines.push(now);
      last[channel] = now;
    }
  };
  await run();
  for (let at = 0; at < ms; at += 100) {
    await tick(100);
    note();
  }
  return lines.join(" / ");
}
const navs = () => tags("nav").map((el) => el.getAttribute("aria-label"));
const h1s = () => tags("h1").map((el) => el.textContent);
const active = () => fakeDocument.activeElement as unknown as FakeElement;
const press = async (name: string) => {
  await click(button(name));
  await tick(500);
};
/** "Choose" while picking for another team. */
const firstDraft = () => buttonNames().find((name) => /^(Draft|Choose) /.test(name))!;
const noConfirm = { announce: { picks: "all", clock: true, chat: "all", shortcut: true, confirmDraft: false } } as const;

describe("opening", () => {
  it("shows the loading heading, then one h1 with the room's name, without taking focus", async () => {
    await open();
    expect(h1s()).toEqual(["Friday mock"]);
    expect(active()).toBe(fakeDocument.body);
    expect(sent.every((x) => x.headers["x-requested-with"] === "ff-beacon")).toBe(true);
  });

  it("says a failed read in a notice, and tries again on the button", async () => {
    room = () => null;
    await open();
    expect(h1s()).toEqual(["This room did not load"]);
    expect(active().nodeName).toBe("H1");
    serve();
    await press("Try again");
    expect(h1s()).toEqual(["Friday mock"]);
    expect(active().textContent).toBe("Draft");
  });

  it.each([
    ["room_closed", 404, "You cannot open this room"],
    ["signed_out", 401, "You are invited to a mock draft"],
  ])("shows a notice with focus for %s", async (code, status, title) => {
    room = () => no(code, "x", status);
    await open();
    expect(h1s()).toEqual([title]);
    expect(active().textContent).toBe(title);
  });
});

describe("one bottom bar at a time", () => {
  /** The room's links from lg up are one, and its bar or the finished links the other. */
  const roomNavs = () => navs().filter((name) => name === "Room views").length;
  const siteBar = () => tags("a").some((el) => el.getAttribute("href") === "/tools/league-pulse");
  it("keeps the site's bar in the lobby", async () => {
    serve({ room: { status: "lobby" } });
    await open();
    expect(siteBar()).toBe(true);
    expect(roomNavs()).toBe(0);
    expect(buttonNames().filter((name) => name === "Menu")).toHaveLength(1);
  });
  it("draws the room's bar in the draft and gives the site's back at the end", async () => {
    await open();
    expect(siteBar()).toBe(false);
    expect(roomNavs()).toBe(2);
    expect(buttonNames().filter((name) => name === "Menu")).toHaveLength(1);
    await send(pickEvent(6, 1, { nextPickNo: null }));
    await tick(50);
    expect(siteBar()).toBe(true);
    expect(roomNavs()).toBe(2);
    expect(buttonNames().filter((name) => name === "Menu")).toHaveLength(1);
  });
});

describe("lobby", () => {
  const lobby = (over: SnapshotOver = {}) => serve({ ...over, room: { status: "lobby", ...over.room } });

  it("takes a team, reads the room for it, and says it once", async () => {
    const seats = [seatRow(1), ...snapshot().seats.slice(1)];
    lobby({ seats, me: { seat: null, isOwner: false } });
    await open();
    replies["/seat/take"] = () => {
      lobby({ room: { version: 6 }, me: { seat: 1, isOwner: false } });
      return change(6);
    };
    const said = await listen(() => click(buttonNames().includes("Take this team") ? button("Take this team") : take(1)));
    expect(posts("/seat/take")).toEqual([{ seat: 1 }]);
    expect(said.split("You have team 1.").length).toBe(2);
  });
  const take = (_seat: number) => buttonsStarting("Take this team")[0];
  const buttonsStarting = (start: string) =>
    everything().filter((el) => el.nodeName === "BUTTON" && accessibleName(el).startsWith(start));

  it("starts the draft and moves focus from the lobby to the draft, saying it once", async () => {
    lobby();
    await open();
    replies["/start"] = () => {
      serve({ room: { version: 6 } });
      return change(6);
    };
    const start = buttonsStarting("Start")[0];
    start.focus();
    const said = await listen(async () => {
      await click(start);
      const confirm = buttonsStarting("Start").at(-1)!;
      await tick(100);
      if (posts("/start").length === 0) await click(confirm);
    });
    expect(posts("/start")).toHaveLength(1);
    expect(said.split("The draft has started.").length).toBe(2);
    expect(h1s()).toEqual(["Friday mock"]);
    expect(active().textContent).toBe("Draft");
  });

  it("reads the room once for the two events of a swap", async () => {
    lobby();
    await open();
    const before = posts("").length;
    lobby({ room: { version: 7 } });
    const { lastSeenAt: _a, ...one } = seatRow(1, "Sam");
    const { lastSeenAt: _b, ...two } = seatRow(2, "Jo");
    await send(event("seat", 6, { action: "edit", ...one }), event("seat", 7, { action: "edit", ...two }));
    await tick(3000);
    expect(posts("").length).toBe(before + 1);
  });
});

describe("drafting", () => {
  it("sends the pick number on screen and says the pick once", async () => {
    serve({ view: noConfirm, room: { currentPickNo: 1 } });
    await open();
    replies["/pick"] = () => {
      setTimeout(() => (live.handlers as ChannelHandlers).onEvent(pickEvent(6, 1)), 10);
      return change(6);
    };
    const said = await listen(() => click(button(firstDraft())));
    expect(posts("/pick")).toEqual([{ pickNo: 1, entryId: PLAYERS[0].entryId }]);
    expect(said.split(PLAYERS[0].name).length).toBe(2);
    expect(active().textContent).toBe("Available players");
  });

  it("hangs the next picks, the progress line and the pick moment on the band, off for a reader who says so", async () => {
    const has = (mark: string) => everything().some((el) => el.getAttribute(mark) !== null);
    serve({ view: noConfirm, room: { currentPickNo: 1 } });
    await open();
    expect(has("data-draft-path")).toBe(true);
    expect(has("data-draft-progress")).toBe(true);
    expect(has("data-pick-moment")).toBe(false);
    // The draft was already on when this reader came.
    expect(has("data-start-overlay")).toBe(false);
    await send(pickEvent(6, 1));
    await tick(100);
    expect(has("data-pick-moment")).toBe(true);
    await tick(8000);
    expect(has("data-pick-moment")).toBe(false);
  });

  it("says who was taken, once, and shows it", async () => {
    serve({ view: noConfirm });
    await open();
    replies["/pick"] = () => no("player_taken", "server words", 409, { room: { version: 5, currentPickNo: 1 } });
    const line = `${PLAYERS[0].name} was just taken. Pick someone else.`;
    const said = await listen(() => click(button(firstDraft())));
    expect(said.split(line).length).toBe(2);
    expect(text()).toContain(line);
  });

  it("says once that a pick did not go through when nothing answered", async () => {
    serve({ view: noConfirm });
    await open();
    replies["/pick"] = () => null;
    const said = await listen(() => click(button(firstDraft())));
    expect(said.split("That pick did not go through. Try again.").length).toBe(2);
  });

  it("takes a lost answer for a pick when the room shows it was made", async () => {
    serve({ view: noConfirm });
    await open();
    replies["/pick"] = () => {
      serve({ view: noConfirm, room: { version: 6 }, picks: [pickRow(1)] });
      return null;
    };
    const said = await listen(() => click(button(firstDraft())));
    expect(said).not.toContain("did not go through");
  });

  it("picks for an empty team by itself when the owner has Wait on", async () => {
    serve({ settings: { cpuAutopick: false }, picks: [pickRow(1), pickRow(2)], room: { currentPickNo: 3 } });
    await open();
    expect(text()).toContain("Picking for Team 3");
    replies["/pick/for-team"] = () => change(5);
    await click(button(firstDraft()));
    await tick(200);
    expect(posts("/pick/for-team")).toEqual([{ pickNo: 3, entryId: PLAYERS[2].entryId }]);
  });

  it("saves the queue, and puts it back when that fails", async () => {
    await open();
    const name = buttonNames().find((n) => n === `Add ${PLAYERS[0].name} to queue`)!;
    replies["/queue"] = () => no("failed", "x", 503);
    const said = await listen(() => click(button(name)));
    expect(posts("/queue")).toEqual([{ queue: [PLAYERS[0].entryId] }]);
    expect(said).toContain("Your queue was not saved. Try again.");
  });
});

describe("the queue button on a player card", () => {
  it("says what it did once, and keeps focus", async () => {
    await open();
    const { name, playerId } = PLAYERS[0];
    // The button is there even when the rest of the card did not load.
    replies[`/player/${playerId}`] = () => no("failed", "x", 503);
    await click(button(name));
    await tick(500);
    const inCard = () =>
      everything()
        .filter((el) => el.nodeName === "BUTTON" && [`Add ${name} to queue`, `Queued. Press to remove ${name} from queue.`].includes(accessibleName(el)))
        .at(-1)!;
    const own = inCard();
    await act(async () => own.focus());
    expect(count(await listen(() => click(own)), `${name} added to your queue.`)).toBe(1);
    expect(inCard()).toBe(own);
    expect(active()).toBe(own);
    expect(count(await listen(() => click(own)), `${name} removed from your queue.`)).toBe(1);
    expect(active()).toBe(own);
  });
});

describe("news from others", () => {
  it("never moves focus for an event", async () => {
    await open();
    const search = everything().find((el) => el.nodeName === "INPUT")!;
    search.focus();
    await send(pickEvent(6, 1), chatEvent(7, "a"));
    await tick(3000);
    expect(active()).toBe(search);
  });

  it("reads a message once, and not when it is the reader's own", async () => {
    await open();
    const said = await listen(() => send(chatEvent(6, "a"), chatEvent(7, "b", { senderKey: "key-jo", text: "Mine" })));
    expect(said.split("Sam: Hello").length).toBe(2);
    expect(said).not.toContain("Mine");
  });

  it("puts focus on the results link when the draft ends under it", async () => {
    serve({ view: noConfirm });
    await open();
    button("Pause").focus();
    await send(pickEvent(6, 1, { nextPickNo: null }));
    await tick(100);
    const link = everything().find((el) => el.id === SEE_RESULTS_LINK_ID)!;
    expect(active()).toBe(link);
    expect(link.getAttribute("href")).toBe(`/mock-draft/${CODE}/results`);
  });

  it("shows the closed notice with focus when the owner closes the room", async () => {
    await open();
    await send(stateEvent(6, { status: "closed" }));
    await tick(50);
    expect(h1s()).toEqual(["This room is closed"]);
    expect(active().textContent).toBe("This room is closed");
    expect(live.closed).toBeGreaterThan(0);
  });

  it("says live updates are down once, and once that they are back", async () => {
    await open();
    const handlers = live.handlers as ChannelHandlers;
    const down = "Live updates are down. The room checks for new picks every few seconds.";
    const said = await listen(async () => {
      await act(async () => handlers.onDown());
      await act(async () => handlers.onDown());
    });
    expect(said.split(down).length).toBe(2);
    const back = await listen(() => act(async () => handlers.onJoined()));
    expect(back.split("Live updates are back.").length).toBe(2);
    expect(text()).not.toContain(down);
  });
});

describe("the owner", () => {
  const paused = (over: SnapshotOver = {}) =>
    serve({ picks: [pickRow(1), pickRow(2)], ...over, room: { status: "paused", currentPickNo: 3, ...over.room } });

  it.each([
    ["Pause", "live", "/pause"],
    ["Resume", "paused", "/resume"],
  ] as const)("sends %s", async (name, status, path) => {
    serve({ room: { status } });
    await open();
    replies[path] = () => change(5);
    await press(name);
    expect(posts(path)).toEqual([{}]);
  });

  it("says a refused change once, in the server's words", async () => {
    await open();
    replies["/pause"] = () => no("failed", "That did not work. Nothing changed. Try again.", 503);
    const said = await listen(() => click(button("Pause")));
    expect(said.split("That did not work.").length).toBe(2);
  });

  it("pauses before it opens the pick to fix", async () => {
    serve({ picks: [pickRow(1)] });
    await open();
    await press("Room controls");
    replies["/pause"] = () => {
      paused({ room: { version: 6 }, picks: [pickRow(1)] });
      return change(6);
    };
    const fix = buttonNames().find((name) => /fix/i.test(name))!;
    await click(button(fix));
    await tick(3000);
    expect(posts("/pause")).toHaveLength(1);
    expect(buttonNames().some((name) => /change the player/i.test(name))).toBe(true);
  });

  it("changes a made pick through the list, and says the draft is still paused", async () => {
    paused();
    address.search = "view=board";
    await open();
    const edit = buttonNames().find((name) => /^edit/i.test(name))!;
    await press(edit);
    await press(buttonNames().find((name) => /change the player/i.test(name))!);
    expect(address.search).not.toContain("board");
    expect(text()).toContain("New player for pick 1.");
    replies["/pick/change"] = () => change(5);
    const said = await listen(async () => {
      await click(button(firstDraft()));
      await tick(200);
      const confirm = everything().filter((el) => el.nodeName === "BUTTON" && /^(Draft|Choose|Pick)/.test(accessibleName(el))).at(-1)!;
      if (posts("/pick/change").length === 0) await click(confirm);
    });
    expect(posts("/pick/change")).toHaveLength(1);
    expect(posts("/pick/change")[0]).toMatchObject({ entryId: PLAYERS[2].entryId });
    expect(said.split("The draft is still paused.").length).toBe(2);
  });

  it("closes the controls when the draft ends", async () => {
    await open();
    await press("Room controls");
    expect(everything().some((el) => el.getAttribute("role") === "dialog")).toBe(true);
    await send(pickEvent(6, 1, { nextPickNo: null }));
    await tick(600);
    expect(everything().some((el) => el.getAttribute("role") === "dialog")).toBe(false);
  });
});

describe("a team during the draft", () => {
  it("lets a watcher take one, asking for a name first when they have none", async () => {
    serve({ me: { seat: null, isOwner: false, canManage: false, canModerate: false }, seats: [seatRow(1), ...snapshot().seats.slice(1)] });
    await open({ needsName: true });
    await press("Take a team");
    await press(buttonNames().find((name) => name.startsWith("Take over"))!);
    expect(posts("/seat/take")).toHaveLength(0);
    const field = everything().find((el) => el.nodeName === "INPUT" && el.getAttribute("autocomplete") === "nickname")
      ?? everything().filter((el) => el.nodeName === "INPUT").at(-1)!;
    await type(field, "Jo");
    replies["/seat/take"] = () => {
      serve({ room: { version: 6 }, me: { isOwner: false, canManage: false } });
      return change(6);
    };
    const said = await listen(() => fire(tags("form").at(-1)!, "submit"));
    expect(posts("/seat/take")).toEqual([{ seat: 1, displayName: "Jo" }]);
    expect(said).toContain("You have team 1.");
  });

  it("gives control back from the computer, once", async () => {
    const seats = snapshot().seats.map((s) => (s.seat === 1 ? { ...s, autopick: true } : s));
    serve({ seats });
    await open();
    replies["/seat/autopick"] = () => {
      serve({ room: { version: 6 } });
      return change(6);
    };
    const said = await listen(() => click(button("Take back control")));
    expect(posts("/seat/autopick")).toEqual([{ seat: 1, autopick: false }]);
    expect(said.split("You are picking again.").length).toBe(2);
    expect(active().textContent).toBe("Available players");
  });
});

describe("views", () => {
  it("draws one chat panel at a time and keeps what was searched for in the Draft view", async () => {
    await open();
    const search = () => everything().find((el) => el.nodeName === "INPUT" && el.getAttribute("type") === "search");
    await type(search()!, PLAYERS[3].name);
    const fields = () => tags("textarea").length + everything().filter((el) => el.getAttribute("role") === "log").length;
    const inDraft = fields();
    expect(inDraft).toBeGreaterThan(0);
    address.search = "view=chat";
    await act(async () => address.listeners.forEach((fn) => fn()));
    expect(fields()).toBeGreaterThan(0);
    expect(tags("textarea").length).toBeLessThanOrEqual(1);
    expect(search()).toBeUndefined();
    await goTo("");
    expect((search() as unknown as { value: string }).value).toBe(PLAYERS[3].name);
  });

  it("sends a message with an id of its own and shows it once", async () => {
    address.search = "view=chat";
    await open();
    replies["/chat"] = (body) => {
      const line = { messageId: body.messageId as string, seat: 1, senderKey: "key-jo", name: "Jo", badge: null, text: body.text as string, sentAt: new Date().toISOString() };
      (live.handlers as ChannelHandlers).onEvent(chatEvent(6, line.messageId, line));
      return ok({ ...line, own: true });
    };
    const box = tags("textarea")[0] ?? everything().filter((el) => el.nodeName === "INPUT").at(-1)!;
    await type(box, "Good luck");
    const said = await listen(() => fire(tags("form").at(-1)!, "submit"));
    expect(posts("/chat")).toMatchObject([{ text: "Good luck" }]);
    expect(said).not.toContain("Jo: Good luck");
    expect(text().split("Good luck").length).toBe(2);
  });

  it("changes a setting for this reader only", async () => {
    await open();
    await press("Settings");
    replies["/view"] = () => ok({});
    const box = everything().find((el) => el.nodeName === "INPUT" && el.getAttribute("name")?.endsWith("-picks") && (el as unknown as { value: string }).value === "off")!;
    await click(box);
    await tick(50);
    expect(posts("/view")).toEqual([{ picks: "off" }]);
  });
});

const down = "Live updates are down. The room checks for new picks every few seconds.";
const handlers = () => live.handlers as ChannelHandlers;
const goTo = async (search: string) => {
  address.search = search;
  await act(async () => address.listeners.forEach((fn) => fn()));
};
const heading = (name: string) => tags("h2").find((el) => el.textContent === name);
const seatEvent = (v: number, seat: ReturnType<typeof seatRow>, action: "take" | "autopick" | "open") => {
  const { lastSeenAt: _seen, ...rest } = seat;
  return event("seat", v, { action, ...rest });
};
const count = (whole: string, part: string) => whole.split(part).length - 1;

describe("how much an event draws", () => {
  /** Team 3 is on the clock, so a pick by it changes no turn of the reader's. */
  const waiting = { view: noConfirm, picks: [pickRow(1), pickRow(2)], room: { currentPickNo: 3 } };
  const drawn = async (run: () => Promise<unknown>) => {
    draws.count = 0;
    await run();
    await tick(50);
    return draws.count;
  };

  it("leaves the player list alone for chat, the clock and a read with nothing new", async () => {
    serve(waiting);
    await open();
    expect(draws.count).toBeGreaterThan(20);
    expect(await drawn(() => send(chatEvent(6, "a"), chatEvent(7, "b")))).toBe(0);
    expect(await drawn(() => send(stateEvent(8, { deadlineAt: new Date(Date.now() + 30_000).toISOString(), lastPickNo: 2 })))).toBe(0);
    // Each read comes as new objects, with the times people were last here.
    let seen = 0;
    room = () => {
      const now = snapshot({ ...waiting, room: { ...waiting.room, version: 8 } });
      return ok({ ...now, seats: now.seats.map((s) => ({ ...s, lastSeenAt: new Date(Date.now() + (seen += 1)).toISOString() })) });
    };
    await act(async () => handlers().onDown());
    await tick(500);
    const reads = posts("").length;
    expect(await drawn(() => tick(15_000))).toBe(0);
    expect(posts("").length).toBeGreaterThan(reads);
  });

  it("draws a few rows for a pick, not the list", async () => {
    serve(waiting);
    await open();
    const rows = tags("th").filter((el) => el.getAttribute("scope") === "row").length;
    expect(rows).toBeGreaterThanOrEqual(10);
    const count = await drawn(() => send(pickEvent(6, 3)));
    expect(count).toBeGreaterThan(0);
    // The new last row, the strip under the clock and the best available at most.
    expect(count).toBeLessThan(6);
  });

  it("draws nothing of the list while another view is open", async () => {
    serve(waiting);
    address.search = "view=chat";
    await open();
    draws.count = 0;
    await send(chatEvent(6, "a"), pickEvent(7, 3));
    await tick(50);
    expect(tags("table")).toHaveLength(0);
    expect(draws.count).toBeLessThan(5);
  });
});

describe("the draft tray", () => {
  const toggle = () => buttons().find((el) => /draft tray$/.test(accessibleName(el)) && el.hasAttribute("aria-expanded"));
  const title = () => tags("h3").find((el) => el.textContent === "Draft from here")!;
  const wideScreen = () =>
    Object.assign(fakeWindow, {
      matchMedia: (query: string) => ({
        matches: !query.includes("reduced-motion") && !query.includes("max-height"),
        addEventListener: () => {},
        removeEventListener: () => {},
      }),
    });
  afterEach(() => {
    delete (fakeWindow as unknown as Record<string, unknown>).matchMedia;
  });
  beforeEach(() => {
    address.search = "view=board";
    saveLayout.mockReset().mockResolvedValue({ ok: true });
  });

  it("opens on a phone from the board's button, lands on its title, and saves nothing", async () => {
    await open();
    expect(toggle()!.getAttribute("aria-expanded")).toBe("false");
    await press("Go to the draft tray");
    expect(toggle()!.getAttribute("aria-expanded")).toBe("true");
    expect(active() === title()).toBe(true);
    await press("Close draft tray");
    expect(posts("/view")).toEqual([]);
    expect(saveLayout).not.toHaveBeenCalled();
  });

  it("opens a closed tray at the bottom of a large screen too", async () => {
    wideScreen();
    await open({ trayLayout: { dock: "bottom", wide: false } });
    expect(toggle()!.getAttribute("aria-expanded")).toBe("false");
    await press("Go to the draft tray");
    expect(toggle()!.getAttribute("aria-expanded")).toBe("true");
    expect(active() === title()).toBe(true);
    expect(posts("/view")).toEqual([{ trayStop: "half" }]);
  });

  it("starts the room again for another account, and not for a redraw of the same one", async () => {
    let become: (memberId: string) => void = () => {};
    function Page() {
      const [memberId, setMemberId] = useState("u1");
      become = setMemberId;
      return createElement(
        MobileNavProvider,
        null,
        createElement(BreadcrumbLabelProvider, null, createElement(RoomClient, { ...PAGE, memberId })),
      );
    }
    await mount(createElement(Page));
    await tick(20);
    const reads = posts("").length;
    expect(reads).toBeGreaterThan(0);
    const closed = live.closed;
    await act(async () => become("u1"));
    await tick(20);
    expect(posts("")).toHaveLength(reads);
    expect(live.closed).toBe(closed);
    await act(async () => become("u2"));
    await tick(20);
    expect(posts("").length).toBeGreaterThan(reads);
    expect(live.closed).toBeGreaterThan(closed);
  });

  it("is drawn first where the member left it, and saves a change", async () => {
    wideScreen();
    await open({ trayLayout: { dock: "side", wide: true } });
    expect(buttonNames()).toContain("Narrower draft tray");
    await press("To bottom, move draft tray");
    expect(saveLayout.mock.calls).toEqual([[{ dock: "bottom" }]]);
    expect(buttonNames()).toContain("To side, move draft tray");
  });
});

describe("the count of steals", () => {
  const made = [pickRow(1), pickRow(2)];

  it("is not drawn when a finished room has no player list", async () => {
    serve({ picks: made, room: { status: "complete", currentPickNo: null } });
    address.search = "view=board";
    await open();
    expect(text()).not.toMatch(/\d steals/);
  });

  it("is not drawn while the list has failed, and is once it is there", async () => {
    serve({ picks: made });
    address.search = "view=board";
    replies["/pool"] = () => no("failed", "x", 503);
    await open();
    expect(text()).not.toMatch(/\d steals/);
    await unmount();
    replies = {};
    await open();
    expect(text()).toMatch(/0 steals, 0 reaches/);
  });
});

describe("focus when the control under it goes", () => {
  const onAutopick = () => snapshot().seats.map((s) => (s.seat === 1 ? { ...s, autopick: true } : s));

  it("reaches the player list from another view after taking back control", async () => {
    address.search = "view=board";
    serve({ seats: onAutopick() });
    await open();
    replies["/seat/autopick"] = () => {
      serve({ room: { version: 6 } });
      return change(6);
    };
    // The router shows a new address a moment after it changes.
    const now = pushState.getMockImplementation()!;
    pushState.mockImplementation((...args) => void setTimeout(() => void act(async () => now(...args)), 30));
    await click(button("Take back control"));
    // Short steps, because one long one would draw the room only once.
    for (let i = 0; i < 100; i += 1) await tick(20);
    expect(address.search).toContain("view=draft");
    expect(active().textContent).toBe("Available players");
  });

  it("goes to the view heading when the room is handed over from the controls", async () => {
    await open();
    await press("Room controls");
    expect(active()).not.toBe(fakeDocument.body);
    serve({ room: { version: 6, ownerSeat: 2 }, me: { isOwner: false, canManage: false, canModerate: false } });
    await send(stateEvent(6, { newOwnerSeat: 2 }));
    await tick(1000);
    expect(buttonNames()).not.toContain("Room controls");
    expect(active()).toBe(heading("Draft"));
  });

  it("goes to the view heading when someone else takes the last team", async () => {
    const seats = Array.from({ length: 10 }, (_, i) => seatRow(i + 1, i === 2 ? null : `P${i + 1}`));
    serve({ seats, me: { seat: null, isOwner: false, canManage: false, canModerate: false } });
    await open();
    button("Take a team").focus();
    await send(seatEvent(6, seatRow(3, "Kim"), "take"));
    expect(buttonNames()).not.toContain("Take a team");
    expect(active()).toBe(heading("Draft"));
  });

  it("goes to the view heading when the owner turns autopick off for the reader", async () => {
    serve({ seats: onAutopick() });
    await open();
    button("Take back control").focus();
    await send(seatEvent(6, seatRow(1, "Jo"), "autopick"));
    expect(buttonNames()).not.toContain("Take back control");
    expect(active()).toBe(heading("Draft"));
  });

  it("goes to the new view's heading when Back hides the one with focus", async () => {
    await open();
    everything().find((el) => el.nodeName === "INPUT")!.focus();
    await goTo("view=teams");
    expect(active().nodeName).toBe("H2");
    expect(active().textContent).toContain("Teams");
  });

  it("leaves focus alone after a press on plain text", async () => {
    serve({ seats: onAutopick() });
    await open();
    const back = button("Take back control");
    back.focus();
    await fire(tags("h1")[0], "pointerdown");
    await act(async () => back.blur());
    await send(seatEvent(6, seatRow(1, "Jo"), "autopick"));
    expect(active()).toBe(fakeDocument.body);
  });

  it("keeps the button while the player list loads again, then moves to the view", async () => {
    replies["/pool"] = () => null;
    await open();
    const retry = button("Try again");
    let answer!: (reply: Reply) => void;
    replies["/pool"] = () => new Promise((resolve) => (answer = resolve));
    await click(retry);
    expect(button("Loading players")).toBe(retry);
    expect(retry.getAttribute("aria-disabled")).toBe("true");
    expect(active()).toBe(retry);
    await act(async () => answer(ok(POOL_SNAPSHOT)));
    await tick(50);
    expect(buttonNames()).not.toContain("Loading players");
    expect(active()).toBe(heading("Draft"));
  });
});

describe("a failed action is shown as well as said", () => {
  const refused = "That did not work. Nothing changed. Try again.";
  const line = () => tags("p").filter((el) => el.textContent === refused);

  it("shows a refused Pause until the next action, outside every live region", async () => {
    await open();
    replies["/pause"] = () => no("failed", refused, 503);
    const said = await listen(() => click(button("Pause")));
    expect(count(said, refused)).toBe(1);
    expect(line()).toHaveLength(1);
    for (let el: FakeElement | null = line()[0]; el; el = el.parentNode as FakeElement | null) {
      expect(el.getAttribute?.("aria-live") ?? null).toBeNull();
      expect(el.getAttribute?.("role") ?? null).toBeNull();
    }
    replies["/pause"] = () => change(5);
    await press("Pause");
    expect(line()).toHaveLength(0);
  });

  it("does not repeat on the page what a dialog showed", async () => {
    await open();
    await press("Room controls");
    replies["/pause"] = () => no("failed", refused, 503);
    await click(buttonsNamed("Pause").at(-1)!);
    await tick(500);
    expect(line()).toHaveLength(1);
    await press("Close");
    expect(line()).toHaveLength(0);
  });
  const buttonsNamed = (name: string) =>
    everything().filter((el) => el.nodeName === "BUTTON" && accessibleName(el) === name);

  it("shows a refused take back and an unsaved queue", async () => {
    serve({ seats: snapshot().seats.map((s) => (s.seat === 1 ? { ...s, autopick: true } : s)) });
    await open();
    replies["/seat/autopick"] = () => no("failed", refused, 503);
    await press("Take back control");
    expect(line()).toHaveLength(1);
    replies["/queue"] = () => no("failed", "x", 503);
    await press(buttonNames().find((n) => n === `Add ${PLAYERS[0].name} to queue`)!);
    expect(line()).toHaveLength(0);
    expect(tags("p").filter((el) => el.textContent === "Your queue was not saved. Try again.")).toHaveLength(1);
  });
});

describe("chat read aloud only when it is closed", () => {
  const pickLog = () => tags("h3").find((el) => el.textContent === "Pick log");
  const chatList = () => tags("div").find((el) => el.getAttribute("role") === "log");

  it("reads nothing in the Chat view, with the log on the same page, and reads it in the other three", async () => {
    address.search = "view=chat";
    serve({ view: { announce: { picks: "all", clock: true, chat: "when_closed", shortcut: true, confirmDraft: false } } });
    await open();
    expect(chatList()).toBeDefined();
    expect(pickLog()).toBeDefined();
    expect(await listen(() => send(chatEvent(6, "a", { text: "One" })))).not.toContain("Sam: One");
    let version = 6;
    for (const search of ["", "view=board", "view=teams"]) {
      await goTo(search);
      version += 1;
      const words = `Line ${version}`;
      const said = await listen(() => send(chatEvent(version, `m${version}`, { text: words })));
      expect(count(said, `Sam: ${words}`)).toBe(1);
    }
  });

  it("says a pick and a chat line once each with the chat and the log both drawn", async () => {
    address.search = "view=chat";
    serve({ view: { announce: { picks: "all", clock: true, chat: "all", shortcut: true, confirmDraft: false } } });
    await open();
    expect(pickLog()).toBeDefined();
    const said = await listen(() => send(pickEvent(6, 1), chatEvent(7, "a", { text: "Nice one" })));
    expect(count(said, "Sam: Nice one")).toBe(1);
    expect(count(said, PLAYERS[0].name)).toBe(1);
    // Neither of the two is a live region of its own.
    expect(chatList()!.getAttribute("aria-live")).toBe("off");
    const pickList = tags("ol").find((el) => el.getAttribute("aria-label")?.startsWith("Round 1"))!;
    expect(pickList.textContent).toContain(PLAYERS[0].name);
    for (let el: FakeElement | null = pickList; el; el = el.parentNode as FakeElement | null) {
      expect(el.getAttribute?.("aria-live") ?? null).toBeNull();
      expect(["log", "status", "alert"]).not.toContain(el.getAttribute?.("role"));
    }
  });
});

describe("the lobby's live updates and member cards", () => {
  const lobby = (over: SnapshotOver = {}) => serve({ ...over, room: { status: "lobby", ...over.room } });

  it("shows and says a dropped connection once, and not again when the draft starts", async () => {
    lobby();
    await open();
    expect(count(await listen(() => act(async () => handlers().onDown())), down)).toBe(1);
    expect(tags("p").filter((el) => el.textContent === down)).toHaveLength(1);
    serve({ room: { version: 6 } });
    const said = await listen(() => tick(3000));
    expect(heading("Draft")).toBeDefined();
    expect(said).not.toContain("Live updates");
    expect(tags("p").filter((el) => el.textContent === down)).toHaveLength(1);
  });

  it("says nothing about a dropout of two seconds", async () => {
    await open();
    const said = await listen(async () => {
      await act(async () => handlers().onDown());
      await tick(2000);
      expect(tags("p").some((el) => el.textContent === down)).toBe(false);
      await act(async () => handlers().onJoined());
    });
    expect(said).not.toContain("Live updates");
  });

  it("opens a member's card", async () => {
    lobby();
    replies["/member/2"] = () =>
      ok({ name: "Sam", badge: null, avatarUrl: null, memberSince: "March 2026", bio: null, seat: 2, memberKey: "key-sam" });
    await open();
    await press("Sam");
    expect(everything().some((el) => el.getAttribute("role") === "dialog")).toBe(true);
    expect(text()).toContain("March 2026");
  });

  it("takes the order warning out of the address and keeps it on screen", async () => {
    address.search = "order=failed&view=chat";
    lobby();
    await open();
    expect(address.search).toBe("view=chat");
    expect(text()).toContain("Your list order did not change.");
  });
});

describe("a finished room", () => {
  const picks = [pickRow(1), pickRow(2)];
  const isPlayer = (name: string) => PLAYERS.some((player) => name.includes(player.name));

  it("has no player buttons that would open nothing", async () => {
    address.search = "view=board";
    serve({ room: { status: "complete", currentPickNo: null }, picks });
    await open();
    expect(text()).toContain(PLAYERS[0].name);
    expect(buttonNames().filter(isPlayer)).toEqual([]);
  });

  it("takes them away when the draft ends with the list still held", async () => {
    address.search = "view=board";
    serve({ picks });
    await open();
    expect(buttonNames().filter(isPlayer).length).toBeGreaterThan(0);
    await send(pickEvent(6, 3, { nextPickNo: null }));
    await tick(100);
    expect(buttonNames().filter(isPlayer)).toEqual([]);
  });

  it("counts unread chat in the phone's links too", async () => {
    serve({ room: { status: "complete", currentPickNo: null }, picks });
    await open();
    await send(chatEvent(6, "a"));
    await tick(50);
    const links = tags("a").filter((el) => el.getAttribute("href")?.includes("view=chat"));
    expect(links.map((el) => el.textContent)).toEqual(["Chat and log 1 new", "Chat and log 1 new"]);
  });
});

describe("chat in the lobby", () => {
  const lobby = (over: SnapshotOver = {}) => serve({ ...over, room: { status: "lobby", ...over.room } });
  const messageField = () => tags("input").find((el) => accessibleName(el) === "Message");

  it("shows the messages and the form, and reads a new one once", async () => {
    lobby();
    await open();
    expect(heading("Chat")).toBeDefined();
    expect(messageField()).toBeDefined();
    const said = await listen(() => send(chatEvent(6, "a", { text: "Hi all" })));
    expect(count(said, "Sam: Hi all")).toBe(1);
    expect(text()).toContain("Hi all");
    await press("Go to chat, 1 new");
    expect(active().textContent).toBe("Chat");
  });

  it("sends a message", async () => {
    lobby();
    await open();
    replies["/chat"] = (body) =>
      ok({ messageId: body.messageId, seat: 1, senderKey: "key-jo", name: "Jo", badge: null, text: body.text, sentAt: new Date().toISOString(), own: true });
    await type(messageField()!, "Good luck");
    await fire(tags("form").at(-1)!, "submit");
    await tick(100);
    expect(posts("/chat")).toMatchObject([{ text: "Good luck" }]);
  });

  it("has the reader's own settings, so chat speech can be turned off", async () => {
    lobby();
    await open();
    await press("Your room settings");
    expect(text()).toContain("Read chat aloud");
  });

  it("is left out when chat is off, and asks a visitor without a team in a drafters only room", async () => {
    lobby({ settings: { chat: false } });
    await open();
    expect(messageField()).toBeUndefined();
    expect(buttonNames()).not.toContain("Go to chat");
    await unmount();
    lobby({ settings: { watch: "seated" }, me: { seat: null, isOwner: false, canManage: false, canModerate: false } });
    await open();
    expect(messageField()).toBeUndefined();
    expect(text()).toContain("Only people with a team can write in this room.");
  });
});

describe("chat after the finish", () => {
  const MINUTE = 60_000;
  const finished = (ago: number, over: SnapshotOver = {}) =>
    serve({
      ...over,
      room: { status: "complete", currentPickNo: null, completedAt: new Date(Date.now() - ago).toISOString(), ...over.room },
    });
  const messageField = () => tags("input").find((el) => accessibleName(el) === "Message");
  const closedLine = () => tags("p").filter((el) => el.textContent?.startsWith("Chat is closed."));

  it("says until when it is open, then closes and says so once", async () => {
    vi.setSystemTime("2027-01-05T18:00:00Z");
    finished(29 * MINUTE);
    await open();
    expect(text()).toMatch(/Chat is open until 1:01\sPM EST\./);
    expect(description(messageField()!)).toMatch(/Chat is open until/);
    const said = await listen(() => tick(MINUTE));
    expect(count(said, "Chat is closed.")).toBe(1);
    expect(messageField()).toBeUndefined();
    expect(closedLine()).toHaveLength(1);
  });

  it("moves focus from the form to the closed line, which is then not said as well", async () => {
    finished(29 * MINUTE);
    await open();
    messageField()!.focus();
    const said = await listen(() => tick(MINUTE));
    expect(active().textContent).toBe("Chat is closed.");
    expect(said).not.toContain("Chat is closed.");
  });

  it("goes by the server's clock and the admin's minutes", async () => {
    finished(4 * MINUTE, { room: { chatAfterFinishMinutes: 5 }, serverNow: new Date(Date.now() + 2 * MINUTE).toISOString() });
    await open();
    expect(closedLine()).toHaveLength(1);
  });

  it("takes the server's word that it closed, and keeps what was not sent in words", async () => {
    finished(20 * MINUTE);
    await open();
    replies["/chat"] = () => no("chat_closed", "Chat is closed for this draft. Your message was not sent.");
    await type(messageField()!, "Well played");
    messageField()!.focus();
    const said = await listen(() => fire(tags("form").at(-1)!, "submit"));
    expect(active().textContent).toBe("Chat is closed. Your message was not sent.");
    expect(said).not.toContain("closed");
    expect(messageField()).toBeUndefined();
  });

  it("lets someone who comes after it closed read, and says nothing about it", async () => {
    finished(31 * MINUTE, {
      chat: [{ messageId: "m1", seat: 2, senderKey: "key-sam", name: "Sam", badge: null, text: "Good game", sentAt: new Date().toISOString(), own: false }],
    });
    await open();
    expect(text()).toContain("Good game");
    expect(closedLine()).toHaveLength(1);
    expect(heard("polite")).not.toContain("Chat is closed");
  });

  it("has no form for someone who was not in the draft", async () => {
    finished(MINUTE, { view: { memberKey: null }, me: { seat: null, isOwner: false, canManage: false, canModerate: false } });
    await open();
    expect(messageField()).toBeUndefined();
    expect(text()).toContain("Only people who were in this draft can write here.");
  });
});

describe("chat history is never new", () => {
  const old = Array.from({ length: 5 }, (_, i) => ({
    messageId: `old${i}`,
    seat: 2,
    senderKey: "key-sam",
    name: "Sam",
    badge: null,
    text: `Old line ${i}`,
    sentAt: new Date().toISOString(),
    own: false,
  }));
  const visitor = { seat: null, isOwner: false, canManage: false, canModerate: false, channel: null };
  const freshOnly = async (version: number) => {
    const said = await listen(() => send(chatEvent(version, "new", { text: "Fresh line" })));
    expect(count(said, "Sam: Fresh line")).toBe(1);
    expect(buttonNames()).toContain("Go to chat, 1 new");
  };

  it("after taking a team in a drafters only lobby", async () => {
    const seats = [seatRow(1), ...snapshot().seats.slice(1)];
    serve({ seats, settings: { watch: "seated" }, me: visitor, room: { status: "lobby" } });
    await open();
    replies["/seat/take"] = () => {
      serve({
        settings: { watch: "seated" },
        me: { seat: 1, isOwner: false, canManage: false, canModerate: false },
        room: { status: "lobby", version: 6 },
        chat: old,
      });
      return change(6);
    };
    const said = await listen(async () => {
      await click(everything().find((el) => el.nodeName === "BUTTON" && accessibleName(el).startsWith("Take this team"))!);
      await tick(100);
      await act(async () => (live.handlers as ChannelHandlers | null)?.onJoined());
    });
    expect(text()).toContain("Old line 0");
    expect(said).not.toContain("Old line");
    expect(said).not.toContain("new chat messages");
    expect(buttonNames()).toContain("Go to chat");
    await freshOnly(7);
  });

  it("when chat is switched back on", async () => {
    serve({ settings: { chat: false }, room: { status: "lobby" } });
    await open();
    serve({ room: { status: "lobby", version: 6 }, chat: old });
    const said = await listen(() => send(stateEvent(6, { status: "lobby", settings: { chat: true } })));
    expect(text()).toContain("Old line 0");
    expect(said).not.toContain("Old line");
    expect(said).not.toContain("new chat messages");
    expect(buttonNames()).toContain("Go to chat");
    await freshOnly(7);
  });

  it("when chat is switched back on during the draft", async () => {
    serve({ settings: { chat: false } });
    await open();
    serve({ room: { version: 6 }, chat: old });
    const said = await listen(async () => {
      await send(stateEvent(6, { settings: { chat: true }, lastPickNo: null }));
      await tick(100);
      await act(async () => (live.handlers as ChannelHandlers).onJoined());
    });
    expect(said).not.toContain("Old line");
    expect(said).not.toContain("new chat messages");
  });
});

describe("the finished room", () => {
  const finished = (over: SnapshotOver = {}) =>
    serve({
      ...over,
      room: { status: "complete", currentPickNo: null, completedAt: new Date(Date.now() - 29 * 60_000).toISOString() },
    });
  const messageField = () => tags("input").find((el) => accessibleName(el) === "Message");

  it("says that a message still being typed at the lock was not sent", async () => {
    finished();
    await open();
    await type(messageField()!, "One last thing");
    // Focus elsewhere, so the line is spoken and not only read on focus.
    fakeDocument.body.focus();
    const said = await listen(() => tick(60_000));
    const words = "Chat is closed. Your message was not sent.";
    expect(count(said, words)).toBe(1);
    expect(tags("p").filter((el) => el.textContent === words)).toHaveLength(1);
  });

  it("keeps a setting here for someone with no view of their own", async () => {
    finished({ view: { memberKey: null }, me: { seat: null, isOwner: false, canManage: false, canModerate: false } });
    await open();
    await press("Settings");
    // All messages, Only when chat is closed, Off.
    await click(tags("input").filter((el) => el.getAttribute("name")?.endsWith("-chat"))[2]);
    await tick(500);
    expect(posts("/view")).toEqual([]);
    const said = await listen(() => send(chatEvent(6, "a", { text: "Good game" })));
    expect(said).not.toContain("Good game");
  });
});

describe("when the owner removes the reader", () => {
  const notOwner = { isOwner: false, canManage: false, canModerate: false };

  it("leaves the room and its channel at once, and says so once with focus on the heading", async () => {
    serve({ room: { ownerSeat: 2 }, me: notOwner });
    await open();
    const asked = sent.length;
    const closedBefore = live.closed;
    const said = await listen(() => send(seatEvent(6, seatRow(1), "open")));
    expect(count(said, "The room owner removed you from this room.")).toBe(1);
    expect(said).not.toContain("You are watching now");
    expect(h1s()).toEqual(["You were removed from this room"]);
    expect(active().textContent).toBe("You were removed from this room");
    expect(text()).toContain("it is permanent");
    expect(live.closed).toBeGreaterThan(closedBefore);
    await tick(120_000);
    expect(sent).toHaveLength(asked);
  });

  it("keeps the room open for staff, who may still moderate", async () => {
    serve({ room: { ownerSeat: 2 }, me: { ...notOwner, canModerate: true } });
    await open();
    serve({ room: { version: 6, ownerSeat: 2 }, me: { ...notOwner, canModerate: true, seat: null, channel: null } });
    await send(seatEvent(6, seatRow(1), "open"));
    await tick(1000);
    expect(h1s()).not.toContain("You were removed from this room");
  });
});

describe("why the room is gone", () => {
  const gone = async (over: SnapshotOver) => {
    serve(over);
    await open();
    room = () => no("room_closed", "x", 404);
    await act(async () => handlers().onJoined());
    await tick(50);
    return h1s();
  };
  const watcher = { seat: null, isOwner: false, canManage: false, canModerate: false };

  it("says drafters only to a watcher of such a room", async () => {
    expect(await gone({ settings: { watch: "seated" }, me: watcher })).toEqual(["This room is for drafters only"]);
    expect(active().textContent).toBe("This room is for drafters only");
    expect(text()).toContain("The room owner turned off watching.");
  });

  it.each([
    ["a drafter in it", { settings: { watch: "seated" }, me: { ...watcher, seat: 1 } }],
    ["a watcher of an open room", { me: watcher }],
  ] as [string, SnapshotOver][])("does not guess for %s", async (_name, over) => {
    expect(await gone(over)).toEqual(["You cannot open this room"]);
    expect(text()).toContain("the room owner may have removed you");
    expect(text()).toContain("Ask the person who invited you.");
  });

  it("tells a member who was in the room that they were signed out", async () => {
    await open();
    const said = await listen(() => act(async () => handlers().onSignedOut()));
    const words = "You were signed out. Sign in to go back to your draft.";
    expect(count(said, words)).toBe(1);
    expect(tags("p").filter((el) => el.textContent === words)).toHaveLength(1);
  });

  it("gives the server's reason when it was asked too often", async () => {
    room = () => no("rate_limited", "Slow down. Try again in a minute.", 429);
    await open();
    expect(text()).toContain("Slow down. Try again in a minute.");
    expect(text()).not.toContain("Check your connection");
  });
});

it("names the team that was asked for when the room could not be read after", async () => {
  serve({ me: { seat: null, isOwner: false, canManage: false, canModerate: false }, seats: [seatRow(1), ...snapshot().seats.slice(1)] });
  await open();
  await press("Take a team");
  replies["/seat/take"] = () => {
    room = () => no("failed", "x", 503);
    return change(6);
  };
  const said = await listen(() => click(button(buttonNames().find((name) => name.startsWith("Take over"))!)));
  expect(said).toContain("You have team 1.");
});
