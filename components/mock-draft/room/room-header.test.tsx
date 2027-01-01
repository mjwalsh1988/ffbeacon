import { button, buttonNames, mount, tags, text } from "./room-test-dom";
import { click, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RoomHeader, type RoomHeaderProps } from "./room-header";

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const props = (over: Partial<RoomHeaderProps> = {}): RoomHeaderProps => ({
  status: "live",
  roomName: "Friday mock",
  myTeam: { seat: 6, teamName: "Night Owls" },
  formatName: "Superflex",
  teams: 12,
  rounds: 20,
  rookiePicks: true,
  thirdRoundReversal: false,
  isOwner: true,
  canManage: false,
  canTakeTeam: false,
  onPause: vi.fn(),
  onResume: vi.fn(),
  onOpenControls: vi.fn(),
  onOpenSettings: vi.fn(),
  onTakeTeam: vi.fn(),
  ...over,
});

describe("RoomHeader", () => {
  it("shows one h1, the status, the team and the tags", async () => {
    await mount(createElement(RoomHeader, props()));
    expect(tags("h1")).toHaveLength(1);
    expect(text()).toContain("Mock draft, live");
    expect(text()).toContain("You are team 6, Night Owls.");
    expect(tags("li").map((li) => li.textContent)).toEqual(["Superflex", "12 teams", "20 rounds", "Rookie picks"]);
    expect(buttonNames()).toEqual(["Pause", "Room controls", "Settings"]);
  });

  it("swaps Pause for Resume and ignores presses while saving", async () => {
    const paused = props({ status: "paused" });
    await mount(createElement(RoomHeader, paused));
    await click(button("Resume"));
    expect(paused.onResume).toHaveBeenCalledOnce();
    await unmount();
    const busy = props({ pauseBusy: true });
    await mount(createElement(RoomHeader, busy));
    await click(button("Saving"));
    expect(busy.onPause).not.toHaveBeenCalled();
  });

  it("gives a watcher Settings and Take a team only", async () => {
    await mount(createElement(RoomHeader, props({ myTeam: null, isOwner: false, canTakeTeam: true })));
    expect(text()).toContain("You are watching.");
    expect(buttonNames()).toEqual(["Settings", "Take a team"]);
  });

  it("gives a room manager the controls button, and a finished room neither", async () => {
    await mount(createElement(RoomHeader, props({ isOwner: false, canManage: true })));
    expect(buttonNames()).toEqual(["Room controls", "Settings"]);
    await unmount();
    await mount(createElement(RoomHeader, props({ status: "complete" })));
    expect(buttonNames()).toEqual(["Settings"]);
  });

  it("explains 3RR", async () => {
    await mount(createElement(RoomHeader, props({ thirdRoundReversal: true })));
    expect(text()).toContain("3RR");
  });
});
