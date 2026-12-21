import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { DecisionValuesNotice } from "./decision-values-notice";

describe("DecisionValuesNotice", () => {
  it("renders nothing when the reader is already on the decision source", () => {
    const html = renderToStaticMarkup(
      <DecisionValuesNotice decisionSourceName="FF Beacon" readerSourceName={null} />,
    );
    expect(html).toBe("");
  });

  it("names both sources inside a note", () => {
    const html = renderToStaticMarkup(
      <DecisionValuesNotice
        decisionSourceName="FF Beacon"
        readerSourceName="FantasyCalc"
        className="mb-4"
      />,
    );
    expect(html).toContain('role="note"');
    expect(html).toContain("Graded on FF Beacon values");
    expect(html).toContain("FantasyCalc");
    expect(html).toContain("mb-4");
  });
});
