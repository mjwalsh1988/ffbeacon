import { describe, expect, it } from "vitest";
import { buildLeagueFormatTags, buildLeagueScoringTags, leagueHasIdp } from "./league-format-tags";

describe("leagueHasIdp (plan R-28)", () => {
  it("is true for any starting IDP token", () => {
    for (const slot of ["DL", "LB", "DB", "IDP_FLEX"]) {
      expect(leagueHasIdp(["QB", "RB", slot, "BN"])).toBe(true);
    }
  });

  it("is false for an offense-only league and ignores bench slots", () => {
    expect(leagueHasIdp(["QB", "RB", "WR", "TE", "FLEX", "K", "DEF", "BN", "BN"])).toBe(false);
    expect(leagueHasIdp(null)).toBe(false);
  });
});

describe("buildFormatTags with IDP slots", () => {
  it("emits the IDP position tags, and none for an offense-only league", () => {
    const idp = buildLeagueFormatTags({ rosterPositions: ["QB", "RB", "WR", "TE", "DL", "LB", "DB", "IDP_FLEX", "BN"], scoringSettings: {}, teamCount: 12 });
    const labels = idp.map((t) => t.label).join(" ");
    expect(labels).toMatch(/DL/);
    expect(labels).toMatch(/LB/);
    expect(labels).toMatch(/DB/);
    expect(labels).toMatch(/IDP/);
    const plain = buildLeagueFormatTags({ rosterPositions: ["QB", "RB", "WR", "TE", "FLEX", "BN"], scoringSettings: {}, teamCount: 12 });
    expect(plain.map((t) => t.label).join(" ")).not.toMatch(/IDP|DL|LB|\bDB\b/);
  });
});

const tags = (settings: unknown) => buildLeagueScoringTags(settings);
const tag = (settings: unknown, key: string) => tags(settings).find((t) => t.key === key);
const lines = (settings: unknown, key: string) =>
  tag(settings, key)?.details?.lines.map((l) => `${l.label}: ${l.value}`);

describe("buildLeagueScoringTags details", () => {
  it("lists the reception value and every adjustment, negative ones included", () => {
    expect(lines({ rec: 1, bonus_rec_rb: -0.5, bonus_rec_wr: 0 }, "sc-rec")).toEqual([
      "Reception: 1 point",
      "Bonus per running back reception: -0.5 points",
    ]);
  });

  it("says a standard league pays no points, also with no settings at all", () => {
    for (const settings of [null, undefined, { rec: 0 }]) {
      expect(tags(settings).map((t) => t.label)).toEqual(["Standard"]);
      expect(lines(settings, "sc-rec")).toEqual(["Reception: no points"]);
    }
  });

  it("gives the bonus and the total per catch for each premium", () => {
    const s = { rec: 1, bonus_rec_te: 0.5, bonus_rec_rb: 0.25, bonus_rec_wr: 1 };
    expect(lines(s, "sc-tep")).toEqual([
      "Bonus per tight end reception: 0.5 points",
      "Total per tight end reception: 1.5 points",
    ]);
    expect(lines(s, "sc-rbrec")?.[1]).toBe("Total per running back reception: 1.25 points");
    expect(lines(s, "sc-wrrec")?.[1]).toBe("Total per receiver reception: 2 points");
  });

  it("keeps the flat first down label when the values match", () => {
    expect(tag({ rec_fd: 0.5, rush_fd: 0.5, pass_fd: 0 }, "sc-fd")?.label).toBe("1st down +0.5");
  });

  it("names uneven first downs in words and lists each value", () => {
    const s = { rec_fd: 1, rush_fd: 0.5, pass_fd: 0 };
    expect(tag(s, "sc-fd")?.label).toBe("First down points");
    expect(lines(s, "sc-fd")).toEqual([
      "Receiving first down: 1 point",
      "Rushing first down: 0.5 points",
    ]);
  });

  it("shows the flat tag beside position tags, with the same values", () => {
    const s = { rec_fd: 0.5, bonus_fd_te: 0.25 };
    expect(tag(s, "sc-fd")?.label).toBe("1st down +0.5");
    expect(lines(s, "sc-fd")).toEqual(lines(s, "sc-fd-TE"));
    expect(lines(s, "sc-fd-TE")).toEqual([
      "Receiving first down: 0.5 points",
      "Bonus per tight end first down: 0.25 points",
    ]);
  });

  it("states passing yards per point only when it divides cleanly", () => {
    expect(lines({ pass_td: 4, pass_yd: 0.04 }, "sc-passtd")).toEqual([
      "Passing touchdown: 4 points",
      "Passing yards: 1 point per 25 passing yards",
    ]);
    expect(lines({ pass_td: 4, pass_yd: 0.03 }, "sc-passtd")?.[1]).toBe(
      "Passing yards: 0.03 points per passing yard",
    );
    expect(lines({ pass_td: 6, pass_yd: 0 }, "sc-passtd")).toEqual(["Passing touchdown: 6 points"]);
  });

  it("lists non-standard touchdown values", () => {
    expect(lines({ rush_td: 4, rec_td: 4 }, "sc-td")).toEqual([
      "Rushing touchdown: 4 points",
      "Receiving touchdown: 4 points",
    ]);
    expect(lines({ rush_td: 6, rec_td: 8 }, "sc-rectd")).toEqual(["Receiving touchdown: 8 points"]);
  });

  it("lists each paying yardage tier by its range and explains that tiers do not stack", () => {
    const s = { bonus_rush_yd_100: 2, bonus_rush_yd_200: 4, bonus_rec_yd_100: 0 };
    expect(lines(s, "sc-ydbonus")).toEqual([
      "Bonus for 100 to 199 rushing yards: 2 points",
      "Bonus for 200 or more rushing yards: 4 points",
    ]);
    expect(tag(s, "sc-ydbonus")?.details?.note).toBe(
      "Only the highest tier reached in each category counts.",
    );
  });

  it("tags a league whose only yardage bonus is 400 passing yards", () => {
    expect(lines({ bonus_pass_yd_400: 3 }, "sc-ydbonus")).toEqual([
      "Bonus for 400 or more passing yards: 3 points",
    ]);
  });

  it("notes stacking long touchdowns only when one category pays both", () => {
    const both = { rec_td_40p: 1, rec_td_50p: 2 };
    expect(lines(both, "sc-longtd")).toEqual([
      "Receiving touchdown of 40 or more yards: 1 point",
      "Receiving touchdown of 50 or more yards: 2 points",
    ]);
    expect(tag(both, "sc-longtd")?.details?.note).toBe(
      "A touchdown of 50 or more yards earns both bonuses.",
    );
    expect(tag({ rec_td_40p: 1, rush_td_50p: 2 }, "sc-longtd")?.details?.note).toBeUndefined();
  });

  it("gives every scoring tag at least one line", () => {
    const all = tags({
      rec: 0.5,
      bonus_rec_te: 0.5,
      bonus_rec_rb: 0.5,
      bonus_rec_wr: 0.5,
      bonus_fd_qb: 1,
      pass_fd: 1,
      pass_td: 0,
      rush_td: 0,
      bonus_pass_yd_300: 1,
      pass_td_40p: 1,
    });
    expect(all.every((t) => (t.details?.lines.length ?? 0) > 0)).toBe(true);
  });
});

describe("buildLeagueScoringTags float values", () => {
  const first = (s: unknown) => buildLeagueScoringTags(s).find((t) => t.key === "sc-fd");

  it("treats first down values that match to 3 decimals as equal", () => {
    const tag = first({ rec_fd: 0.10000000149011612, rush_fd: 0.1 });
    expect(tag?.label).toBe("1st down +0.1");
    expect(tag?.details?.lines.map((l) => l.value)).toEqual(["0.1 points", "0.1 points"]);
  });

  it("reads a 32-bit passing yard value as a whole number of yards", () => {
    const tag = buildLeagueScoringTags({ pass_td: 4, pass_yd: 0.019999999552965164 }).find(
      (t) => t.key === "sc-passtd",
    );
    expect(tag?.details?.lines[1]?.value).toBe("1 point per 50 passing yards");
  });
});
