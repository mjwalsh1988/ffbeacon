/** The opponent from the week's games, and the words the league views print. */
import { describe, expect, it } from "vitest";
import { opponentLabel, opponentWords } from "@/components/league-schedule/format";
import { MIN_COMPLETE_SLATE_TEAMS, playerNflGame } from "./nfl-opponent";
import { weekSlate } from "./test-week-slate";

const find = (team: string | null, over: Partial<Parameters<typeof playerNflGame>[0]> = {}) =>
  playerNflGame({ team, isPast: false, projectedOpponent: null, byTeam: weekSlate(), ...over });

describe("playerNflGame", () => {
  it("gives a player with no projected opponent his team's real game", () => {
    expect(find("PHI")).toEqual({ nflOpponent: "HOU", nflIsHome: true, nflGame: "game" });
  });

  it("says bye only when a complete slate has no game for the team", () => {
    const byTeam = weekSlate(["PHI"]);
    expect(byTeam.size).toBeGreaterThanOrEqual(MIN_COMPLETE_SLATE_TEAMS);
    expect(find("PHI", { byTeam }).nflGame).toBe("bye");
  });

  it("never says bye from a failed or partial read", () => {
    expect(find("PHI", { byTeam: new Map() }).nflGame).toBe("unknown");
    const partial = new Map([...weekSlate(["PHI"])].slice(0, MIN_COMPLETE_SLATE_TEAMS - 1));
    expect(find("PHI", { byTeam: partial }).nflGame).toBe("unknown");
  });

  it("tells a free agent apart from a past week with no stored team", () => {
    expect(find(null).nflGame).toBe("no-team");
    expect(find(null, { isPast: true }).nflGame).toBe("unknown");
  });

  it("does not call a code the NFL does not use a bye", () => {
    expect(find("OAK").nflGame).toBe("unknown");
  });
});

describe("opponent words", () => {
  it.each([
    ["bye", "(BYE)", "on a bye"],
    ["no-team", "(no team)", "no NFL team"],
    ["unknown", "(opponent not available)", "opponent not available"],
    [undefined, "(opponent not available)", "opponent not available"],
  ] as const)("says %s", (nflGame, label, words) => {
    expect(opponentLabel(null, null, nflGame)).toBe(label);
    expect(opponentWords(null, null, nflGame)).toBe(words);
  });

  it("prints an opponent as before", () => {
    expect(opponentLabel("HOU", true, "game")).toBe("(vs HOU)");
    expect(opponentWords("HOU", false, "game")).toBe("away at HOU");
  });
});
