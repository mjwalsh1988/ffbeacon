import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LeagueScoringNote } from "./league-scoring-note";

type Props = ComponentProps<typeof LeagueScoringNote>;

const base: Props = {
  side: "offense",
  usesLeagueScoring: true,
  readFailed: false,
  formatHeld: true,
  formatDisplay: "Redraft PPR",
  scoringLabel: "this league's scoring",
};

const text = (props: Partial<Props>) =>
  renderToStaticMarkup(createElement(LeagueScoringNote, { ...base, ...props }))
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'");

describe("LeagueScoringNote", () => {
  it("calls the format the closest we hold only when we hold one", () => {
    expect(text({})).toContain("use Redraft PPR, the closest format we hold.");
    const none = text({ formatHeld: false });
    expect(none).toContain("Recent form and the Reliability tab use Redraft PPR.");
    expect(none).not.toContain("closest format");
  });

  it("says the league could not be read and what the points use instead", () => {
    expect(text({ readFailed: true, usesLeagueScoring: false, scoringLabel: "Redraft PPR" })).toBe(
      "We could not read this league's scoring just now, so these points use Redraft PPR. Reload to try again.",
    );
  });

  it("says nothing without a league", () => {
    expect(text({ usesLeagueScoring: false })).toBe("");
    expect(text({ side: "defense" })).toBe("");
  });
});
