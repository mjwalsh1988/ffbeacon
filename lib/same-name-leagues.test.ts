import { describe, expect, it } from "vitest";
import { sameNameDetails, type NamedLeague } from "./same-name-leagues";

const league = (id: string, name: string, over: Partial<NamedLeague> = {}): NamedLeague => ({
  id,
  name,
  teams: 12,
  wins: 9,
  losses: 19,
  ties: 0,
  ...over,
});

describe("sameNameDetails", () => {
  it("adds nothing when no two names match", () => {
    expect(sameNameDetails([league("1", "Alpha"), league("2", "Beta")], "Gamma").size).toBe(0);
  });

  it("describes both leagues of a collision, ignoring case and outer spaces", () => {
    const details = sameNameDetails(
      [league("1", "Dynasty League"), league("2", "dynasty league ", { ties: 1 })],
      null,
    );
    expect(details.get("1")).toBe("12 teams, your record 9-19");
    expect(details.get("2")).toBe("12 teams, your record 9-19-1");
  });

  it("counts a match with the league the reader is on", () => {
    expect(sameNameDetails([league("1", "Home")], "HOME").get("1")).toBe("12 teams, your record 9-19");
  });

  it("leaves out whatever it does not hold", () => {
    const details = sameNameDetails(
      [
        league("1", "A", { wins: 0, losses: 0 }),
        league("2", "A", { teams: null }),
        league("3", "A", { teams: null, wins: null, losses: null, ties: null }),
        league("4", "A", { wins: null, losses: null, ties: null }),
      ],
      null,
    );
    expect(details.get("1")).toBe("12 teams, no games played");
    expect(details.get("2")).toBe("your record 9-19");
    expect(details.has("3")).toBe(false);
    expect(details.get("4")).toBe("12 teams");
  });
});
