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

describe("DraftComplete link onward", () => {
  it("opens the league in League Pulse by default", () => {
    const html = renderToStaticMarkup(<DraftComplete {...props} />);
    expect(html).toContain('href="/leagues/1048"');
    expect(html).toContain("Open Harbor League in League Pulse");
    expect(html).not.toContain("Go to my team");
  });

  it("goes to My team when a league page passes the address", () => {
    const html = renderToStaticMarkup(
      <DraftComplete {...props} myTeamHref="/leagues/1048/blueprint" />,
    );
    expect(html).toContain('href="/leagues/1048/blueprint"');
    expect(html).toContain("Go to my team");
    expect(html).not.toContain("Open Harbor League in League Pulse");
  });
});
