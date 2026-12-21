import { describe, expect, it } from "vitest";
import { mastheadTeamStrip, type MastheadTeamInput } from "./masthead-team-decision";

const viewer = {
  username: "beacon",
  sleeperUserId: "111",
  displayName: null,
  avatar: null,
  source: "saved",
} as const;

function input(over: Partial<MastheadTeamInput> = {}): MastheadTeamInput {
  return {
    switchOn: true,
    viewer,
    roster: { teamName: "Show Me The Money", wins: 2, losses: 12, ties: 0 },
    statusLabel: "Rebuilder",
    ...over,
  };
}

describe("mastheadTeamStrip", () => {
  it("returns the name, record and status", () => {
    expect(mastheadTeamStrip(input())).toEqual({
      teamName: "Show Me The Money",
      record: "2-12",
      status: "Rebuilder",
    });
  });

  it("adds ties to the record", () => {
    const out = mastheadTeamStrip(
      input({ roster: { teamName: "A", wins: 2, losses: 12, ties: 1 } }),
    );
    expect(out?.record).toBe("2-12-1");
  });

  it("returns null with the switch off", () => {
    expect(mastheadTeamStrip(input({ switchOn: false }))).toBeNull();
  });

  it("returns null with no viewer", () => {
    expect(mastheadTeamStrip(input({ viewer: null }))).toBeNull();
  });

  it("returns null with no matched roster", () => {
    expect(mastheadTeamStrip(input({ roster: null }))).toBeNull();
  });

  it("returns null when the team has no name", () => {
    expect(
      mastheadTeamStrip(input({ roster: { teamName: "  ", wins: 1, losses: 1, ties: 0 } })),
    ).toBeNull();
  });

  it("leaves the status out when the cache holds none", () => {
    expect(mastheadTeamStrip(input({ statusLabel: null }))?.status).toBeNull();
  });

  it("leaves the record out when it is not stored, never a zero", () => {
    const out = mastheadTeamStrip(
      input({ roster: { teamName: "A", wins: null, losses: null, ties: null } }),
    );
    expect(out?.record).toBeNull();
  });

  it("shows 0-0 only when the row says 0 wins and 0 losses", () => {
    const out = mastheadTeamStrip(
      input({ roster: { teamName: "A", wins: 0, losses: 0, ties: 0 } }),
    );
    expect(out?.record).toBe("0-0");
  });
});
