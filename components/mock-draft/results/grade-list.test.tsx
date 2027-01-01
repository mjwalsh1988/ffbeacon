import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { gradeText, letterFor } from "@/lib/draft-grading/scale";
import { GradeList, type GradeListProps } from "./grade-list";
import { NO_PROJECTIONS } from "@/lib/mock-draft/grade-words";
import { pickOf } from "../board/board-fixtures";
import { grade, results } from "./results-fixtures";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const draw = (over: Partial<GradeListProps> = {}) => {
  const data = results();
  return renderToStaticMarkup(
    <GradeList
      grades={data.grades}
      seats={data.seats}
      picks={data.picks}
      steals={data.steals}
      sourceName="FF Beacon"
      playerHref={(id) => (id === "1" ? "/players/player-one" : null)}
      headingId="grades"
      mySeat={null}
      {...over}
    />,
  );
};

it("lists teams by rank, each a native disclosure with the grade in words", () => {
  const html = draw();
  expect(html.match(/<details/g)).toHaveLength(3);
  expect(html.indexOf("Review for team 2")).toBeLessThan(html.indexOf("Review for team 1"));
  expect(html).toContain('<span role="img" aria-label="A minus">A-</span><span class="sr-only"> grade</span>');
  expect(html).toContain('<span role="img" aria-label="A">A</span><span class="sr-only"> grade</span>');
  expect(html).toContain('<span role="img" aria-label="A plus">A+</span><span class="sr-only"> grade</span>');
  expect(html).toContain("1st of 3, 89 out of 100");
  expect(html).toContain("Team 1, Jo</span>");
  expect(html).toContain("Computer mode: </span>Rebuilder");
});

it("names the first of the Best picks list as the best pick, never the engine's own", () => {
  // Team 1 took Player 1 at pick 1 and a later player who lasted past his rank.
  const late = pickOf(3, 9, 1);
  const picks = [...[4, 5, 6, 7, 8].map((n, i) => pickOf(i + 1, 2, n + 10)), late];
  const own = grade(1, 1, {
    bestPick: { playerName: "Kenneth Walker III", pickNo: 22, surplus: 900 },
    worstPick: { playerName: "Player 3", pickNo: 9, surplus: -5 },
    review:
      "A, 1st of 3 in the room. Their best pick for value was Kenneth Walker III at pick 22. " +
      "The one to argue about is Player 3 at pick 9, a spot that was worth more than the player.",
  });
  const html = draw({ grades: [own], picks });
  expect(html).not.toContain("Kenneth Walker III");
  expect(html).toContain("Their best pick for value was Player 3 at pick 9.");
  // He lasted past his rank, so he is not the one to argue about as well.
  expect(html).not.toContain("The one to argue about");
  // With nobody who lasted past his rank, no best pick is claimed.
  expect(draw({ grades: [own], picks: [pickOf(1, 1, 30)] })).not.toContain("best pick for value");
});

it("says tied for teams with one score", () => {
  const html = draw({ grades: [grade(1, 1, { score: 96 }), grade(2, 1, { score: 96 }), grade(3, 3)] });
  expect(html.match(/Tied for 1st of 3, 96 out of 100/g)).toHaveLength(2);
  expect(html).toContain("3rd of 3, 87 out of 100");
});

it("puts the reader's team first and marks it in words and color, on the line only", () => {
  const html = draw({ mySeat: 1 });
  expect(html.indexOf("Review for team 1")).toBeLessThan(html.indexOf("Review for team 2"));
  expect(html).toContain("Team 1, Jo (You)</span>");
  expect(html.match(/ss-row-mine/g)).toHaveLength(1);
  expect(html).toMatch(/<summary class="[^"]*ss-row-mine/);
});

it("draws every score on one scale with the average marked, as decoration", () => {
  const html = draw();
  for (const width of [89, 88, 87]) expect(html).toContain(`style="width:${width}%"`);
  expect(html.match(/left:50%;width:10%/g)).toHaveLength(3);
});

it("says once that there were no projections", () => {
  const html = draw({ noProjections: true });
  expect(html.match(/There are no projections right now, so lineups are not graded\./g)).toHaveLength(1);
  expect(html).not.toContain("When projections are out");
});

it("does not repeat the missing projections in each team's details, in today's words or older ones", () => {
  const omitted = (["lineup", "construction", "reliability"] as const).map((key) => ({
    key,
    label: `Part ${key}`,
    why: key === "lineup" ? "No projections for this format, so lineups are not graded." : NO_PROJECTIONS,
  }));
  const grades = [grade(1, 1, { omitted: [...omitted, { key: "future", label: "Future assets", why: "No value yet." }] })];
  const html = draw({ grades, noProjections: true });
  expect(html.match(/projections/g)).toHaveLength(1);
  expect(html).toContain("Left out: Future assets. No value yet.");
  expect(draw({ grades })).toContain("Left out: Part lineup.");
});

it("still says there were no projections while grades are switched off", () => {
  expect(draw({ grades: null, off: true, noProjections: true }).split(NO_PROJECTIONS)).toHaveLength(2);
  expect(draw({ grades: null, off: true })).not.toContain(NO_PROJECTIONS);
});

it("shows every part with its sentence, and the whole review, whatever the grade", () => {
  const evidence = "Ranks 3rd of 3 for the value of their picks, below the room average.";
  const last = grade(1, 3, {
    components: [{ key: "market", label: "Value", score: 12, weight: 1, evidence }],
    review: `D-, 3rd of 3 in the room. ${evidence}`,
  });
  expect(draw({ grades: [last] }).split(evidence)).toHaveLength(3);
});

it("rounds a part's score down the same way", () => {
  const part = { key: "market", label: "Value", score: 79.9, weight: 0.7, evidence: "" } as const;
  const html = draw({ grades: [grade(1, 1, { components: [part] })] });
  expect(html).toContain("79 out of 100, 70% of the grade");
});

it("rounds a score down, so the figure never contradicts the letter", () => {
  const html = draw({ grades: [grade(1, 1, { score: 62.6 })] });
  expect(html).toContain("62 out of 100");
  expect(html).not.toContain("63 out of 100");
});

it("draws the saved picks as a real table with a caption and row headers", () => {
  const html = draw();
  expect(html).toContain("Picks by Team 1, Jo, with FF Beacon rank and value from when the draft started.");
  expect(html).toContain('<th scope="col"');
  expect(html).toContain('<th scope="row"');
  expect(html).toContain('href="/players/player-one"');
  expect(html).toContain(">Changed</span>");
  expect(html).toContain("999");
});

it("numbers a saved rookie pick and says null values in words", () => {
  const html = draw();
  expect(html).toContain("2027 Rookie Pick 1.01");
  expect(html).toContain("No market value");
  expect(html).toContain('colSpan="2"');
  expect(html).toContain("Not saved for rookie picks");
  expect(html).not.toContain("Not available");
});

it.each([null, []])("says so when there are no grades (%j)", (grades) => {
  const html = draw({ grades });
  expect(html).toContain("Grades are not available for this draft.");
  expect(html).not.toContain("<details");
});

it("says what a grade means, and what the average letter is", () => {
  const html = draw();
  expect(html).toContain("It does not predict wins.");
  expect(html).toContain("Rookie picks count too.");
  expect(html).toContain("An average team scores between about 50 and 60 out of 100, which is a C.");
  expect(gradeText(letterFor(50))).toBe("C");
});

it("shows how much each part counts, in a labeled list", () => {
  const html = draw();
  expect(html).toContain("80 out of 100, 70% of the grade");
  expect(html).toContain('aria-label="What went into the grade"');
});

it("never mentions trades, and mentions rookie picks only when some were drafted", () => {
  const withRookies = draw();
  expect(withRookies).toContain("Left out: Future assets. No value yet.");
  expect(withRookies).not.toContain("Trades");
  const without = draw({ picks: results().picks.filter((pick) => pick.kind === "player") });
  expect(without).not.toContain("Future assets");
  expect(without).not.toContain("Left out");
  expect(without).not.toContain("Rookie picks count too");
});

it("does not call a failed load a draft without grades", () => {
  expect(draw({ grades: null, failed: true })).toContain("Grades could not be loaded. Refresh the page");
});

it("says grading is switched off, with no help on how grades work", () => {
  const html = draw({ grades: null, off: true });
  expect(html).toContain("Draft grades are switched off right now.");
  expect(html).not.toContain("Each grade compares");
  expect(html).not.toContain("Grades are not available for this draft.");
});

it("has the visible word Details in the control's name", () => {
  expect(draw()).toMatch(/<span class="ss-label[^"]*group-open:hidden">Details<\/span>/);
});
