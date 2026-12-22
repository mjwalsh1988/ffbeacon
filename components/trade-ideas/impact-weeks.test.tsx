import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ImpactWeeks } from "./impact-weeks";

describe("ImpactWeeks", () => {
  it("says a lineup that projects nothing in words, never 0.0", () => {
    const html = renderToStaticMarkup(
      <ImpactWeeks
        teamName="Team 1"
        weeks={[
          {
            week: 16,
            opponentRosterId: null,
            opponentName: null,
            beforeMean: 0,
            afterMean: 0,
            delta: 0,
            winProbBefore: null,
            winProbAfter: null,
          },
        ]}
      />,
    );
    expect(html.match(/No points projected/g)).toHaveLength(2);
    expect(html).not.toContain(">0.0<");
  });
});
