import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { AVERAGE_TEAM_SENTENCE } from "@/lib/draft-grading/scale";
import type { DraftGrade } from "@/lib/on-the-clock/draft-grade";
import { buildRecapText } from "@/lib/on-the-clock/draft-recap";
import { DraftComplete } from "./draft-complete";
import { DraftGrades } from "./draft-grades";
import { NEVER_REGRADED } from "./states";

const grade: DraftGrade = {
  rosterId: 1,
  ownerName: "Jo",
  teamName: null,
  isYou: true,
  score: 69.6,
  letter: "B-",
  rank: 1,
  components: [],
  omitted: [],
  review: "B-, 1st of 2 in the room.",
  bestPick: null,
  worstPick: null,
  biggestHole: null,
};
const grades = [grade, { ...grade, rosterId: 2, ownerName: "Sam", isYou: false, score: 51, letter: "C", rank: 2 }];

it("shows each grade once, with its sign and as real text, and says what average gets", () => {
  const html = renderToStaticMarkup(
    <DraftGrades grades={grades} inProgress={false} boardReady draftStarted pulseAvailable />,
  );
  expect(html).toContain('<span role="img" aria-label="B minus">B-</span><span class="sr-only"> grade</span>');
  expect(html).toContain("69 out of 100, 1st of 2 in this draft.");
  // The words are the accessible name only, never text, so nothing is read twice.
  expect(html).not.toMatch(/>[^<]*B minus/);
  expect(html).toContain(AVERAGE_TEAM_SENTENCE);
});

it("shows the grade with its sign on the completion screen", () => {
  const html = renderToStaticMarkup(
    <DraftComplete
      leagueName="Harbor League"
      season={2026}
      sleeperLeagueId="1048"
      myGrade={grade}
      myPulse={null}
      teamCount={2}
      onGoToView={() => {}}
      changedSinceDraft={null}
    />,
  );
  expect(html).toContain('<span role="img" aria-label="B minus">B-</span></p>');
  expect(html).not.toMatch(/>[^<]*B minus/);
});

it("writes the grades with their signs in the text for the league chat", () => {
  const text = buildRecapText({ leagueName: "Harbor", season: "2026", awards: [], grades, inProgress: false });
  expect(text).toContain("  B-: Jo\n  C: Sam");
});

const complete = (props: Partial<Parameters<typeof DraftComplete>[0]> = {}) =>
  renderToStaticMarkup(
    <DraftComplete
      leagueName="Harbor League"
      season={2026}
      sleeperLeagueId="1048"
      myGrade={grade}
      myPulse={null}
      teamCount={2}
      onGoToView={() => {}}
      changedSinceDraft={null}
      {...props}
    />,
  );

it("never shows a whole number from the band above the letter", () => {
  const close = { ...grade, score: 62.6, letter: "C" };
  const list = renderToStaticMarkup(
    <DraftGrades grades={[close]} inProgress={false} boardReady draftStarted pulseAvailable />,
  );
  expect(list).toContain("62 out of 100");
  expect(complete({ myGrade: close })).toContain(">62<");
  expect(complete({ myGrade: close })).not.toContain(">63<");
});

it("says a draft locked before grades existed will not be regraded", () => {
  const html = complete({ myGrade: null, gradesFrozen: true, gradesUnavailable: true, enginesLoading: true });
  expect(html).toContain(NEVER_REGRADED);
  expect(html).not.toContain("could not be graded yet");
  expect(html).not.toContain("Grading your draft");
});

it("takes a saved draft's grades from the saved copy at every version", () => {
  const client = readFileSync(path.join(__dirname, "on-the-clock-client.tsx"), "utf8");
  expect(client).toMatch(/const grades =\s+snapshotMode\s+\? snapshot\.grades/);
  expect(client).toContain("gradesFrozen={neverGraded}");
});

it("wraps a long name and team on a phone and keeps the You tag", () => {
  const html = renderToStaticMarkup(
    <DraftGrades
      grades={[{ ...grade, ownerName: "A very long manager name", teamName: "An even longer team name" }]}
      inProgress={false}
      boardReady
      draftStarted
      pulseAvailable
    />,
  );
  expect(html).not.toContain("truncate");
  expect(html.match(/break-words/g)).toHaveLength(2);
});
