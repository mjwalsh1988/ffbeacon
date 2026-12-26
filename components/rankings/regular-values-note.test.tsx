import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RegularValuesNote } from "./regular-values-note";

function render(formatSlug: string, leagueType: string, sourceSlug: string | null): string {
  return renderToStaticMarkup(
    createElement(RegularValuesNote, {
      sourceSlug,
      sourceLabel: "FF Beacon",
      formatSlug,
      leagueType,
    }),
  );
}

describe("RegularValuesNote", () => {
  it.each([
    ["bestball-ppr-std", "redraft"],
    ["bestball-ppr-sflex", "redraft"],
    ["bestball-dynasty-ppr-sflex", "dynasty"],
  ])("shows on %s", (slug, leagueType) => {
    expect(render(slug, leagueType, "ffbeacon")).toContain(
      `FF Beacon does not adjust values for best ball. This board uses the regular ${leagueType} values.</p>`,
    );
  });

  it.each([
    ["redraft-ppr-std", "ffbeacon"],
    ["dynasty-ppr-sflex", "ffbeacon"],
    ["redraft-ppr-tep", "ffbeacon"],
    ["bestball-ppr-std", "ktc"],
    ["bestball-ppr-std", null],
  ])("shows nothing on %s from %s", (slug, sourceSlug) => {
    expect(render(slug, "redraft", sourceSlug)).toBe("");
  });
});
