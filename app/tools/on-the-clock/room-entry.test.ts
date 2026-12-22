import { describe, expect, it } from "vitest";
import {
  parseRoomTarget,
  resolveRoomEntry,
  resolveRoomExit,
  toolReturnPath,
} from "./room-entry";

describe("resolveRoomEntry", () => {
  it("starts a guest on the connect step and looks nothing up", () => {
    expect(resolveRoomEntry({ hasInitialLeague: false, savedIdentity: false })).toEqual({
      step: "connect",
      draftLoading: false,
      autoLookup: false,
    });
  });

  it("starts a saved handle on the league list and looks it up", () => {
    expect(resolveRoomEntry({ hasInitialLeague: false, savedIdentity: true })).toEqual({
      step: "pick-league",
      draftLoading: false,
      autoLookup: true,
    });
  });

  it.each([true, false])(
    "starts a given league in its room, loading, with no lookup (saved handle: %s)",
    (savedIdentity) => {
      expect(resolveRoomEntry({ hasInitialLeague: true, savedIdentity })).toEqual({
        step: "room",
        draftLoading: true,
        autoLookup: false,
      });
    },
  );
});

describe("resolveRoomExit", () => {
  it("keeps the button on the tool page", () => {
    expect(resolveRoomExit({ hasInitialLeague: false, backHref: undefined })).toBe("button");
  });

  it("is a link wherever a way back is given", () => {
    expect(resolveRoomExit({ hasInitialLeague: true, backHref: "/leagues/1" })).toBe("link");
    expect(resolveRoomExit({ hasInitialLeague: false, backHref: "/leagues/1" })).toBe("link");
  });

  it("never offers a league list that was not loaded", () => {
    expect(resolveRoomExit({ hasInitialLeague: true, backHref: undefined })).toBe("none");
  });
});

describe("parseRoomTarget", () => {
  it("keeps a digits-only league id and a known view", () => {
    expect(parseRoomTarget("123", "pick")).toEqual({ leagueId: "123", view: "pick" });
  });

  it("turns anything else into null, not the default view", () => {
    const none = { leagueId: null, view: null };
    expect(parseRoomTarget(undefined, undefined)).toEqual(none);
    expect(parseRoomTarget("12a", "nope")).toEqual(none);
    expect(parseRoomTarget("", "")).toEqual(none);
    expect(parseRoomTarget("1".repeat(21), "Pick")).toEqual(none);
    expect(parseRoomTarget(["1"], ["pick"])).toEqual(none);
  });
});

describe("toolReturnPath", () => {
  it("is the bare tool page when nothing is named", () => {
    expect(toolReturnPath(null, { leagueId: null, view: null })).toBe("/tools/on-the-clock");
  });
});
