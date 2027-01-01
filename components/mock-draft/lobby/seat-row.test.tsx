import { button, buttonNames, mount, tags, text } from "../room/room-test-dom";
import { click, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { member, seat } from "../board/board-fixtures";
import { SeatRow, type SeatRowProps } from "./seat-row";

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const props = (over: Partial<SeatRowProps> = {}): SeatRowProps => ({
  seat: seat(4),
  mine: false,
  firstOpen: true,
  wait: false,
  isOwner: false,
  canMove: false,
  first: false,
  last: false,
  busy: null,
  onTake: vi.fn(),
  onLeave: vi.fn(),
  onMove: vi.fn(),
  onPlanChange: vi.fn(),
  onSaveTeamName: vi.fn(),
  savingName: false,
  canTake: true,
  teamName: "",
  onTeamNameChange: vi.fn(),
  nameProblem: null,
  ...over,
});

describe("SeatRow", () => {
  it("shows an open team with its plan tag and a lamp button", async () => {
    const given = props();
    await mount(createElement(SeatRow, given));
    expect(text()).toContain("Team 4Open");
    expect(text()).toContain("Computer mode: Rebuilder");
    expect(tags("select")).toHaveLength(0);
    expect(button("Take this team, team 4").getAttribute("class")).toContain("ss-btn-lamp");
    await click(button("Take this team, team 4"));
    expect(given.onTake).toHaveBeenCalledWith(4);
  });

  it("shows Saving while its own request runs, with no plan for a null one", async () => {
    await mount(
      createElement(
        SeatRow,
        props({ seat: seat(4, { cpuPlan: null }), firstOpen: false, busy: { control: "take", seat: 4 } }),
      ),
    );
    expect(buttonNames()).toEqual(["Saving, team 4"]);
    expect(text()).not.toContain("Computer mode");
  });

  it("marks the reader's row and labels the team name field", async () => {
    await mount(createElement(SeatRow, props({ seat: member(2, "Sam"), mine: true })));
    expect(tags("li")[0]!.getAttribute("class")).toContain("ss-row-mine");
    expect(text()).toContain("You");
    expect(tags("label")[0]!.textContent).toBe("Team name");
    expect(buttonNames()).toEqual(["Leave team", "Save team name"]);
  });

  it("draws no Take button for someone who has a team", async () => {
    await mount(createElement(SeatRow, props({ canTake: false })));
    expect(buttonNames()).toEqual([]);
  });

  it("falls back to the team number for a member with no name", async () => {
    await mount(createElement(SeatRow, props({ seat: member(2, "x", { displayName: null }), canMove: true })));
    expect(buttonNames()).toEqual(["Move Team 2 up", "Move Team 2 down"]);
  });
});
