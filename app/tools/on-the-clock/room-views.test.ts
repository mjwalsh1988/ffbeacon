import { describe, expect, it } from "vitest";
import { DEFAULT_ROOM_VIEW, parseRoomView, ROOM_VIEWS } from "./room-views";

describe("room views", () => {
  it("lists the eight views in the order the rail shows them", () => {
    expect(ROOM_VIEWS.map((view) => [view.id, view.label])).toEqual([
      ["pick", "Who to pick"],
      ["drafted", "Board"],
      ["rosters", "Rosters"],
      ["pulse", "Draft Pulse"],
      ["history", "Trades"],
      ["trade", "Trade Builder"],
      ["rankings", "Awards"],
      ["grades", "Grades"],
    ]);
  });

  it("opens on Who to pick", () => {
    expect(DEFAULT_ROOM_VIEW).toBe("pick");
  });

  it("parses every id to itself", () => {
    for (const view of ROOM_VIEWS) expect(parseRoomView(view.id)).toBe(view.id);
  });

  it("falls back to the default for anything unknown", () => {
    for (const value of [null, undefined, "", "Grades", " grades", "nope", "toString", "__proto__"]) {
      expect(parseRoomView(value)).toBe(DEFAULT_ROOM_VIEW);
    }
  });
});
