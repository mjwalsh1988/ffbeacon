import { describe, expect, it } from "vitest";
import { rosterWindowDetail, rosterWindowSentence } from "./availability-words";

describe("roster rate window words", () => {
  it("names the window the leagues were counted in", () => {
    expect(rosterWindowSentence(21)).toContain("refreshed in the 21 days");
    expect(rosterWindowDetail(45, "for availability")).toBe("refreshed within 45 days of the count");
  });

  it("says rosters can be old when no window applies", () => {
    expect(rosterWindowSentence(null)).toContain("weeks old");
    expect(rosterWindowDetail(null, "for availability")).toBe("for availability");
  });
});
