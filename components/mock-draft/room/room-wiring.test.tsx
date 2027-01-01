import { heard, mount } from "./room-test-dom";
import { tick, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BreadcrumbLabelProvider } from "@/components/app-shell/breadcrumb-label";
import { MobileNavProvider } from "@/components/app-shell/sidebar-state";
import { getKind } from "@/lib/mock-draft/kinds";
import {
  CODE,
  FORMAT,
  PLAYERS,
  POOL_SNAPSHOT,
  chatEvent,
  pickRow,
  snapshot,
  type SnapshotOver,
} from "@/lib/mock-draft/room-fixtures";
import type { ChatPanelProps } from "../chat/chat-panel";
import type { DraftViewProps } from "../draft/draft-view";
import type { LobbyProps } from "../lobby/lobby";
import type { SetupEditProps } from "../setup/setup-form";
import type { FixPickDialogProps } from "../owner/fix-pick-dialog";
import type { OwnerControlsProps } from "../owner/owner-controls";
import { RoomClient } from "./room-client";

/** Every callback of the big parts, called as they call it, and what it sends. */

const parts = vi.hoisted(() => ({}) as Record<string, unknown>);
const stub = vi.hoisted(() => (name: string) => (props: unknown) => {
  parts[name] = props;
  return null;
});
vi.mock("../owner/owner-controls", () => ({ OwnerControls: stub("owner") }));
vi.mock("../owner/fix-pick-dialog", async (load) => ({ ...(await load<object>()), FixPickDialog: stub("fix") }));
vi.mock("../lobby/lobby", () => ({ Lobby: stub("lobby") }));
vi.mock("../setup/setup-form", () => ({ SetupForm: stub("setup") }));
vi.mock("../draft/draft-view", () => ({ DraftView: stub("draft") }));
vi.mock("../chat/chat-panel", async (load) => ({ ...(await load<object>()), ChatPanel: stub("chat") }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/mock-draft/abcde12345",
  useSearchParams: () => new URLSearchParams(address.search),
}));
const address = vi.hoisted(() => ({ search: "" }));
const ranks = vi.hoisted(() => vi.fn());
vi.mock("@/app/mock-draft/actions", () => ({ formatRanksAction: ranks }));
vi.mock("@/lib/mock-draft/room-channel", () => ({ openRoomChannel: () => ({ wake: () => {}, close: () => {} }) }));

type Body = Record<string, unknown>;
let sent: { path: string; body: Body }[];
let serveRoom: SnapshotOver;
let reply: (path: string, body: Body) => { status: number; body: unknown } | undefined;

beforeEach(() => {
  vi.useFakeTimers();
  for (const key of Object.keys(parts)) delete parts[key];
  address.search = "";
  sent = [];
  serveRoom = { picks: [pickRow(1), pickRow(2)] };
  reply = () => undefined;
  ranks.mockReset();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: { body?: string }) => {
      const path = url.replace(`/api/mock-draft/${CODE}`, "");
      const body: Body = init.body ? JSON.parse(init.body) : {};
      sent.push({ path, body });
      const data =
        path === "" ? snapshot(serveRoom) : path === "/pool" ? POOL_SNAPSHOT : { version: 5, muted: false };
      const answer = reply(path, body) ?? { status: 200, body: { ok: true, data } };
      return { ok: answer.status < 400, status: answer.status, json: async () => answer.body };
    }),
  );
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function open() {
  await mount(
    createElement(
      MobileNavProvider,
      null,
      createElement(
        BreadcrumbLabelProvider,
        null,
        createElement(RoomClient, {
          code: CODE,
          formats: [FORMAT],
          cpuProfile: getKind("dynasty-startup")!.cpuProfile,
          sourceName: "FF Beacon",
          memberId: "u1",
          memberName: "Jo",
          needsName: false,
          rookieClassYear: 2027,
          trayLayout: { dock: "side", wide: false },
        }),
      ),
    ),
  );
  await tick(50);
}
const part = <T,>(name: string) => parts[name] as T;
const run = async <T,>(fn: () => T | Promise<T>): Promise<T> => {
  let out!: T;
  await act(async () => {
    const pending = Promise.resolve(fn());
    await vi.advanceTimersByTimeAsync(100);
    out = await pending;
  });
  return out;
};
const posted = (path: string) => sent.filter((x) => x.path === path).map((x) => x.body);
const refuse = (code: string, error = "Server words.", status = 409) => ({
  status,
  body: { ok: false, code, error },
});

describe("room controls", () => {
  it.each<[string, (o: OwnerControlsProps) => void, string, Body]>([
    ["pause", (o) => o.onPause(), "/pause", {}],
    ["resume", (o) => o.onResume(), "/resume", {}],
    ["restart the clock", (o) => o.onRestartClock(), "/reset-clock", {}],
    ["settings", (o) => o.onChangeSettings({ pickTimerSeconds: 30 }), "/live-settings", { pickTimerSeconds: 30 }],
    ["computer pick", (o) => o.onComputerPick(), "/pick/computer", { pickNo: 3 }],
    ["undo", (o) => o.onUndoLast(2), "/pick/undo", { pickNo: 2 }],
    ["autopick", (o) => o.onSetAutopick(2, true), "/seat/autopick", { seat: 2, autopick: true }],
    ["open a team", (o) => o.onOpenSeat(2), "/seat/open", { seat: 2, displayName: "Sam" }],
    ["hand over", (o) => o.onMakeOwner(2), "/hand-over", { seat: 2, displayName: "Sam" }],
    ["close", (o) => o.onCloseRoom(), "/close", {}],
  ])("sends %s", async (_name, call, path, body) => {
    await open();
    await run(() => call(part("owner")));
    expect(posted(path)).toEqual([body]);
    expect(part<OwnerControlsProps>("owner")).toMatchObject({ busy: null, problem: null });
  });

  it("names a newer pick when an undo came too late", async () => {
    await open();
    reply = (path) => (path === "/pick/undo" ? refuse("pick_moved") : undefined);
    await run(() => part<OwnerControlsProps>("owner").onUndoLast(2));
    expect(part<OwnerControlsProps>("owner").problem).toBe("Another pick was just made. Nothing was removed.");
  });

  it("offers the server's last pick for undo, not a changed one with a newer number", async () => {
    serveRoom = { picks: [pickRow(1, { seq: 9, changed: true }), pickRow(2)], room: { lastPickNo: 2 } };
    await open();
    const last = part<OwnerControlsProps>("owner").lastPick;
    expect(last).toEqual({ pickNo: 2, name: PLAYERS[1].name });
    await run(() => part<OwnerControlsProps>("owner").onUndoLast(last!.pickNo));
    expect(posted("/pick/undo")).toEqual([{ pickNo: 2 }]);
  });

  it("sends one request at a time", async () => {
    await open();
    await run(() => {
      part<OwnerControlsProps>("owner").onPause();
      part<OwnerControlsProps>("owner").onPause();
    });
    expect(posted("/pause")).toHaveLength(1);
  });

  it("is not there for a member without the rights", async () => {
    address.search = "view=chat";
    serveRoom = { ...serveRoom, me: { isOwner: false, canManage: false, canModerate: false } };
    await open();
    expect(parts.owner).toBeUndefined();
    expect(parts.fix).toBeUndefined();
    expect(part<ChatPanelProps>("chat").onRemove).toBeUndefined();
  });
});

describe("fixing a pick", () => {
  it.each([
    ["onRemove", "/pick/remove"],
    ["onRewind", "/pick/roll-back"],
  ] as const)("%s sends the pick", async (name, path) => {
    serveRoom = { ...serveRoom, room: { status: "paused" } };
    await open();
    await run(() => part<FixPickDialogProps>("fix")[name](1));
    expect(posted(path)).toEqual([{ pickNo: 1 }]);
    await tick(3000);
    expect(heard()).toContain("The draft is still paused.");
  });
});

describe("lobby", () => {
  beforeEach(() => {
    serveRoom = { room: { status: "lobby" } };
  });

  it.each<[string, (l: LobbyProps) => unknown, string, Body]>([
    ["leave", (l) => l.onLeaveSeat(), "/seat/leave", {}],
    ["team name", (l) => l.onSaveTeamName("Aces"), "/seat/rename", { teamName: "Aces" }],
    ["plan", (l) => l.onPlanChange(4, "rebuild"), "/seat/plan", { seat: 4, plan: "rebuild" }],
    ["start", (l) => l.onStart(), "/start", {}],
    ["open", (l) => l.onOpenSeat(2, "Sam"), "/seat/open", { seat: 2, displayName: "Sam" }],
    ["hand over", (l) => l.onHandOver(2, "Sam"), "/hand-over", { seat: 2, displayName: "Sam" }],
    ["close", (l) => l.onCloseRoom(), "/close", {}],
  ])("sends %s and answers true", async (_name, call, path, body) => {
    await open();
    expect(await run(() => call(part("lobby")))).toBe(true);
    expect(posted(path)).toEqual([body]);
  });

  it("sends the whole order when a team moves", async () => {
    await open();
    await run(() => part<LobbyProps>("lobby").onMoveSeat(1, 2));
    expect(posted("/seat/order")).toEqual([{ from: [2, 1, 3, 4, 5, 6, 7, 8, 9, 10] }]);
  });

  it("hands back the server's words and does not say them", async () => {
    await open();
    await tick(8000);
    const before = heard();
    reply = (path) => (path === "/start" ? refuse("starting") : undefined);
    expect(await run(() => part<LobbyProps>("lobby").onStart())).toEqual({ problem: "Server words." });
    await tick(3000);
    expect(heard()).toBe(before);
  });

  it.each([
    ["seat_taken", "taken"],
    ["name_needed", "name_needed"],
    ["name_not_allowed", "name_blocked"],
  ])("answers %s for a team as %s", async (code, answer) => {
    await open();
    reply = (path) => (path === "/seat/take" ? refuse(code) : undefined);
    expect(await run(() => part<LobbyProps>("lobby").onTakeSeat(3))).toBe(answer);
  });

  it("saves changed settings, with each refused one named", async () => {
    await open();
    const close = vi.fn();
    const form = part<LobbyProps>("lobby").renderSettings!(close) as unknown as { props: SetupEditProps };
    expect(form.props).toMatchObject({ mode: "edit", peopleCount: 2, rookieClassYear: 2027 });
    expect(await run(() => form.props.onSave({ teams: 12 }))).toEqual({ ok: true });
    expect(posted("/settings")).toEqual([{ teams: 12 }]);
    const errors = [{ field: "rounds", message: "Too many." }];
    reply = () => ({ status: 400, body: { ok: false, code: "invalid_input", error: "Look.", errors } });
    expect(await run(() => form.props.onSave({ rounds: 99 }))).toMatchObject({ ok: false, message: "Look.", errors });
  });

  it("passes on that the list order was not saved", async () => {
    address.search = "order=failed";
    await open();
    expect(part<LobbyProps>("lobby").orderFailed).toBe(true);
  });
});

describe("the reader's list", () => {
  const draft = () => part<DraftViewProps>("draft");

  it("saves an order and shows what the server saved", async () => {
    await open();
    reply = (path) =>
      path === "/order"
        ? { status: 200, body: { ok: true, data: { ...snapshot().me.view, orderId: "adp" } } }
        : undefined;
    expect(await run(() => draft().order.onChoose({ id: "adp" }) as Promise<boolean>)).toBe(true);
    expect(posted("/order")).toEqual([{ id: "adp" }]);
    expect(draft().order.choice).toEqual({ id: "adp" });
    reply = () => refuse("failed");
    expect(await run(() => draft().order.onChoose({ id: "name" }) as Promise<boolean>)).toBe(false);
    expect(draft().order.choice).toEqual({ id: "adp" });
  });

  it("reads the ranks of another format once", async () => {
    ranks.mockResolvedValue({ ok: true, ranks: [["x", 1]] });
    serveRoom = { view: { orderFormatSlug: "other" } };
    await open();
    await tick(50);
    expect(ranks).toHaveBeenCalledExactlyOnceWith("other");
    expect(draft().formatRanks?.get("x")).toBe(1);
  });

  it("sends only the newest of several quick queue changes, one after another", async () => {
    await open();
    await run(() => {
      draft().onQueueChange([PLAYERS[4].entryId]);
      draft().onQueueChange([PLAYERS[4].entryId, PLAYERS[5].entryId]);
      draft().onQueueChange([PLAYERS[5].entryId]);
    });
    expect(posted("/queue")).toEqual([{ queue: [PLAYERS[4].entryId] }, { queue: [PLAYERS[5].entryId] }]);
    expect(draft().queue).toEqual([PLAYERS[5].entryId]);
  });
});

describe("chat", () => {
  const chat = () => part<ChatPanelProps>("chat");
  const line = (() => {
    const { v: _v, ...rest } = chatEvent(1, "m1").payload as unknown as { v: number } & Record<string, unknown>;
    return { ...rest, own: false } as unknown as NonNullable<SnapshotOver["chat"]>[number];
  })();
  beforeEach(() => {
    // The Draft view, a stub here, is what draws the panel beside the list.
    address.search = "view=chat";
    serveRoom = { ...serveRoom, chat: [line] };
  });

  it("reports, removes, mutes and unmutes by message", async () => {
    await open();
    expect(await run(() => chat().onReport("m1"))).toBe(true);
    expect(chat().reportedIds?.has("m1")).toBe(true);
    expect(await run(() => chat().onMute!("m1"))).toBe(true);
    expect(chat().mutedKeys?.has("key-sam")).toBe(true);
    expect(await run(() => chat().onUnmute!("m1"))).toBe(true);
    expect(chat().mutedKeys?.has("key-sam")).toBe(false);
    expect(await run(() => chat().onRemove!("m1"))).toBe(true);
    for (const path of ["/chat/report", "/chat/mute", "/chat/unmute", "/chat/remove"]) {
      expect(posted(path)).toEqual([{ messageId: "m1" }]);
    }
  });

  it.each([
    ["rate_limited", "x", "rate_limited"],
    ["filtered", "x", "filtered"],
    ["muted", "x", "muted"],
    ["failed", "x", "failed"],
    ["failed", "Chat is not working right now. Your message was not sent.", { problem: "Chat is not working right now. Your message was not sent." }],
    ["chat_off", "Chat is off.", { problem: "Chat is off." }],
  ])("answers a refused message %s", async (code, words, answer) => {
    await open();
    reply = (path) => (path === "/chat" ? refuse(code, words) : undefined);
    expect(await run(() => chat().onSend("Hi", "m2"))).toEqual(answer);
    expect(chat().blocked ?? null).toBe(code === "muted" ? "muted" : null);
  });

  it("counts a message someone else removed as removed", async () => {
    await open();
    reply = (path) => (path === "/chat/remove" ? refuse("message_not_found") : undefined);
    expect(await run(() => chat().onRemove!("m1"))).toBe(true);
  });
});
