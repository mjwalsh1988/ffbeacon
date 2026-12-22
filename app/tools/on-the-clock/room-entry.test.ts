import { describe, expect, it } from "vitest";
import { resolveRoomEntry, resolveRoomExit } from "./room-entry";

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
