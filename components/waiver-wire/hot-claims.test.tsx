import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { mostClaimedAnswer } from "@/lib/waiver-wire/hot-claim-words";
import type { HotClaim, WaiverBoard } from "@/lib/waiver-wire/types";
import { HotClaims } from "./hot-claims";

const claim: HotClaim = {
  playerId: "p1",
  slug: "p1",
  name: "Test Back",
  position: "RB",
  team: "NYG",
  injuryStatus: null,
  sleeperId: "1",
  market: {
    auctions: 9,
    leagues: 9,
    avgBidders: 2,
    contestedShare: 0.5,
    p25: 5,
    p50: 10,
    p75: 15,
    p90: 20,
    latestWeek: 15,
  },
  rosterPct: 40,
  onBoard: true,
};
const NOTE =
  "Players not projected to play in week 16, such as those who are out or suspended, are left out.";

const render = (currentWeek: number) =>
  renderToStaticMarkup(
    <HotClaims
      claims={[claim]}
      week={16}
      window={{ from: 15, to: 16 }}
      marketName="redraft one-quarterback"
      currentWeek={currentWeek}
    />,
  );
const answer = (currentWeek: number) =>
  mostClaimedAnswer({
    week: 16,
    currentWeek,
    hotClaims: [claim],
    assumptions: { marketName: "redraft one-quarterback" } as WaiverBoard["assumptions"],
  });

describe("who the most-claimed list leaves out", () => {
  it("is said on the list and in the FAQ answer for the live week", () => {
    expect(render(16)).toContain(NOTE);
    expect(answer(16)).toMatch(
      /^Among players projected to play in week 16, it was Test Back \(RB, NYG\), claimed in 9/,
    );
    expect(answer(16)).toContain(NOTE);
  });

  it("is not said for a past week, which leaves nobody out", () => {
    expect(render(17)).not.toContain("left out");
    expect(answer(17)).toMatch(/^Test Back \(RB, NYG\), claimed in 9/);
    expect(answer(17)).not.toContain("left out");
  });
});

describe("the most-claimed list on a saved past board", () => {
  it("speaks of the save, not of today", () => {
    const html = renderToStaticMarkup(
      <HotClaims
        claims={[{ ...claim, onBoard: false }]}
        week={16}
        window={{ from: 15, to: 16 }}
        marketName="redraft one-quarterback"
        currentWeek={18}
        savedAt="2026-12-22T10:00:00Z"
      />,
    );
    expect(html).toContain("Rostered in 40% of leagues when saved.");
    expect(html).not.toContain("Now rostered");
    expect(html).toContain("were left out");
  });
});
