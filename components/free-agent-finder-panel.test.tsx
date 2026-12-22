import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/my-beacon/sleeper-leagues/free-agent-actions", () => ({
  searchFreeAgent: vi.fn(),
}));

import { SearchAnswer } from "./free-agent-finder-panel";

const report = {
  leagues: [
    {
      sleeperLeagueId: "1",
      leagueName: "Alpha",
      avatar: null,
      isFreeAgent: true,
      rosteredBy: null,
      isYours: false,
      slot: null,
    },
  ],
  freeCount: 1,
  rosteredCount: 0,
  unsyncedCount: 0,
};

function render(reserveNotice: string | null): string {
  return renderToStaticMarkup(
    createElement(SearchAnswer, { report, playerName: "Some Runner", reserveNotice }),
  );
}

describe("SearchAnswer", () => {
  it("puts the reserve sentence before the answer and keeps the answer", () => {
    const notice = "Some Runner is on injured reserve and has no projection for week 16.";
    const html = render(notice);
    expect(html.indexOf(notice)).toBeGreaterThan(-1);
    expect(html.indexOf(notice)).toBeLessThan(html.indexOf("is a free agent in"));
  });

  it("says only the answer when there is nothing to add", () => {
    expect(render(null)).not.toContain("injured reserve");
  });
});
