import { describe, expect, it } from "vitest";
import {
  focusLeagueHeadingOnLoad,
  highlightAnnouncement,
  pickLeagueAfterLookup,
  preferredLeagueInList,
} from "./league-pick";

describe("focusLeagueHeadingOnLoad", () => {
  it("is true only for a league id with the panel heading's fragment", () => {
    expect(focusLeagueHeadingOnLoad("101", "#faab-league-heading")).toBe(true);
  });

  it("leaves focus alone for any other address", () => {
    expect(focusLeagueHeadingOnLoad(null, "#faab-league-heading")).toBe(false);
    expect(focusLeagueHeadingOnLoad("", "#faab-league-heading")).toBe(false);
    expect(focusLeagueHeadingOnLoad("101", "")).toBe(false);
    expect(focusLeagueHeadingOnLoad("101", "#faab-form-section")).toBe(false);
    expect(focusLeagueHeadingOnLoad(undefined, "")).toBe(false);
  });
});

const A = { sleeperLeagueId: "101", synced: true, rosterId: 3 };
const B = { sleeperLeagueId: "202", synced: true, rosterId: 7 };
const UNSYNCED = { sleeperLeagueId: "303", synced: false, rosterId: null };
const NO_ROSTER = { sleeperLeagueId: "404", synced: true, rosterId: null };

describe("pickLeagueAfterLookup", () => {
  it("with no param highlights the first usable league and commits nothing", () => {
    expect(pickLeagueAfterLookup([A, B])).toEqual({ selectedLeagueId: "101", committedLeagueId: "" });
    expect(pickLeagueAfterLookup([A, B], null)).toEqual({
      selectedLeagueId: "101",
      committedLeagueId: "",
    });
    // The first league in the list is skipped when it cannot be used.
    expect(pickLeagueAfterLookup([UNSYNCED, NO_ROSTER, B, A])).toEqual({
      selectedLeagueId: "202",
      committedLeagueId: "",
    });
  });

  it("highlights the param league when it is in the list, and never commits it", () => {
    expect(pickLeagueAfterLookup([A, B], "202")).toEqual({
      selectedLeagueId: "202",
      committedLeagueId: "",
    });
  });

  it("ignores a param league that is not in the list", () => {
    expect(pickLeagueAfterLookup([A, B], "999")).toEqual({
      selectedLeagueId: "101",
      committedLeagueId: "",
    });
  });

  it("ignores a param league that is unsynced or has no roster for the reader", () => {
    expect(pickLeagueAfterLookup([A, UNSYNCED, B], "303")).toEqual({
      selectedLeagueId: "101",
      committedLeagueId: "",
    });
    expect(pickLeagueAfterLookup([A, NO_ROSTER], "404")).toEqual({
      selectedLeagueId: "101",
      committedLeagueId: "",
    });
  });

  it("keeps the single league rule: one league is highlighted and committed", () => {
    expect(pickLeagueAfterLookup([A])).toEqual({ selectedLeagueId: "101", committedLeagueId: "101" });
    expect(pickLeagueAfterLookup([A], "101")).toEqual({
      selectedLeagueId: "101",
      committedLeagueId: "101",
    });
    // A param for some other league changes nothing for a one-league reader.
    expect(pickLeagueAfterLookup([A], "999")).toEqual({
      selectedLeagueId: "101",
      committedLeagueId: "101",
    });
  });

  it("commits nothing for a single league that cannot be used", () => {
    expect(pickLeagueAfterLookup([UNSYNCED], "303")).toEqual({
      selectedLeagueId: "",
      committedLeagueId: "",
    });
  });

  it("returns empty ids for an empty list", () => {
    expect(pickLeagueAfterLookup([], "101")).toEqual({ selectedLeagueId: "", committedLeagueId: "" });
  });
});

describe("preferredLeagueInList", () => {
  it("is the id only for a usable league in the list", () => {
    expect(preferredLeagueInList([A, B], "202")).toBe("202");
    expect(preferredLeagueInList([A, B], "999")).toBeNull();
    expect(preferredLeagueInList([A, UNSYNCED], "303")).toBeNull();
    expect(preferredLeagueInList([A, B], null)).toBeNull();
    expect(preferredLeagueInList([A, B], "")).toBeNull();
    expect(preferredLeagueInList([], "101")).toBeNull();
  });
});

describe("highlightAnnouncement", () => {
  const NAMED_A = { ...A, name: "Dynasty Dads" };
  const NAMED_B = { ...B, name: "Work League" };

  it("names the highlighted league from the page URL and what to press", () => {
    expect(highlightAnnouncement([NAMED_A, NAMED_B], "202", "")).toBe(
      "Work League is highlighted. Press Use this league to load it.",
    );
    expect(highlightAnnouncement([NAMED_A, { ...NAMED_B, name: " " }], "202", "")).toBe(
      "This league is highlighted. Press Use this league to load it.",
    );
  });

  it("says nothing with no param, a league not in the list, an unusable league or one already loaded", () => {
    expect(highlightAnnouncement([NAMED_A, NAMED_B], null, "")).toBeNull();
    expect(highlightAnnouncement([NAMED_A, NAMED_B], "999", "")).toBeNull();
    expect(highlightAnnouncement([NAMED_A, { ...UNSYNCED, name: "X" }], "303", "")).toBeNull();
    expect(highlightAnnouncement([NAMED_A], "101", "101")).toBeNull();
  });
});
