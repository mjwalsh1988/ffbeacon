import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { SuggestionGrade } from "@/lib/trade-finder-grade";
import { SignalCheckNote } from "./signal-check-note";

const grade = (verdictLabel: string, explanation: string): SuggestionGrade => ({
  verdictLabel,
  explanation,
  favours: "you",
  confidenceLabel: null,
  tradeShapeLabel: null,
  formatDisplay: "Dynasty PPR",
});

describe("SignalCheckNote", () => {
  it("says what the reader sends and receives, and says the verdict once", () => {
    const html = renderToStaticMarkup(
      <SignalCheckNote
        grade={grade(
          "Side A wins by 12% of total trade value.",
          "Side A wins by 12% of total trade value. Side A receives the strongest individual asset in the deal.",
        )}
      />,
    );
    expect(html).not.toMatch(/Side [AB]/);
    expect(html.match(/is worth more by 12%/g)).toHaveLength(1);
    expect(html).toContain(">What you receive is worth more by 12% of total trade value.<");
    expect(html).toContain(">What you receive includes the strongest individual asset in the deal.<");
  });

  it("still trims a verdict that names no side", () => {
    const html = renderToStaticMarkup(
      <SignalCheckNote
        grade={grade("Fair Trade", "Fair Trade. Neither side comes out meaningfully ahead.")}
      />,
    );
    expect(html.match(/Fair Trade/g)).toHaveLength(1);
    expect(html).toContain(">Neither side comes out meaningfully ahead.<");
  });
});
