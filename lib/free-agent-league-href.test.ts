import { describe, expect, it } from "vitest";
import { freeAgentLeagueHref } from "./free-agent-league-href";

describe("freeAgentLeagueHref", () => {
  it("carries only the league name when no username is passed", () => {
    expect(freeAgentLeagueHref("987", "Dynasty Den", null)).toBe(
      "/leagues/987?name=Dynasty+Den",
    );
  });

  it("treats an empty username as none", () => {
    expect(freeAgentLeagueHref("987", "Dynasty Den", "")).toBe(
      "/leagues/987?name=Dynasty+Den",
    );
  });

  it("puts the username first, then the name, when one is passed", () => {
    expect(freeAgentLeagueHref("987", "Dynasty Den", "Beacon Mike")).toBe(
      "/leagues/987?username=Beacon+Mike&name=Dynasty+Den",
    );
  });

  it("encodes a league name that holds query characters", () => {
    expect(freeAgentLeagueHref("987", "Tom & Jerry's #1?", null)).toBe(
      "/leagues/987?name=Tom+%26+Jerry%27s+%231%3F",
    );
  });
});
