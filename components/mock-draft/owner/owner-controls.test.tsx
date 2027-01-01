import { button, buttonNames, everything, heard, labelFor, mount, settle, tags, text } from "../room/room-test-dom";
import { click, description, fire, tick, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { fakeDocument, FakeEvent } from "@/app/tools/trade-calculator/characterization-dom";
import { act, createElement, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OwnerControls, type OwnerControlsProps } from "./owner-controls";

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const team = (seat: number, memberName: string | null, isOwnerSeat = false) => ({
  seat,
  teamName: `Team ${seat}`,
  memberName,
  badge: null,
  autopick: false,
  isOwnerSeat,
});

const props = (over: Partial<OwnerControlsProps> = {}): OwnerControlsProps => ({
  open: true,
  onClose: vi.fn(),
  isOwner: true,
  status: "live",
  onClockTeamName: "Team 7",
  lastPick: { pickNo: 17, name: "Ashton Jeanty" },
  settings: { pickTimerSeconds: 60, cpuAutopick: true, cpuPickSpeedSeconds: 2 },
  teams: [team(1, "Michael", true), team(2, "Jo"), team(3, null)],
  onPause: vi.fn(),
  onResume: vi.fn(),
  onRestartClock: vi.fn(),
  onChangeSettings: vi.fn(),
  onPickForTeam: vi.fn(),
  onComputerPick: vi.fn(),
  onUndoLast: vi.fn(),
  onChooseFix: vi.fn(),
  onSetAutopick: vi.fn(),
  onOpenSeat: vi.fn(),
  onMakeOwner: vi.fn(),
  onCloseRoom: vi.fn(),
  ...over,
});

async function show(over: Partial<OwnerControlsProps> = {}) {
  const given = props(over);
  await mount(createElement(OwnerControls, given));
  await settle();
  return given;
}

/** Mounted once, so later props reach the same component. */
async function showLive(over: Partial<OwnerControlsProps> = {}) {
  const given = props(over);
  let set: (next: Partial<OwnerControlsProps>) => void = () => {};
  function Holder() {
    const [held, setHeld] = useState(given);
    set = (next) => setHeld((last) => ({ ...last, ...next }));
    return createElement(OwnerControls, held);
  }
  await mount(createElement(Holder));
  await settle();
  return {
    given,
    set: async (next: Partial<OwnerControlsProps>) => {
      await act(async () => set(next));
    },
  };
}

const escape = () =>
  act(async () => {
    fakeDocument.dispatchEvent(new FakeEvent("keydown", { key: "Escape" }));
  });

describe("OwnerControls", () => {
  it("has the five blocks, plain settings while live and named team controls", async () => {
    await show();
    expect(tags("h3").map((h) => h.textContent)).toEqual(["Clock", "This pick", "Fix a pick", "Teams", "Room"]);
    expect(text()).toContain("Time per pick: 1 minute");
    expect(text()).toContain("Computer speed: 2 seconds");
    expect(text()).toContain("Pause the draft to change these.");
    expect(tags("select")).toHaveLength(0);
    expect(buttonNames()).toEqual(
      expect.arrayContaining(["Autopick for Michael", "Autopick for Jo", "Remove from room: Jo", "Make room owner: Jo"]),
    );
    expect(buttonNames()).not.toContain("Remove from room: Michael");
    expect(text()).toContain("1 computer team");
    expect(description(button("Undo last pick"))).toBe("Ashton Jeanty goes back to the list.");
  });

  it("runs the plain actions", async () => {
    const given = await show();
    await click(button("Pause"));
    await click(button("Restart this pick's clock"));
    await click(button("Pick for Team 7"));
    await click(button("Let the computer pick"));
    await click(button("Undo last pick"));
    await click(button("Choose a pick to fix"));
    await click(button("Autopick for Jo"));
    for (const fn of [given.onPause, given.onRestartClock, given.onPickForTeam, given.onComputerPick]) {
      expect(fn).toHaveBeenCalledOnce();
    }
    expect(given.onUndoLast).toHaveBeenCalledExactlyOnceWith(17);
    expect(given.onChooseFix).toHaveBeenCalledOnce();
    expect(given.onSetAutopick).toHaveBeenCalledWith(2, true);
  });

  it("confirms before opening a seat, handing over and closing", async () => {
    const given = await show();
    await click(button("Remove from room: Jo"));
    await settle();
    expect(text()).toContain("Remove Jo from the room?");
    expect(text()).toContain("This removes Jo from the room permanently. They cannot come back, even with the link.");
    await click(button("Remove Jo"));
    await settle();
    expect(given.onOpenSeat).toHaveBeenCalledWith(2);
    await click(button("Make room owner: Jo"));
    await settle();
    expect(text()).toContain("You lose these controls.");
    await click(button("Make owner"));
    await settle();
    expect(given.onMakeOwner).toHaveBeenCalledWith(2);
    await click(button("Close the room"));
    await settle();
    expect(text()).toContain("The draft ends for everyone and there are no results.");
    expect(given.onCloseRoom).not.toHaveBeenCalled();
    await click(button("Cancel"));
    await settle();
    expect(given.onCloseRoom).not.toHaveBeenCalled();
  });

  it("says once that a person was removed, and puts focus on the heading when the button goes", async () => {
    const { set } = await showLive();
    const remove = button("Remove from room: Jo");
    expect(description(remove)).toBe("Removes Jo from the room permanently. The computer takes over the team.");
    await act(async () => remove.focus());
    await click(remove);
    await settle();
    await click(button("Remove Jo"));
    await settle();
    await set({ busy: "open:2" });
    await set({ teams: [team(1, "Michael", true), team(2, null), team(3, null)] });
    // As a browser does, focus falls to the body with the button that had it.
    await act(async () => void (fakeDocument.activeElement = fakeDocument.body));
    await set({ busy: null, teams: [team(1, "Michael", true), team(2, null), team(3, null)] });
    await tick(1200);
    expect(heard()).toContain("Jo was removed from the room.");
    expect(fakeDocument.activeElement?.nodeName).toBe("H2");
  });

  it("says nothing of a removal that failed", async () => {
    const { set } = await showLive();
    await click(button("Remove from room: Jo"));
    await settle();
    await click(button("Remove Jo"));
    await settle();
    await set({ busy: "open:2" });
    await set({ problem: "That did not work. Nothing changed." });
    await set({ busy: null });
    await tick(1200);
    expect(heard()).not.toContain("was removed");
  });

  it("says why a control cannot run, with aria-disabled", async () => {
    const given = await show({ status: "paused", lastPick: null });
    const pickFor = button("Pick for Team 7");
    expect(pickFor.getAttribute("aria-disabled")).toBe("true");
    expect(pickFor.getAttribute("disabled")).toBeNull();
    await click(pickFor);
    await settle();
    expect(given.onPickForTeam).not.toHaveBeenCalled();
    expect(heard()).toBe("The draft is paused. Press Resume first.");
    await click(button("Undo last pick"));
    expect(given.onUndoLast).not.toHaveBeenCalled();
  });

  it("edits the clock settings while paused", async () => {
    const given = await show({ status: "paused" });
    const [timer, speed] = tags("select");
    expect(labelFor(timer!)).toBe("Time per pick");
    expect(labelFor(speed!)).toBe("Computer speed");
    (timer as unknown as { value: string }).value = "null";
    await fire(timer!, "change");
    const wait = everything().find((el) => el.getAttribute("aria-label") === "Wait")!;
    await click(wait);
    expect(given.onChangeSettings).not.toHaveBeenCalled();
    await click(button("Save clock settings"));
    expect(given.onChangeSettings).toHaveBeenCalledExactlyOnceWith({ pickTimerSeconds: null, cpuAutopick: false });
  });

  it("saves once after several changes, and says when nothing has changed", async () => {
    const given = await show({ status: "paused" });
    const save = button("Save clock settings");
    expect(save.getAttribute("aria-disabled")).toBe("true");
    await click(save);
    await settle();
    expect(heard()).toBe("Nothing has changed.");
    const timer = tags("select")[0]!;
    for (const value of ["90", "120", "300"]) {
      (timer as unknown as { value: string }).value = value;
      await fire(timer, "change");
    }
    expect(given.onChangeSettings).not.toHaveBeenCalled();
    await click(button("Save clock settings"));
    expect(given.onChangeSettings).toHaveBeenCalledExactlyOnceWith({ pickTimerSeconds: 300 });
  });

  it("lets the clock restart while paused", async () => {
    const given = await show({ status: "paused" });
    await click(button("Restart this pick's clock"));
    expect(given.onRestartClock).toHaveBeenCalledOnce();
  });

  it("says a restart or a save worked, and nothing when it did not", async () => {
    const restarted = await showLive();
    await restarted.set({ busy: "restart" });
    await restarted.set({ busy: null });
    await settle();
    expect(heard()).toBe("The clock was restarted.");
    await restarted.set({ status: "paused" });
    const speed = tags("select")[1]!;
    (speed as unknown as { value: string }).value = "5";
    await fire(speed, "change");
    await click(button("Save clock settings"));
    await restarted.set({ busy: "settings" });
    await restarted.set({ busy: null, settings: { pickTimerSeconds: 60, cpuAutopick: true, cpuPickSpeedSeconds: 5 } });
    await tick(5000);
    expect(heard()).toBe("Saved.");
    await unmount();
    const failed = await showLive();
    await failed.set({ busy: "restart" });
    await failed.set({ busy: null, problem: "That did not work. Nothing changed." });
    await settle();
    expect(heard()).toBe("");
  });

  it("says the autopick switch is saving", async () => {
    const given = await show({ busy: "autopick:2" });
    expect(tags("li")[1]!.textContent).toContain("Saving");
    await click(button("Autopick for Jo"));
    await settle();
    expect(heard()).toBe("Saving.");
    expect(given.onSetAutopick).not.toHaveBeenCalled();
  });

  it("keeps the badge when the team carries the member's name", async () => {
    const badge = { label: "Admin", style: "tag_lamp" } as const;
    await show({ teams: [{ ...team(2, "Jo"), teamName: "Jo", badge }] });
    expect(tags("li")[0]!.textContent).toContain("Admin");
  });

  it.each([
    ["Jo leaves", team(2, null)],
    ["someone else takes the seat", team(2, "Sam")],
  ])("closes a seat confirm when %s", async (_, next) => {
    const live = await showLive();
    await click(button("Remove from room: Jo"));
    await settle();
    await live.set({ teams: [team(1, "Michael", true), next] });
    await settle();
    expect(text()).not.toContain("seat?");
    expect(heard()).toBe("That team changed. Nothing was done.");
    expect(live.given.onOpenSeat).not.toHaveBeenCalled();
  });

  it("does nothing when the seat changes just after Confirm is pressed", async () => {
    const live = await showLive();
    await click(button("Remove from room: Jo"));
    await settle();
    await click(button("Remove Jo"));
    await live.set({ teams: [team(1, "Michael", true), team(2, "Sam")] });
    await settle();
    expect(live.given.onOpenSeat).not.toHaveBeenCalled();
  });

  it("runs a confirm once on a double press", async () => {
    const given = await show();
    await click(button("Remove from room: Jo"));
    await settle();
    const confirm = button("Remove Jo");
    await click(confirm);
    await click(confirm);
    await settle();
    expect(given.onOpenSeat).toHaveBeenCalledOnce();
  });

  it("starts a confirm on Cancel, closes it alone on Escape and gives focus back", async () => {
    const given = await show();
    const opener = button("Close the room");
    await click(opener);
    await settle();
    expect(fakeDocument.activeElement).toBe(button("Cancel"));
    await escape();
    await settle();
    expect(text()).not.toContain("Close the room?");
    expect(given.onClose).not.toHaveBeenCalled();
    expect(fakeDocument.activeElement).toBe(opener);
    await escape();
    expect(given.onClose).toHaveBeenCalledOnce();
  });

  it("moves focus to the heading when a focused control leaves", async () => {
    const live = await showLive({ status: "paused" });
    tags("select")[0]!.focus();
    fakeDocument.activeElement = fakeDocument.body;
    await live.set({ status: "live" });
    expect(fakeDocument.activeElement).toBe(tags("h2")[0]);
    button("Remove from room: Jo").focus();
    fakeDocument.activeElement = fakeDocument.body;
    await live.set({ teams: [team(1, "Michael", true), team(2, null)] });
    expect(fakeDocument.activeElement).toBe(tags("h2")[0]);
  });

  it("gives a room manager only pause and close", async () => {
    await show({ isOwner: false });
    expect(tags("h3").map((h) => h.textContent)).toEqual(["Clock", "Room"]);
    expect(buttonNames().filter((name) => !name.startsWith("Close dialog") && name !== "Close")).toEqual([
      "Pause",
      "Close the room",
    ]);
  });

  it("shows the running button and runs nothing else meanwhile", async () => {
    const given = await show({ busy: "undo" });
    await click(button("Saving"));
    await click(button("Pause"));
    expect(given.onUndoLast).not.toHaveBeenCalled();
    expect(given.onPause).not.toHaveBeenCalled();
  });
});
