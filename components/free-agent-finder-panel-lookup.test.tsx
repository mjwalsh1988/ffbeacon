/** The finder on somebody else's leagues: every sentence names them, and none says "your". */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/my-beacon/sleeper-leagues/free-agent-actions", () => ({
  searchFreeAgent: vi.fn(),
}));

import { FreeAgentFinder, SearchAnswer } from "./free-agent-finder-panel";

const finder = (sleeperUsername: string | null, syncedLeagueCount: number) =>
  renderToStaticMarkup(
    createElement(FreeAgentFinder, {
      sleeperLeagueIds: ["1", "2"],
      sleeperUserId: "555",
      syncedLeagueCount,
      sleeperUsername,
    }),
  );

const league = {
  sleeperLeagueId: "1",
  leagueName: "Alpha",
  avatar: null,
  isFreeAgent: true,
  rosteredBy: null,
  isYours: false,
  slot: null,
};
const answer = (sleeperUsername: string | null, leagues: (typeof league)[]) =>
  renderToStaticMarkup(
    createElement(SearchAnswer, {
      report: { leagues, freeCount: leagues.length, rosteredCount: 0, unsyncedCount: 0 },
      playerName: "Some Runner",
      reserveNotice: null,
      sleeperUsername,
    }),
  ).replace(/<[^>]+>/g, "");

describe("the finder on a looked-up username", () => {
  it.each([0, 1, 2])("names them and never sends the reader to Sync all (%i of 2 synced)", (synced) => {
    const html = finder("rival", synced);
    expect(html).toContain("the synced leagues of @rival only");
    expect(html).not.toContain("Sync all");
    expect(html).not.toMatch(/\byour?\b leagues|your synced|Every league you/i);
    if (synced < 2) expect(html).toContain('href="/tools/league-pulse?username=rival"');
  });

  it("names them in the answer", () => {
    expect(answer("rival", [league])).toContain("of the 1 searched league of @rival, and rostered in");
    expect(answer("rival", [])).not.toMatch(/\byour\b/i);
  });

  it("still speaks to the reader about their own leagues", () => {
    expect(finder(null, 1)).toContain("Sync all in My Beacon");
    expect(answer(null, [league])).toContain("of your 1 searched league, and rostered in");
  });
});
