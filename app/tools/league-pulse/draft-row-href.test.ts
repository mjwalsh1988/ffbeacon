import { describe, expect, it } from "vitest";
import { leagueRowHref } from "@/lib/league-links";
import { draftRowHref } from "./draft-row-href";

const league = { league_id: "1048", name: "Harbor League", status: "pre_draft" };

describe("draftRowHref", () => {
  it("opens a waiting or drafting league on Draft when the job is showing", () => {
    expect(draftRowHref(league, null, true, true)).toBe("/leagues/1048/draft");
    expect(draftRowHref({ ...league, status: "drafting" }, null, true, true)).toBe(
      "/leagues/1048/draft",
    );
  });

  it("is leagueRowHref otherwise", () => {
    expect(draftRowHref(league, null, true, false)).toBe(leagueRowHref(league, null, true));
    expect(draftRowHref(league, "keeper", false, true)).toBe(
      leagueRowHref(league, "keeper", false),
    );
    const played = { ...league, status: "in_season", settings: { leg: 4 } };
    expect(draftRowHref(played, null, true, true)).toBe(leagueRowHref(played, null, true));
  });
});
