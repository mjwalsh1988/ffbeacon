import { describe, expect, it } from "vitest";
import {
  parseEntryId,
  playerEntryId,
  poolEntryKey,
  rookiePickEntryId,
  savedPickFields,
  type PlayerEntry,
  type RookiePickEntry,
} from "./types";

const UUID = "2f0c8a1e-1111-4222-8333-944455556666";

const rookie: RookiePickEntry = {
  kind: "rookie_pick",
  entryId: "r:2027",
  classYear: 2027,
  round: 1,
  slot: 2,
  estimatedValue: 900,
};

const player: PlayerEntry = {
  kind: "player",
  entryId: playerEntryId(UUID),
  playerId: UUID,
  sleeperId: "1",
  name: "Amon-Ra St. Brown",
  sortName: "st. brown amon-ra",
  position: "WR",
  nflTeam: "DET",
  ageDecimal: 27.2,
  isRookie: false,
  value: null,
  overallRank: 6,
  positionRank: 4,
  tier: 2,
  adp: 7.1,
  production: null,
  stats: null,
  injury: null,
};

describe("entry ids", () => {
  it("round trips a player id", () => {
    const id = playerEntryId(UUID);
    expect(id).toBe(`p:${UUID}`);
    expect(parseEntryId(id)).toEqual({ kind: "player", playerId: UUID });
  });

  it("round trips the next rookie pick of a class", () => {
    const id = rookiePickEntryId(2027);
    expect(id).toBe("r:2027");
    expect(parseEntryId(id)).toEqual({ kind: "rookie_pick", classYear: 2027 });
  });

  it.each([
    "",
    "p:",
    "x:1",
    "p:'or-1=1",
    "p:not-a-uuid",
    `p:${UUID.toUpperCase()}`,
    `p:${UUID}\n`,
    ` p:${UUID}`,
    UUID,
    "r:",
    "r:27",
    "r:1999",
    "r:2101",
    "r:20277",
    "r:2027:1:1",
  ])("rejects %j", (text) => {
    expect(parseEntryId(text)).toBeNull();
  });

  it("rejects oversize input and anything that is not text", () => {
    expect(parseEntryId(`p:${"a".repeat(1_000_000)}`)).toBeNull();
    for (const input of [null, undefined, 2027, {}, [`p:${UUID}`], ["r:2027"]]) {
      expect(parseEntryId(input)).toBeNull();
    }
  });

  it("gives every rookie pick its own list key, which is not an entry id", () => {
    expect(poolEntryKey(player)).toBe(player.entryId);
    expect(poolEntryKey(rookie)).toBe("r:2027:1:2");
    expect(parseEntryId(poolEntryKey(rookie))).toBeNull();
  });
});

describe("savedPickFields", () => {
  it("keeps what results need about a player, with a missing value left null", () => {
    expect(savedPickFields(player)).toEqual({
      kind: "player",
      entryId: `p:${UUID}`,
      playerId: UUID,
      name: "Amon-Ra St. Brown",
      position: "WR",
      nflTeam: "DET",
      overallRank: 6,
      value: null,
    });
  });

  it("does not store a rookie pick's number", () => {
    expect(savedPickFields(rookie)).toEqual({ kind: "rookie_pick", entryId: "r:2027", classYear: 2027 });
  });
});
