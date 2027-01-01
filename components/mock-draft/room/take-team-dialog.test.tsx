import { button, mount, settle, tags, text } from "./room-test-dom";
import { fakeDocument, FakeEvent } from "@/app/tools/trade-calculator/characterization-dom";
import { click, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act, createElement, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TakeTeamDialog } from "./take-team-dialog";

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

describe("TakeTeamDialog", () => {
  it("lists each open team with a button named for it", async () => {
    const onTake = vi.fn();
    const onClose = vi.fn();
    const teams = [
      { seat: 4, teamName: "Team 4", players: 6 },
      { seat: 9, teamName: "Team 9", players: 1 },
    ];
    await mount(createElement(TakeTeamDialog, { open: true, onClose, teams, onTake }));
    await settle();
    expect(tags("h2")[0]!.textContent).toBe("Take a team");
    expect(text()).toContain("Team 4, 6 players so far");
    expect(text()).toContain("Team 9, 1 player so far");
    await click(button("Take over Team 4"));
    expect(onTake).toHaveBeenCalledWith(4);
    await act(async () => {
      fakeDocument.dispatchEvent(new FakeEvent("keydown", { key: "Escape" }));
    });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("shows the running seat and takes no other press", async () => {
    const onTake = vi.fn();
    const teams = [
      { seat: 4, teamName: "Team 4", players: 6 },
      { seat: 9, teamName: "Team 9", players: 1 },
    ];
    await mount(createElement(TakeTeamDialog, { open: true, onClose: vi.fn(), teams, onTake, busySeat: 4 }));
    await settle();
    await click(button("Saving Team 4"));
    await click(button("Take over Team 9"));
    expect(onTake).not.toHaveBeenCalled();
  });

  it("moves focus to the heading when a focused row is swapped for another", async () => {
    let set: (seat: number) => void = () => {};
    function Holder() {
      const [seat, setSeat] = useState(4);
      set = setSeat;
      const teams = [{ seat, teamName: `Team ${seat}`, players: 2 }];
      return createElement(TakeTeamDialog, { open: true, onClose: vi.fn(), teams, onTake: vi.fn() });
    }
    await mount(createElement(Holder));
    await settle();
    button("Take over Team 4").focus();
    // A browser drops focus to the body when the focused button leaves.
    fakeDocument.activeElement = fakeDocument.body;
    await act(async () => set(9));
    expect(fakeDocument.activeElement).toBe(tags("h2")[0]);
  });

  it("says when no team is open and shows a problem", async () => {
    await mount(
      createElement(TakeTeamDialog, {
        open: true,
        onClose: vi.fn(),
        teams: [],
        onTake: vi.fn(),
        problem: "That did not work. Nothing changed.",
      }),
    );
    expect(text()).toContain("No computer team is open.");
    expect(text()).toContain("That did not work. Nothing changed.");
  });
});
