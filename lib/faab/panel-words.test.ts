import { describe, expect, it } from "vitest";
import { checkedLeaguesMessage, injuryStatusWords } from "./panel-words";

describe("injury status words", () => {
  it("says reserve tags in words", () => {
    expect(injuryStatusWords("IR")).toBe("injured reserve");
    expect(injuryStatusWords("PUP")).toBe("physically unable to perform");
    expect(injuryStatusWords("DOUBTFUL")).toBe("doubtful");
  });
});

describe("the all-leagues announcement", () => {
  it("does not count a league that could not be read", () => {
    expect(checkedLeaguesMessage([{}, {}])).toBe("Checked 2 leagues.");
    expect(checkedLeaguesMessage([{}, { unread: true }])).toBe(
      "Checked 1 league. 1 could not be read.",
    );
    expect(checkedLeaguesMessage([{ unread: true }])).toBe(
      "Checked 0 leagues. 1 could not be read.",
    );
  });
});
