import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { grade, results } from "./results-fixtures";
import { teamReview } from "@/lib/mock-draft/grade-words";
import { ResultsView, resultsText, type ResultsViewProps } from "./results-view";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const draw = (props: ResultsViewProps) => renderToStaticMarkup(<ResultsView {...props} />);

const LINEUPS = [{ seat: 2, rank: 1, points: 120, lowestSpot: "RB" as const }];

it("has one h1 and the blocks in order as h2", () => {
  const html = draw(results({ lineups: LINEUPS }));
  expect(html.match(/<h1/g)).toHaveLength(1);
  const headings = [...html.matchAll(/<h2[^>]*>([^<]*)<\/h2>/g)].map((match) => match[1]);
  expect(headings).toEqual([
    "Your draft",
    "Awards and steals",
    "Value by pick",
    "Strength by position",
    "Draft grades",
    "Best starting lineups",
    "Draft board",
    "Teams",
    "Share your draft",
  ]);
});

it("shows the format, source, date and the reader's grade", () => {
  const html = draw(results());
  expect(html).toContain(
    "3 teams, 1 rounds, Superflex, TE premium. Finished December 30, 2026. Values from FF Beacon.",
  );
  expect(html).toContain('<span class="sr-only">Grade </span><span class="inline-block origin-left"><span role="img" aria-label="A minus">A-</span></span>');
  expect(html).toContain("1st of 3 teams");
  expect(html).toContain("89</span> out of 100. An average team scores about 50 to 60.");
  expect(html).toContain("Pick 1.02. Ranked 2nd, taken 2nd.");
  expect(html).toContain('href="/mock-draft/new"');
  expect(html).toContain("Run it again");
  expect(draw({ ...results(), runAgainHref: null })).not.toContain("Run it again");
  expect(html).not.toContain("Start another mock draft");
  expect(html).toContain("Copy results: the draft as plain text");
});

it("leaves the lineup ranking out with no projections, and says it once", () => {
  for (const lineups of [null, [{ seat: 2, rank: null, points: null, lowestSpot: null }]]) {
    const html = draw(results({ lineups }));
    expect(html).not.toContain("Best starting lineups");
    expect(html.match(/There are no projections right now/g)).toHaveLength(1);
  }
});

it("puts a team's steals first among its best picks, marked in words", () => {
  const steal = { seat: 2, pickNo: 2, playerId: "2", playerName: "Player 2", position: "QB" as const, place: 9, rank: 2, gap: 7, big: false, surplus: null };
  const html = draw(results({ steals: [steal] }));
  const panel = html.slice(html.indexOf("Your draft"), html.indexOf("Awards and steals"));
  expect(panel).toContain("Steal, 7 places");
});

it("prints the places between rank and pick on a best pick, also when ADP made the gap smaller", () => {
  const steal = { seat: 2, pickNo: 2, playerId: "2", playerName: "Player 2", position: "QB" as const, place: 90, rank: 20, gap: 30, big: true, surplus: null };
  const html = draw(results({ steals: [steal] }));
  const panel = html.slice(html.indexOf("Your draft"), html.indexOf("Awards and steals"));
  expect(panel).toContain("Big steal, 70 places");
});

it("leaves only the best pick sentence out of the headline review, as the picks stand beside it", () => {
  const before = "A-, 1st of 3 in the room. This draft scored 20% above the room average.";
  const after = "The one to argue about is B.J. Green at pick 40, a spot that was worth more than the player.";
  const own = grade(2, 1, {
    bestPick: { playerName: "A.J. Brown", pickNo: 33, surplus: 4003 },
    review: `${before} Their best pick for value was A.J. Brown at pick 33. ${after}`,
  });
  expect(teamReview(own, [], null, true)).toBe(`${before} ${after}`);
  expect(teamReview({ ...own, review: before, bestPick: null }, [], null, true)).toBe(before);
  const html = draw(results({ grades: [own] }));
  const panel = html.slice(html.indexOf("Your draft"), html.indexOf("Awards and steals"));
  expect(panel).toContain(after);
  expect(panel).not.toContain("best pick for value");
});

it("says a first place shared with another team is tied", () => {
  const html = draw(results({ grades: [grade(1, 1, { score: 96 }), grade(2, 1, { score: 96 }), grade(3, 3)] }));
  expect(html).toContain("Tied for 1st of 3 teams");
  expect(draw(results())).toContain(">1st of 3 teams");
});

it("gives each table control a name of its own", () => {
  const html = draw(results({ lineups: LINEUPS }));
  const names = [...html.matchAll(/Show as a table<span class="sr-only">([^<]*)<\/span>/g)].map((match) => match[1]);
  expect(names).toEqual([": value by pick", ": strength by position", ": best starting lineups"]);
});

it("keeps the three picks and today's words with no grade", () => {
  const html = draw(results({ grades: null, gradesOff: true }));
  const panel = html.slice(html.indexOf("Your draft"), html.indexOf("Awards and steals"));
  expect(panel).toContain("Draft grades are switched off right now.");
  expect(panel).toContain("Best picks");
  expect(panel).not.toContain("What the grade means");
  expect(draw(results({ mySeat: null, grades: null }))).not.toContain("Best draft");
});

it("gives each team heading its letter, and nothing with no grades", () => {
  const spoken = '<span class="sr-only"> Grade </span>';
  expect(draw(results()).split(spoken)).toHaveLength(4);
  expect(draw(results({ grades: null }))).not.toContain(spoken);
});

it("shows a watcher the best draft of the room and only the page link to share", () => {
  const html = draw(results({ mySeat: null, finishedAt: null }));
  expect(html).not.toContain("Your draft");
  expect(html).toContain("Best draft</h2>");
  expect(html).toContain("Team 2, Sam</p>");
  expect(html).not.toContain("(You)");
  expect(html).not.toContain("Copy image");
  expect(html).not.toContain("Finished");
  expect(html).toContain("Copy page link");
});

it("offers a drafter both pictures and the public card, and no link to the pictures", () => {
  const html = draw(results());
  expect(html).toContain("Copy image: your draft card");
  expect(html).toContain("Copy tall image: your draft card");
  expect(html).toContain("Public draft card");
  expect(html).not.toContain("Copy image link");
});

it("leaves the value source out when none is stored", () => {
  const html = draw(results({ sourceName: null, grades: null, lineups: null }));
  expect(html).not.toContain("Values from");
  expect(html).toContain("Finished December 30, 2026.");
});

it("says grading is switched off, and does not say it failed", () => {
  const html = draw(results({ grades: null, gradesOff: true }));
  expect(html).toContain("Draft grades are switched off right now.");
  expect(html).not.toContain("Grades could not be loaded.");
});

it("copies that a grade did not load, never that the team was not graded", () => {
  const text = resultsText(results({ grades: null, lineups: null, gradesFailed: true }));
  expect(text).toContain("Team 1, Jo (grade did not load)");
  expect(text).not.toContain("not graded");
});

it("says the draft is still going, with a way back to the room", () => {
  const html = draw({ finished: false, roomName: "Friday mock", roomHref: "/mock-draft/ABC123" });
  expect(html).toContain("This draft is still going.");
  expect(html).toContain('href="/mock-draft/ABC123"');
  expect(html).not.toContain("Draft grades");
});

it("copies plain lines with rookie numbers, changed picks and missing grades", () => {
  expect(resultsText(results({ grades: null })).split("\n")).toEqual([
    "Friday mock",
    "Superflex, TE premium, 3 teams, 1 rounds",
    "",
    "Team 1, Jo (not graded)",
    "1.01 Player 1, QB, BAL (changed)",
    "",
    "Team 2, Sam (not graded)",
    "1.02 Player 2, QB, BAL",
    "",
    "Team 3 (not graded)",
    "1.03 2027 Rookie Pick 1.01",
    "",
    "https://ffbeacon.com/mock-draft/ABC123/results",
  ]);
});

it.each([
  ["A", "A"],
  ["A+", "A plus"],
  ["B-", "B minus"],
])("prints %s once, in the hero and in the copied text", (letter, spoken) => {
  const data = results({ grades: [grade(2, 1, { letter })] });
  expect(draw(data)).toContain(`<span class="sr-only">Grade </span><span class="inline-block origin-left"><span role="img" aria-label="${spoken}">${letter}</span></span></p>`);
  expect(resultsText(data)).toContain(`Team 2, Sam (${letter})`);
});

it("keeps the board and teams when the grades could not be loaded", () => {
  const html = draw(results({ grades: null, lineups: null, gradesFailed: true }));
  expect(html).toContain("Grades could not be loaded.");
  expect(html).toContain("Lineup rankings could not be loaded.");
  expect(html).toContain("Draft board");
});
