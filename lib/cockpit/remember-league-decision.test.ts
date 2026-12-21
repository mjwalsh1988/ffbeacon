import { describe, expect, it } from "vitest";
import type { ViewerCandidate } from "@/lib/league-viewer";
import type { SleeperViewer } from "@/lib/sleeper-handle/types";
import { ownsRosterIn, shouldLookForRoster } from "./remember-league-decision";

const SAVED: SleeperViewer = {
  username: "beacon",
  sleeperUserId: "111",
  displayName: "Beacon Mike",
  avatar: null,
  source: "saved",
};

const base = { switchOn: true, viewer: SAVED, sleeperLeagueId: "100", currentLeagueId: "200" };

describe("shouldLookForRoster", () => {
  it("is true for a saved member opening a league that is not their current one", () => {
    expect(shouldLookForRoster(base)).toBe(true);
    expect(shouldLookForRoster({ ...base, currentLeagueId: null })).toBe(true);
  });

  it("is false with the member home switch off", () => {
    expect(shouldLookForRoster({ ...base, switchOn: false })).toBe(false);
  });

  it("is false for a guest", () => {
    expect(shouldLookForRoster({ ...base, viewer: null })).toBe(false);
  });

  it("is false for a league opened through a ?username= link, even the member's own", () => {
    expect(shouldLookForRoster({ ...base, viewer: { ...SAVED, source: "url" } })).toBe(false);
  });

  it("is false for a saved handle with no Sleeper user id", () => {
    expect(shouldLookForRoster({ ...base, viewer: { ...SAVED, sleeperUserId: null } })).toBe(false);
  });

  it("is false when the league is already the current one", () => {
    expect(shouldLookForRoster({ ...base, currentLeagueId: "100" })).toBe(false);
  });
});

describe("ownsRosterIn", () => {
  const candidates: ViewerCandidate[] = [
    { sleeperRosterId: 1, ownerSleeperUsername: "Beacon Mike", ownerSleeperUserId: "999", coOwnerIds: [] },
    { sleeperRosterId: 2, ownerSleeperUsername: "Other", ownerSleeperUserId: "111", coOwnerIds: [] },
    { sleeperRosterId: 3, ownerSleeperUsername: "Third", ownerSleeperUserId: "333", coOwnerIds: ["444"] },
  ];

  it("finds the owner and a co-owner by Sleeper user id", () => {
    expect(ownsRosterIn(candidates, "111")).toBe(true);
    expect(ownsRosterIn(candidates, "444")).toBe(true);
  });

  it("finds nothing for an account with no roster here", () => {
    expect(ownsRosterIn(candidates, "555")).toBe(false);
    expect(ownsRosterIn([], "111")).toBe(false);
  });

  it("never matches on a display name", () => {
    expect(ownsRosterIn(candidates, "Beacon Mike")).toBe(false);
  });
});
