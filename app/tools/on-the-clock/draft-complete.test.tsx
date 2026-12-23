import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DraftComplete, type DraftCompleteProps } from "./draft-complete";

const props: DraftCompleteProps = {
  leagueName: "Harbor League",
  season: 2026,
  sleeperLeagueId: "1048",
  myGrade: null,
  myPulse: null,
  teamCount: 12,
  onGoToView: () => {},
  changedSinceDraft: null,
};

describe("DraftComplete without grades", () => {
  it("says so in words, and only when there are none", () => {
    const line = "Grades are not available for this draft.";
    expect(renderToStaticMarkup(<DraftComplete {...props} gradesUnavailable />)).toContain(line);
    expect(renderToStaticMarkup(<DraftComplete {...props} />)).not.toContain(line);
  });
});

describe("DraftComplete link onward", () => {
  it("opens the league in League Pulse by default", () => {
    const html = renderToStaticMarkup(<DraftComplete {...props} />);
    expect(html).toContain('href="/leagues/1048"');
    expect(html).toContain("Open Harbor League in League Pulse");
    expect(html).not.toContain("Go to My Game Plan");
  });

  it("goes to My Game Plan when a league page passes the address", () => {
    const html = renderToStaticMarkup(
      <DraftComplete {...props} myTeamHref="/leagues/1048/game-plan" />,
    );
    expect(html).toContain('href="/leagues/1048/game-plan"');
    expect(html).toContain("Go to My Game Plan");
    expect(html).not.toContain("Open Harbor League in League Pulse");
  });
});
