import { fakeDocument, FakeEvent, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { act, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { RosterSheet } from "./roster-sheet";
import { TeamRosters, type RosterEntry, type RosterGroup } from "./team-rosters";

// The dock and its sheet have their own behavior; this is about the rows.
vi.mock("@/components/mobile-nav-dock", () => ({
  MobileNavDock: ({ menus }: { menus: { content: ReactNode }[] }) => <div>{menus[0]!.content}</div>,
}));

const entry = (playerId: string): RosterEntry => ({
  playerId,
  player: null,
  pickNumber: 1,
  draftSlot: "1.01",
  draftSlotSpoken: "Round 1, pick 1",
});

const group = (key: string, ids: string[]): RosterGroup => ({
  key,
  label: key,
  isMine: key === "mine",
  isUnassigned: false,
  slot: 0,
  entries: ids.map(entry),
});

async function setup(ids: string[]) {
  let moveAway: (id: string) => void = () => {};
  function Room() {
    const [mine, setMine] = useState(ids);
    moveAway = (id) => setMine((prev) => prev.filter((x) => x !== id));
    return (
      <RosterSheet
        myGroup={group("mine", mine)}
        otherGroups={[]}
        sourceLabel="FF Beacon"
        canReassign
        onUndo={(id) => moveAway(id)}
        onReassign={() => {}}
        busyPlayerIds={new Set()}
      />
    );
  }
  const host = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(host);
  const root = createRoot(host as unknown as Element);
  await act(async () => root.render(<Room />));
  const button = (kind: "undo" | "move", id: string) =>
    host.all().find((el) => el.getAttribute(`data-row-${kind}`) === id) as FakeElement;
  const press = (el: FakeElement) =>
    act(async () => {
      el.focus();
      el.dispatchEvent(new FakeEvent("click", { button: 0 }));
    });
  const panel = () => host.all().find((el) => el.getAttribute("role") === "tabpanel")!;
  return { button, press, panel, moveAway: (id: string) => act(async () => moveAway(id)) };
}

describe("RosterSheet focus after a row goes", () => {
  it("moves to the row that took its place, then the one before, then the panel", async () => {
    const s = await setup(["a", "b", "c"]);
    await s.press(s.button("undo", "b"));
    expect(fakeDocument.activeElement).toBe(s.button("undo", "c"));
    await s.press(s.button("undo", "c"));
    expect(fakeDocument.activeElement).toBe(s.button("undo", "a"));
    await s.press(s.button("undo", "a"));
    expect(fakeDocument.activeElement).toBe(s.panel());
  });

  it("waits for the move dialog, then goes to the neighbor's move button", async () => {
    const s = await setup(["a", "b"]);
    const move = s.button("move", "a");
    await s.press(move);
    expect(fakeDocument.activeElement).toBe(move);
    await s.moveAway("a");
    expect(fakeDocument.activeElement).toBe(s.button("move", "b"));
  });
});

async function mount(node: ReactNode) {
  const host = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(host);
  const root = createRoot(host as unknown as Element);
  await act(async () => root.render(node));
  const find = (test: (el: FakeElement) => boolean) => host.all().find(test) as FakeElement;
  const press = (el: FakeElement) =>
    act(async () => {
      el.focus();
      el.dispatchEvent(new FakeEvent("click", { button: 0 }));
    });
  return { host, find, press };
}

const rowButton = (kind: string, id: string) => (el: FakeElement) =>
  el.getAttribute(`data-row-${kind}`) === id;

describe("RosterSheet inside the modal", () => {
  it("follows a move and keeps focus when the failed save puts the row back", async () => {
    let place: (teamOfA: "two" | "three") => void = () => {};
    function Room() {
      const [team, setTeam] = useState<"two" | "three">("two");
      place = setTeam;
      return (
        <RosterSheet
          myGroup={group("mine", [])}
          otherGroups={[
            group("two", team === "two" ? ["a", "b"] : ["b"]),
            group("three", team === "three" ? ["a", "c"] : ["c"]),
          ]}
          sourceLabel="FF Beacon"
          canReassign
          onUndo={() => {}}
          onReassign={() => {}}
          busyPlayerIds={new Set()}
        />
      );
    }
    const s = await mount(<Room />);
    await s.press(s.find((el) => el.getAttribute("role") === "tab" && el.textContent.includes("Off")));
    await s.press(s.find(rowButton("move", "a")));
    await act(async () => place("three"));
    expect(fakeDocument.activeElement).toBe(s.find(rowButton("move", "a")));
    const moved = fakeDocument.activeElement;
    await act(async () => place("two"));
    expect(fakeDocument.activeElement).toBe(s.find(rowButton("move", "a")));
    expect(fakeDocument.activeElement).not.toBe(moved);
  });

  it("says what happened and what did not save inside the sheet", async () => {
    const draw = (announcement: string, failures: { id: number; text: string }[]) => (
      <RosterSheet
        myGroup={group("mine", ["a"])}
        otherGroups={[]}
        sourceLabel="FF Beacon"
        canReassign={false}
        onUndo={() => {}}
        onReassign={() => {}}
        busyPlayerIds={new Set()}
        announcement={announcement}
        failures={failures}
      />
    );
    const host = fakeDocument.createElement("div");
    fakeDocument.body.appendChild(host);
    const root = createRoot(host as unknown as Element);
    const role = (name: string) => host.all().find((el) => el.getAttribute("role") === name);
    await act(async () => root.render(draw("", [])));
    const status = role("status")!;
    expect(status.textContent).toBe("");
    await act(async () => root.render(draw("A is back on the board.", [])));
    expect(role("status")).toBe(status);
    expect(status.textContent).toBe("A is back on the board.");
    await act(async () => root.render(draw("", [{ id: 1, text: "The undo of A did not save." }])));
    expect(role("alert")!.textContent).toBe("The undo of A did not save.");
  });
});

describe("TeamRosters outside the sheet", () => {
  it("keeps focus on a neighbor after Undo, then on the list", async () => {
    function Rail() {
      const [ids, setIds] = useState(["a", "b"]);
      return (
        <TeamRosters
          groups={[group("mine", ids)]}
          sourceLabel="FF Beacon"
          canReassign={false}
          onUndo={(id) => setIds((prev) => prev.filter((x) => x !== id))}
          onReassign={() => {}}
          busyPlayerIds={new Set()}
        />
      );
    }
    const s = await mount(<Rail />);
    await s.press(s.find(rowButton("undo", "a")));
    expect(fakeDocument.activeElement).toBe(s.find(rowButton("undo", "b")));
    await s.press(s.find(rowButton("undo", "b")));
    expect(fakeDocument.activeElement).toBe(s.find((el) => el.getAttribute("role") === "group"));
  });
});
