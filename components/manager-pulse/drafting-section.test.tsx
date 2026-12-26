import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ManagerDrafting } from "@/lib/manager-pulse/types";
import { DraftingSection } from "./drafting-section";
import { SampleManagerReport } from "./sample-report";

const lenses = (v: number | null) => ({ all: v, dynasty: v, redraft: v });
const drafting: ManagerDrafting = {
  reachIndexRounds: lenses(0.4),
  reachIndexSampleSize: lenses(9),
  firstRoundsShape: { all: null, dynasty: null, redraft: null },
  firstRoundsSampleSize: lenses(0),
  rookieVeteranLean: null,
  rookieVeteranLeanSampleSize: 0,
  keeperUsageRate: null,
  keeperUsageSampleSize: 0,
  avgDraftGrade: lenses(58),
  avgDraftGradeSampleSize: lenses(4),
  avgAdpScore: lenses(53),
  avgAdpScoreSampleSize: lenses(9),
  draftPace: null,
  perPickClock: null,
  autopick: null,
};
const show = (over: Partial<ManagerDrafting> = {}) =>
  renderToStaticMarkup(
    <DraftingSection drafting={{ ...drafting, ...over }} lens="all" />,
  );

/** One tile's markup, from its label to the next one. */
const tile = (html: string, from: string, to: string) => html.slice(html.indexOf(from), html.indexOf(to));

describe("the two draft figures", () => {
  it.each([
    ["a report", () => show()],
    ["the sample report", () => renderToStaticMarkup(<SampleManagerReport />)],
  ])("shows On The Clock's grade and picks against ADP as two tiles with their own counts on %s", (_label, render) => {
    const html = render();
    const grade = tile(html, "Average draft grade", "Picks against ADP");
    const adp = tile(html, "Picks against ADP", "Keeper usage");
    expect(grade).toContain(">58.0<");
    expect(grade).toContain("over 4 drafts");
    expect(adp).toContain(">53.0<");
    expect(adp).toContain("over 9 drafts");
    expect(adp.toLowerCase()).not.toContain("grade");
  });

  it("says in words when no draft has the figure", () => {
    const html = show({
      avgDraftGrade: lenses(null),
      avgDraftGradeSampleSize: lenses(0),
      avgAdpScore: lenses(null),
      avgAdpScoreSampleSize: lenses(0),
    });
    expect(html).toContain("None of their drafts have been graded in On The Clock.");
    expect(html).toContain("None of their finished drafts are of a size and format we can compare with ADP.");
  });

  it("says in words when there are too few for an average, and how many there are", () => {
    const html = show({
      avgDraftGrade: lenses(null),
      avgDraftGradeSampleSize: lenses(1),
      avgAdpScore: lenses(null),
      avgAdpScoreSampleSize: lenses(1),
    });
    expect(html).toContain("Too few of their drafts have been graded in On The Clock for an average.");
    expect(html).toContain("Too few of their finished drafts are of a size and format we can compare with ADP for an average.");
    expect(html).toContain("over 1 draft<");
  });
});
