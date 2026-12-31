import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SeasonContextPanel } from "./season-context";

const render = (movesStored: boolean) =>
  renderToStaticMarkup(
    <SeasonContextPanel
      ledger={null}
      movesStored={movesStored}
      teamName="Home Team"
      decisionsHref="/leagues/1/decisions"
    />,
  );

describe("the season panel with no stored ledger", () => {
  it("says no week has settled when grading ran and found none", () => {
    const html = render(true);
    expect(html).toContain("No week of this season has settled yet.");
    expect(html).toContain("Fills in after your first settled week.");
  });

  it("says grading is waiting, not that no week has settled, when the moves are missing", () => {
    const html = render(false);
    expect(html).toContain("Grading waits until this league&#x27;s newest moves are in.");
    expect(html).not.toMatch(/settled/);
  });
});
