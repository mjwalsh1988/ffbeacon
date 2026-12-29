import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FinalStandings as Standings, StandingsRow } from "@/lib/league-schedule/final-standings";
import { FinalStandings } from "./final-standings";

const row = (id: number, name: string, best: number, worst = best): StandingsRow => ({
  id,
  name,
  handle: null,
  avatar: null,
  record: { wins: 9, losses: 5, ties: 0 },
  pointsFor: 1400,
  best,
  worst,
  places: Array.from({ length: worst - best + 1 }, (_, i) => best + i),
  locked: best === worst,
  decidedBy: best === worst ? "Placed by regular season record" : null,
});

const render = (standings: Standings) =>
  renderToStaticMarkup(<FinalStandings standings={standings} ownRosterId={2} />);

describe("FinalStandings", () => {
  it("draws one list with the podium first once the season is over", () => {
    const html = render({
      state: "final",
      notes: [],
      rows: [row(1, "Alder", 1), row(2, "Birch", 2), row(3, "Cedar", 3), row(4, "Dogwood", 4)],
    });
    expect(html.match(/<ol/g)).toHaveLength(1);
    expect(html.match(/<li/g)).toHaveLength(4);
    for (const place of ["1st", "2nd", "3rd", "4th"]) {
      expect(html.split(`>${place}<`)).toHaveLength(2);
    }
    expect(html.indexOf("Alder")).toBeLessThan(html.indexOf("Birch"));
    expect(html.match(/band|ss-row-mine/g)).toHaveLength(3);
    expect(html).toContain("Final standings");
    expect(html).toContain("The season is over. Every place is recorded.");
    expect(html).toContain("Champion");
    expect(html).not.toMatch(/Locked|Pending|Best record/);
    expect(html).toContain("Your team");
    expect(html).toContain('id="final-standings-title"');
  });

  it("gives ranges in words and no podium while the playoffs run", () => {
    const html = render({
      state: "in_progress",
      notes: [],
      rows: [row(1, "Alder", 1, 4), row(2, "Birch", 3, 6), row(3, "Cedar", 5)],
    });
    expect(html).toContain("Finishing places so far");
    expect(html).toContain("Locked");
    expect(html).toContain("1 of 3 places is locked.");
    expect(html).toContain(">Can finish 3rd to 6th<");
    expect(html).toContain("Pending");
    expect(html).not.toMatch(/class="[^"]*\bband\b|Champion/);
  });

  it("says an unrecorded place in the past, with no word of what a team can still do", () => {
    const html = render({ state: "unrecorded", notes: [], rows: [row(1, "Alder", 1, 6), row(2, "Birch", 7)] });
    expect(html).toContain(">Place not recorded, 1st to 6th<");
    expect(html).toContain("Not recorded");
    expect(html).toContain("1 of 2 places was recorded.");
    expect(html).not.toMatch(/Can finish|Pending/);
  });

  it("tags the leader of a league with no playoffs by record, not as champion", () => {
    const html = render({ state: "final", notes: [], byRecord: true, rows: [row(1, "Alder", 1)] });
    expect(html).toContain("Best record");
    expect(html).not.toContain("Champion");
  });

  it("renders nothing when hidden and a sentence with no list without a bracket", () => {
    expect(render({ state: "hidden", notes: [], rows: [] })).toBe("");
    const html = render({ state: "no_bracket", notes: ["Sleeper has no bracket for this league."], rows: [] });
    expect(html).toContain("Sleeper has no bracket for this league.");
    expect(html).not.toContain("<ol");
    expect(html).not.toContain("Final standings");
  });
});
