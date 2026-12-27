import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/lib/analytics", () => ({ currentSection: () => "leagues", trackEvent: () => {} }));

import { LeagueHeaderActions } from "./league-header-actions";

const leagues = [
  { sleeperLeagueId: "1", name: "Alpha", status: null, totalRosters: 12, season: "2026", avatar: null },
];

const html = renderToStaticMarkup(
  <LeagueHeaderActions
    copyHref="/leagues/55"
    copyAriaLabel="Copy a link to this league"
    otherLeagues={leagues}
    viewer={null}
  />,
);

describe("LeagueHeaderActions on a phone", () => {
  it("keeps the switcher square, with no rounded class", () => {
    expect(html).not.toContain("rounded");
    expect(html).toContain("appearance-none");
    expect(html).toContain('class="ss-field ');
    // What squares a phone's field is the rule itself, not a class name.
    const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
    expect(css.match(/^ {2}\.ss-field \{([^}]*)\}/m)?.[1]).toMatch(/border-radius:\s*0;/);
  });

  it("keeps the label, field, Open league and Copy link in that order", () => {
    const order = [
      "Switch league",
      "<select",
      "Open league",
      'aria-label="Copy a link to this league"',
    ].map((part) => html.indexOf(part));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("makes the two phone buttons 48 px tall", () => {
    expect(html).toContain("min-h-12 flex-1");
    expect(html).toContain("max-sm:min-h-12 max-sm:min-w-12");
  });
});
