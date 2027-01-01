import { button, buttonNames, everything, heard, mount, settle, tags, text } from "../room/room-test-dom";
import { fakeDocument, FakeEvent, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { accessibleName, click, description, fire, tick, type, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act, createElement, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getKind } from "@/lib/mock-draft/kinds";
import type { RoomSettings, Seat } from "@/lib/mock-draft/types";
import { member, seat } from "../board/board-fixtures";
import { Lobby, seatChangeLines, settingRows, type LobbyProps } from "./lobby";

// With a card host, a member's name is a button.
vi.mock("../card-host", () => ({ useCardHost: () => ({ openMember: () => {} }) }));

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const settings = (over: Partial<RoomSettings> = {}): RoomSettings => ({
  ...getKind("dynasty-startup")!.defaults,
  roomName: "Jo's mock draft",
  draftKind: "dynasty-startup",
  lineup: { QB: 1, RB: 2, WR: 3, TE: 1, FLEX: 1, SUPER_FLEX: 1, K: 0, DEF: 0 },
  teams: 12,
  rounds: 20,
  draftOrder: "snake",
  seatOrder: "random",
  cpuAutopick: true,
  chat: true,
  ...over,
});

const SEATS: Seat[] = [member(1, "Jo"), seat(2), seat(3)];

const props = (over: Partial<LobbyProps> = {}): LobbyProps => ({
  settings: settings(),
  seats: SEATS,
  mySeat: null,
  isOwner: false,
  ownerName: "Jo",
  formatName: "Superflex",
  rookieClassYear: 2027,
  roomUrl: "https://ffbeacon.com/mock-draft/ABC",
  needsName: false,
  onTakeSeat: vi.fn(async () => "ok" as const),
  onLeaveSeat: vi.fn(async () => true),
  onSaveTeamName: vi.fn(async () => true),
  onMoveSeat: vi.fn(async () => true),
  onPlanChange: vi.fn(),
  onOpenSeat: vi.fn(async () => true),
  onHandOver: vi.fn(async () => true),
  onCloseRoom: vi.fn(async () => true),
  onStart: vi.fn(async () => true),
  ...over,
});

/** A lobby whose props a test can change, as the shell would. */
let change: (over: Partial<LobbyProps>) => void = () => {};
function Holder({ initial }: { initial: LobbyProps }) {
  const [state, setState] = useState(initial);
  change = (over) => setState((now) => ({ ...now, ...over }));
  return createElement(Lobby, state);
}
const open = (over: Partial<LobbyProps> = {}) => mount(createElement(Holder, { initial: props(over) }));
const update = (over: Partial<LobbyProps>) => act(async () => change(over));
const active = () => fakeDocument.activeElement as unknown as FakeElement;

describe("Lobby", () => {
  it("has one h1, the invite link and the teams in words", async () => {
    await open();
    expect(tags("h1").map((el) => el.textContent)).toEqual(["Jo's mock draft"]);
    expect(tags("h2").map((el) => el.textContent)).toEqual(["Invite people", "Teams", "Room settings"]);
    expect(text()).toContain("1 of 3 teams taken. Empty teams are drafted by the computer.");
    expect(text()).toContain("Computer team if nobody joins");
    expect(text()).toContain("Waiting for Jo to start.");
    expect(tags("input")[0]!.getAttribute("value")).toBe("https://ffbeacon.com/mock-draft/ABC");
    expect(buttonNames()).toContain("Copy link to this room");
    expect(buttonNames()).toContain("Take this team, team 2");
    expect(buttonNames()).not.toContain("Start the draft");
    expect(buttonNames()).not.toContain("Change settings");
  });

  it("says who picks when Wait is chosen and names a missing owner", async () => {
    await open({ settings: settings({ cpuAutopick: false }), ownerName: null });
    expect(text()).toContain("The room owner picks for empty teams.");
    expect(text()).toContain("The room owner picks if nobody joins");
    expect(text()).toContain("Waiting for the room owner to start.");
  });

  it("claims a team, then focuses Leave team and says so", async () => {
    const onTakeSeat = vi.fn(async () => "ok" as const);
    await open({ onTakeSeat });
    await click(button("Take this team, team 2"));
    expect(onTakeSeat).toHaveBeenCalledWith(2, undefined);
    await update({ mySeat: 2, seats: [SEATS[0]!, member(2, "Sam"), SEATS[2]!] });
    await settle();
    expect(active().textContent).toBe("Leave team");
    expect(heard()).toBe("You have team 2.");
  });

  it("says who took a team", async () => {
    await open();
    await update({ seats: [SEATS[0]!, member(2, "Sam"), SEATS[2]!] });
    await settle();
    expect(heard()).toBe("Sam took team 2.");
  });

  it("recovers focus from the page body", async () => {
    await open();
    button("Take this team, team 2").focus();
    fakeDocument.activeElement = fakeDocument.body;
    await update({ seats: [SEATS[0]!, member(2, "Sam"), SEATS[2]!] });
    expect(accessibleName(active())).toBe("Take this team, team 3");
    button("Take this team, team 3").focus();
    fakeDocument.activeElement = fakeDocument.body;
    await update({ seats: [SEATS[0]!, member(2, "Sam"), member(3, "Al")] });
    expect(active().textContent).toBe("Teams");
  });

  it("says a taken team was taken", async () => {
    await open({ onTakeSeat: vi.fn(async () => "taken" as const) });
    await click(button("Take this team, team 2"));
    await settle();
    expect(text()).toContain("Someone just took that team. Pick another.");
  });

  it("asks for a name first and shows a blocked one", async () => {
    const onTakeSeat = vi.fn(async () => "name_blocked" as const);
    await open({ needsName: true, onTakeSeat });
    await click(button("Take this team, team 2"));
    await settle();
    expect(onTakeSeat).not.toHaveBeenCalled();
    expect(text()).toContain("Choose a name");
    const form = tags("form")[0]!;
    await fire(form, "submit");
    expect(text()).toContain("Enter a name.");
    const input = tags("input").find((el) => el.getAttribute("maxlength") === "30")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), "value")!.set!.call(input, "Bad");
      input.dispatchEvent(new (await import("@/app/tools/trade-calculator/characterization-dom")).FakeEvent("input"));
    });
    await fire(form, "submit");
    await tick();
    expect(onTakeSeat).toHaveBeenCalledWith(2, "Bad");
    expect(text()).toContain("That name cannot be used. Try another.");
  });

  it("lets the reader leave and rename their team", async () => {
    const onSaveTeamName = vi.fn(async () => true);
    await open({ mySeat: 1, onSaveTeamName });
    expect(buttonNames()).toContain("Leave team");
    expect(buttonNames()).toContain("Save team name");
    await fire(tags("form")[0]!, "submit");
    await settle();
    expect(onSaveTeamName).toHaveBeenCalledWith("Jo's team");
    expect(heard()).toBe("Team name saved.");
    await click(button("Leave team"));
    await update({ mySeat: null, seats: [seat(1), seat(2), seat(3)] });
    expect(accessibleName(active())).toBe("Take this team, team 1");
  });

  it("gives the owner plan selects, hand order buttons and a confirm before starting", async () => {
    const onStart = vi.fn(async () => true);
    const onMoveSeat = vi.fn(async () => true);
    await open({ isOwner: true, mySeat: 1, settings: settings({ seatOrder: "manual" }), onStart, onMoveSeat });
    expect(tags("select")).toHaveLength(2);
    expect(button("Move Jo up").getAttribute("aria-disabled")).toBe("true");
    expect(button("Move team 3 down").getAttribute("aria-disabled")).toBe("true");
    await click(button("Move Jo up"));
    expect(onMoveSeat).not.toHaveBeenCalled();
    await click(button("Move Jo down"));
    expect(onMoveSeat).toHaveBeenCalledWith(1, 2);
    expect(accessibleName(active())).toBe("Move team 2 down");
    await click(button("Start the draft"));
    await settle();
    expect(onStart).not.toHaveBeenCalled();
    expect(text()).toContain("2 teams are open. The computer will draft them.");
    await click(button("Start"));
    await settle();
    expect(onStart).toHaveBeenCalledOnce();
  });

  it("says that the draft has not started when the start box is closed", async () => {
    const onStart = vi.fn(async () => true);
    await open({ isOwner: true, mySeat: 1, onStart });
    await click(button("Start the draft"));
    await settle();
    await click(button("Wait"));
    await settle();
    expect(heard("polite")).toBe("The draft has not started.");
    expect(onStart).not.toHaveBeenCalled();
  });

  it("sends Start once for a double press, with no open team and no box", async () => {
    const onStart = vi.fn(() => new Promise<boolean>(() => {}));
    await open({ isOwner: true, mySeat: 1, seats: [member(1, "Jo"), member(2, "Sam")], onStart });
    const start = button("Start the draft") as unknown as { dispatchEvent(event: FakeEvent): void };
    // Both before the next draw.
    await act(async () => {
      start.dispatchEvent(new FakeEvent("click", { bubbles: true }));
      start.dispatchEvent(new FakeEvent("click", { bubbles: true }));
    });
    expect(onStart).toHaveBeenCalledOnce();
  });

  it("draws the failed order notice and the settings dialog", async () => {
    await open({ isOwner: true, orderFailed: true, renderSettings: () => createElement("p", null, "Steps here") });
    expect(text()).toContain("Your list order did not change. Try again.");
    await click(button("Change settings"));
    await settle();
    expect(text()).toContain("Steps here");
    expect(everything().filter((el) => el.getAttribute("role") === "dialog")).toHaveLength(1);
  });
});

describe("the start bar and chat toasts", () => {
  it("tells the toasts how high the owner's bar is, and gives it back", async () => {
    const root = fakeDocument.documentElement as unknown as FakeElement;
    const style = root.style as unknown as Record<string, string>;
    const proto = Object.getPrototypeOf(root) as object;
    Object.defineProperty(proto, "offsetHeight", { get: () => 72, configurable: true });
    const height = window.innerHeight;
    Object.assign(window, { innerHeight: 800 });
    await open({ isOwner: true, mySeat: 1 });
    expect(style["--md-tray-h"]).toBe("72px");
    await unmount();
    expect(style["--md-tray-h"]).toBe("0px");
    delete (proto as { offsetHeight?: number }).offsetHeight;
    Object.assign(window, { innerHeight: height });
  });
});

describe("seatChangeLines", () => {
  const before = [member(1, "Jo"), seat(2)];
  it("names joins, leaves and new numbers, and stays quiet for no change", () => {
    expect(seatChangeLines(before, null, [member(1, "Jo"), member(2, "Sam")], null)).toEqual(["Sam took team 2."]);
    expect(seatChangeLines(before, null, [seat(1), seat(2)], null)).toEqual(["Jo left team 1."]);
    expect(seatChangeLines(before, 1, before, 1)).toEqual([]);
    expect(seatChangeLines(before, null, [seat(1), member(2, "Jo")], null)).toEqual(["Jo is now team 2."]);
    expect(seatChangeLines(before, 1, [seat(1), member(2, "Jo")], 2)).toEqual(["You are now team 2."]);
  });
});

describe("settingRows", () => {
  it("reads every setting in words", () => {
    const rows = settingRows(
      settings({ pickTimerSeconds: null, rookiePicks: true, rookieRounds: 4 }),
      "Superflex",
      2027,
    );
    const value = (label: string) => rows.find((row) => row.label === label)!.value;
    expect(value("Clock")).toBe("No timer");
    expect(value("Lineup")).toBe("1 QB, 2 RB, 3 WR, 1 TE, 1 FLEX, 1 SUPERFLEX");
    expect(value("Team order")).toBe("Random");
    expect(value("Computer speed")).toBeTruthy();
    expect(value("Rookie picks")).toBe("48 picks, 2027 1.01 to 4.12");
  });
});

const field = () => tags("input").find((el) => el.getAttribute("maxlength") === "30")!;
const select = (n: number) => tags("select").find((el) => accessibleName(el) === `Computer mode for team ${n}`)!;
/** A browser drops focus to the page body when the focused control is removed. */
const drop = (element: FakeElement) => {
  element.focus();
  fakeDocument.activeElement = fakeDocument.body;
};
const confirmWith = async (label: string) => {
  await settle();
  await click(button(label));
  await settle();
};

describe("Lobby focus when someone else removes a control", () => {
  it("goes from a plan select to the next one, then to the Teams heading", async () => {
    await open({ isOwner: true, mySeat: 1 });
    drop(select(2));
    await update({ seats: [SEATS[0]!, member(2, "Sam"), SEATS[2]!] });
    expect(active()).toBe(select(3));
    drop(select(3));
    await update({ seats: [SEATS[0]!, member(2, "Sam"), member(3, "Al")] });
    expect(active().textContent).toBe("Teams");
  });

  it("goes from a name button to the Teams heading", async () => {
    await open({ seats: [SEATS[0]!, member(2, "Sam"), SEATS[2]!] });
    drop(tags("button").find((el) => el.textContent.includes("Sam"))!);
    await update({ seats: SEATS });
    expect(active().textContent).toBe("Teams");
    await settle();
    expect(heard()).toBe("Sam left team 2.");
  });

  it("follows the reader's team name field, with the typed text", async () => {
    await open({ mySeat: 1 });
    await type(field(), "Half typed");
    drop(field());
    await update({ mySeat: 2, seats: [seat(1), member(2, "Jo"), seat(3)] });
    expect(active()).toBe(field());
    expect((field() as unknown as { value: string }).value).toBe("Half typed");
  });

  it("leaves focus alone while the control is still there", async () => {
    await open();
    button("Take this team, team 3").focus();
    await update({ seats: [SEATS[0]!, member(2, "Sam"), SEATS[2]!] });
    expect(accessibleName(active())).toBe("Take this team, team 3");
  });
});

describe("Lobby review fixes", () => {
  it("offers no other team to someone who has one, and says how to switch", async () => {
    await open({ mySeat: 1 });
    expect(buttonNames().filter((name) => name.startsWith("Take this team"))).toEqual([]);
    expect(text()).toContain("To switch teams, leave yours first.");
  });

  it("says why the server could not use a name", async () => {
    await open({ needsName: true, onTakeSeat: vi.fn(async () => "name_needed" as const) });
    await click(button("Take this team, team 2"));
    await settle();
    await type(field(), "Sam");
    await fire(tags("form")[0]!, "submit");
    await settle();
    expect(text()).toContain("Enter a name.");
  });

  it("shows a refused team name at its field", async () => {
    await open({ mySeat: 1, onSaveTeamName: vi.fn(async () => ({ problem: "That name cannot be used." })) });
    await fire(tags("form")[0]!, "submit");
    await settle();
    expect(field().getAttribute("aria-invalid")).toBe("true");
    expect(description(field())).toBe("That name cannot be used.");
    expect(active()).toBe(field());
    await type(field(), "Better");
    expect(field().hasAttribute("aria-invalid")).toBe(false);
  });

  it("shows a failed start beside its button, and says it is starting", async () => {
    let answer: (value: { problem: string }) => void = () => {};
    const onStart = vi.fn(() => new Promise<{ problem: string }>((done) => (answer = done)));
    await open({ isOwner: true, mySeat: 1, seats: [member(1, "Jo"), member(2, "Sam")], onStart });
    await click(button("Start the draft"));
    await settle();
    expect(heard()).toBe("Starting the draft.");
    expect(text()).toContain("Setting up the draft.");
    await act(async () => answer({ problem: "The players could not be read." }));
    expect(description(button("Start the draft"))).toBe("The players could not be read.");
  });

  it("does not say open teams will be drafted once every team is taken", async () => {
    await open({ isOwner: true, mySeat: 1 });
    await click(button("Start the draft"));
    await settle();
    await update({ seats: [SEATS[0]!, member(2, "Sam"), member(3, "Al")] });
    expect(text()).toContain("Every team is taken.");
    expect(text()).not.toContain("0 teams are open.");
  });

  it("lets the owner open a team, saying so once, and focuses its plan", async () => {
    const onOpenSeat = vi.fn(async () => true);
    await open({ isOwner: true, mySeat: 1, seats: [SEATS[0]!, member(2, "Sam"), SEATS[2]!], onOpenSeat });
    expect(buttonNames()).not.toContain("Remove from room, Jo");
    await click(button("Remove from room, Sam"));
    await settle();
    expect(text()).toContain("Remove Sam from the room?");
    expect(text()).toContain("This removes Sam from the room permanently. They cannot come back, even with the link.");
    expect(onOpenSeat).not.toHaveBeenCalled();
    await confirmWith("Remove Sam");
    expect(onOpenSeat).toHaveBeenCalledWith(2, "Sam");
    fakeDocument.activeElement = fakeDocument.body;
    await update({ seats: SEATS });
    await settle();
    expect(active()).toBe(select(2));
    expect(heard()).toBe("Team 2 is open.");
  });

  it("lets the owner hand over and close the room, each after a confirm", async () => {
    const onHandOver = vi.fn(async () => true);
    const onCloseRoom = vi.fn(async () => ({ problem: "The room did not close." }));
    await open({ isOwner: true, mySeat: 1, seats: [SEATS[0]!, member(2, "Sam")], onHandOver, onCloseRoom });
    await click(button("Make room owner, Sam"));
    await settle();
    expect(text()).toContain("Make Sam the room owner?");
    await confirmWith("Make owner");
    expect(onHandOver).toHaveBeenCalledWith(2, "Sam");
    expect(active().textContent).toBe("Teams");
    await click(button("Close the room"));
    await settle();
    expect(text()).toContain("The draft ends for everyone and there are no results.");
    const confirm = tags("button").filter((el) => el.textContent === "Close the room").pop()!;
    await click(confirm);
    await settle();
    expect(onCloseRoom).toHaveBeenCalledOnce();
    expect(description(tags("button").find((el) => el.textContent === "Close the room")!)).toBe(
      "The room did not close.",
    );
  });

  it("drops a confirm when the seat changes hands", async () => {
    await open({ isOwner: true, mySeat: 1, seats: [SEATS[0]!, member(2, "Sam")] });
    await click(button("Remove from room, Sam"));
    await settle();
    await update({ seats: [SEATS[0]!, member(2, "Al")] });
    await settle();
    expect(text()).not.toContain("Remove Sam from the room?");
  });

  it("tells the reader their new number, but not after their own Move", async () => {
    const seats = [member(1, "Jo"), member(2, "Sam")];
    const swapped = [member(1, "Sam"), member(2, "Jo")];
    await open({ mySeat: 1, seats, settings: settings({ seatOrder: "manual" }) });
    await update({ mySeat: 2, seats: swapped });
    await settle();
    expect(heard()).toContain("You are now team 2.");
    await unmount();
    await open({ isOwner: true, mySeat: 1, seats, settings: settings({ seatOrder: "manual" }) });
    await click(button("Move Jo down"));
    await update({ mySeat: 2, seats: swapped });
    await settle();
    await settle();
    expect(heard()).not.toContain("You are now");
  });

  it("finishes a claim when the team was moved before the read", async () => {
    await open();
    await click(button("Take this team, team 2"));
    await update({ mySeat: 3, seats: [SEATS[0]!, seat(2), member(3, "Sam")] });
    await settle();
    expect(active().textContent).toBe("Leave team");
    expect(heard()).toBe("You have team 3.");
  });

  it("does not pull focus from a control the reader has moved to", async () => {
    await open();
    await click(button("Take this team, team 2"));
    const link = tags("input")[0]!;
    link.focus();
    await update({ mySeat: 2, seats: [SEATS[0]!, member(2, "Sam"), SEATS[2]!] });
    expect(active()).toBe(link);
  });

  it("keeps a closed name dialog closed when the claim is refused", async () => {
    let answer: (value: "name_blocked") => void = () => {};
    const onTakeSeat = vi.fn(() => new Promise<"name_blocked">((done) => (answer = done)));
    await open({ needsName: true, onTakeSeat });
    await click(button("Take this team, team 2"));
    await settle();
    await type(field(), "Bad");
    await fire(tags("form")[0]!, "submit");
    await act(async () => {
      fakeDocument.dispatchEvent(new FakeEvent("keydown", { key: "Escape" }));
    });
    await act(async () => answer("name_blocked"));
    await settle();
    expect(tags("form")).toHaveLength(0);
    expect(text()).toContain("That name cannot be used. Try another.");
  });

  it("keeps the reader's own row readable on hover", async () => {
    await open({ isOwner: true, mySeat: 1, settings: settings({ seatOrder: "manual" }) });
    for (const name of ["Leave team", "Save team name", "Move Jo up", "Move Jo down"]) {
      expect(button(name).getAttribute("class")).toContain("hover:!bg-transparent");
    }
    expect(button("Move team 2 up").getAttribute("class")).not.toContain("hover:!bg-transparent");
  });
});

describe("settingRows with no rookie class year", () => {
  it("leaves the year out", () => {
    const rows = settingRows(settings({ rookiePicks: true, rookieRounds: 4 }), "Superflex", null);
    expect(rows.find((row) => row.label === "Rookie picks")!.value).toBe("48 picks");
  });
});

describe("seatChangeLines when the reader's seat arrives late (MD-T091)", () => {
  it("never says the reader left the team they just took", () => {
    const empty = [seat(1), seat(2)];
    const mine = [seat(1), member(2, "Sam")];
    // The list changed first, then the list and the reader's seat together.
    expect(seatChangeLines(mine, null, [...mine], 2)).toEqual([]);
    expect(seatChangeLines(empty, null, mine, 2)).toEqual([]);
  });
});
