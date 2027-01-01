import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FinalStandings as Standings, StandingsRow } from "@/lib/league-schedule/final-standings";
import { BracketStrip } from "./bracket-strip";
import { BracketViewStack } from "./bracket-view-stack";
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

/** The words a reader hears, with the markup taken out. */
const text = (html: string) => html.replace(/<[^>]*>/g, "");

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
    expect(html.match(/\bband\b|ss-row-mine/g)).toHaveLength(3);
    expect(html).toContain("Final standings");
    expect(html).toContain("The season is over. Every place is recorded.");
    expect(html).toContain("Champion");
    expect(html).not.toMatch(/Locked|Pending|Best record/);
    expect(html).toContain("Your team");
    expect(html).toContain('id="final-standings-title"');
  });

  it("groups the teams by what is left to them while the playoffs run", () => {
    const html = render({
      state: "in_progress",
      notes: [],
      gamesLeft: 3,
      rows: [row(1, "Alder", 1, 2), row(2, "Birch", 2, 3), row(3, "Cedar", 3)],
    });
    const words = text(html);
    expect(html).toContain("Finishing places so far");
    expect(words).toContain("Places locked1 of 3");
    expect(words).toContain("Can still win the title1");
    expect(words).toContain("Playoff games left3");
    expect(words).toContain("Each bar runs from 1st to 3rd.");
    expect(words).toContain("Can finish1st to 2nd");
    expect(words).toContain("Can finish2nd to 3rd");
    expect(html).toContain(">Can finish</p>");
    expect(words.indexOf("Alder")).toBeLessThan(words.indexOf("Playing for a place"));
    expect(words.indexOf("Playing for a place")).toBeLessThan(words.indexOf("Birch"));
    expect(words.indexOf("Locked in")).toBeLessThan(words.indexOf("Cedar"));
    expect(words).toContain("Last place possible");
    expect(words).not.toMatch(/Pending|Champion|Not every place/);
    expect(html).toMatch(/ss-track-lamp/);
  });

  it("leaves out the figures it does not have", () => {
    const words = text(
      render({
        state: "in_progress",
        notes: [],
        gamesLeft: null,
        rows: [row(1, "Alder", 1), row(2, "Birch", 2, 3), row(3, "Cedar", 2, 3)],
      }),
    );
    expect(words).not.toMatch(/Can still win the title|Playoff games left/);
  });

  it("fills only the places a range holds, and says there is a gap", () => {
    const gapped = { ...row(1, "Alder", 1, 4), places: [1, 2, 4] };
    const html = render({
      state: "in_progress",
      notes: [],
      rows: [gapped, row(2, "Birch", 1, 4), row(3, "Cedar", 1, 4), row(4, "Dogwood", 1, 4)],
    });
    const first = html.slice(html.indexOf("<li"), html.indexOf("</li>"));
    const cells = first.match(/class="ss-track-cell[^"]*"/g)!;
    expect(cells).toHaveLength(4);
    expect(cells.map((c) => c.includes("ss-track-on"))).toEqual([true, true, false, true]);
    expect(html.split("Not every place in between is possible.")).toHaveLength(2);
    expect(text(first)).toContain("Can finish1st to 4th");
  });

  it("says an unrecorded place in the past, with no word of what a team can still do", () => {
    const html = render({ state: "unrecorded", notes: [], rows: [row(1, "Alder", 1, 2), row(2, "Birch", 1)] });
    const words = text(html);
    expect(words).toContain("Place not recorded1st to 2nd");
    expect(words).toContain("could have finished");
    expect(words).toContain("1 of 2 places was recorded.");
    expect(words).toContain("Recorded");
    expect(words).not.toMatch(/Can finish|can still|Last place possible/);
    expect(html).not.toMatch(/class="[^"]*\bband\b/);
  });

  it("writes two headline figures in two columns", () => {
    const html = render({
      state: "in_progress",
      notes: [],
      gamesLeft: null,
      rows: [row(1, "Alder", 1, 2), row(2, "Birch", 1, 2)],
    });
    const summary = html.slice(html.indexOf("<dl"), html.indexOf("</dl>"));
    expect(summary.match(/<dt/g)).toHaveLength(2);
    expect(summary).toContain("sm:grid-cols-2");
    expect(summary).not.toContain("sm:grid-cols-3");
  });

  it("tags the leader of a league with no playoffs by record, not as champion", () => {
    const html = render({ state: "final", notes: [], byRecord: true, rows: [row(1, "Alder", 1)] });
    expect(html).toContain("Best record");
    expect(html).not.toMatch(/Champion|bg-lamp/);
  });

  it("renders nothing when hidden and a sentence with no list without a bracket", () => {
    expect(render({ state: "hidden", notes: [], rows: [] })).toBe("");
    const html = render({ state: "no_bracket", notes: ["Sleeper has no bracket for this league."], rows: [] });
    expect(html).toContain("Sleeper has no bracket for this league.");
    expect(html).not.toContain("<ol");
    expect(html).not.toContain("Final standings");
  });
});

describe("BracketStrip", () => {
  const strip = (rows: StandingsRow[], own: number | null, username: string | null = null) =>
    renderToStaticMarkup(
      <BracketStrip
        standings={{ state: "in_progress", notes: [], rows }}
        ownRosterId={own}
        sleeperLeagueId="123"
        linkUsername={username}
      />,
    );
  const open = [row(1, "Alder", 1, 4), row(2, "Birch", 1, 4), row(3, "Cedar", 1, 4)];
  const decided = [row(1, "Alder", 1), row(2, "Birch", 5), row(3, "Cedar", 2, 3)];

  it("is one link to the bracket view", () => {
    const html = strip(open, null);
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toContain('href="/leagues/123/matchups?view=bracket"');
    expect(text(html)).toContain("See the playoff bracket");
  });

  it("stays past tense once the season is over", () => {
    const draw = (state: "final" | "unrecorded") =>
      text(
        renderToStaticMarkup(
          <BracketStrip
            standings={{ state, notes: [], rows: decided }}
            ownRosterId={2}
            sleeperLeagueId="123"
            linkUsername={null}
          />,
        ),
      );
    expect(draw("final")).toContain("The title is decided. Your team finished 5th.");
    expect(draw("final")).not.toContain("under way");
    expect(draw("unrecorded")).toContain("Open the bracket view for the playoff games.");
    expect(draw("unrecorded")).not.toMatch(/under way|can still|title is decided/);
  });

  it("says why when there is no bracket to open", () => {
    const note = "Sleeper has no bracket for this league, so there are no finishing places to show.";
    const words = text(
      renderToStaticMarkup(
        <BracketStrip
          standings={{ state: "no_bracket", notes: [note], rows: [] }}
          ownRosterId={null}
          sleeperLeagueId="123"
          linkUsername={null}
        />,
      ),
    );
    expect(words).toContain(note);
    expect(words).not.toContain("for the playoff games");
  });

  it("carries the handle the reader arrived on", () => {
    expect(strip(open, null, "sam")).toContain(
      'href="/leagues/123/matchups?view=bracket&amp;username=sam"',
    );
  });

  it("says when your range has a gap", () => {
    const gapped = { ...row(2, "Birch", 1, 4), places: [1, 2, 4] };
    expect(text(strip([gapped], 2))).toContain(
      "Your team can finish 1st to 4th. Not every place in between is possible.",
    );
    expect(text(strip(open, 2))).not.toContain("Not every place");
  });

  it("counts the contenders and says where your open team can land", () => {
    expect(text(strip(open, 2))).toContain(
      "3 teams can still win the title. Your team can finish 1st to 4th.",
    );
    expect(text(strip(open.slice(0, 1), null))).toContain("1 team can still win the title.");
  });

  it("says the title is decided and where a locked team sits", () => {
    expect(text(strip(decided, 2))).toContain("The title is decided. Your team is locked into 5th.");
    expect(text(strip(decided, null))).not.toContain("Your team");
  });
});

describe("BracketViewStack", () => {
  it("reads the brackets before the finishing places", () => {
    const html = renderToStaticMarkup(
      <BracketViewStack bracket={<p>brackets</p>} standings={<p>places</p>} />,
    );
    expect(html.indexOf("brackets")).toBeLessThan(html.indexOf("places"));
  });
});
