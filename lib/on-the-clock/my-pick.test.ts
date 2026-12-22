import { describe, expect, it } from "vitest";
import { countsTowardMyNeeds, isMyPick } from "./my-pick";
import type { ShapedPick } from "./types";

/** Made by the main owner "owner", for roster 3, from seat 3. */
function pick(over: Partial<ShapedPick> = {}): ShapedPick {
  return {
    pickNo: 3,
    round: 1,
    draftSlot: 3,
    rosterId: 3,
    pickedBy: "owner",
    sleeperPlayerId: "1003",
    playerId: "player-3",
    isKeeper: false,
    firstName: "First",
    lastName: "Last",
    position: "RB",
    team: "ATL",
    ...over,
  };
}

describe("isMyPick", () => {
  it("counts a pick the main owner made for a co-owner's roster", () => {
    expect(isMyPick(pick(), 3, "co", 3)).toBe(true);
  });

  it("follows the roster when the pick was traded away", () => {
    expect(isMyPick(pick({ rosterId: 5 }), 3, "owner", 3)).toBe(false);
  });

  it("falls back to the picking account, then the seat", () => {
    expect(isMyPick(pick({ rosterId: null }), 3, "owner", 0)).toBe(true);
    expect(isMyPick(pick({ rosterId: null, pickedBy: null }), 3, "co", 3)).toBe(true);
  });

  it("matches nothing for a reader who is not connected", () => {
    expect(isMyPick(pick({ pickedBy: null }), null, "", 0)).toBe(false);
  });
});

describe("countsTowardMyNeeds", () => {
  it("counts a co-owner's team pick from outside their seat", () => {
    expect(countsTowardMyNeeds(pick({ draftSlot: 7 }), 3, "co", 3)).toBe(true);
  });

  it("still counts by the draft seat", () => {
    expect(countsTowardMyNeeds(pick({ rosterId: 5 }), 3, "co", 3)).toBe(true);
  });

  it("leaves another team's pick out", () => {
    expect(countsTowardMyNeeds(pick(), 5, "co", 5)).toBe(false);
  });
});
