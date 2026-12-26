import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ManagerAffinity } from "@/lib/manager-pulse/types";
import { AffinitySection } from "./affinity-section";

const affinity: ManagerAffinity = {
  favourites: [],
  favouritesSampleSize: 0,
  avoids: [
    {
      playerId: "p1",
      name: "Test Player",
      position: "RB",
      exposureScore: 0,
      leagueSeasonsRostered: 0,
      leagueWideRosterRate: 0.8,
    },
  ],
  avoidsSampleSize: 1,
  repeatDrafts: [],
  repeatDraftsSampleSize: 0,
};
const show = (avoidsSeason?: number | null) =>
  renderToStaticMarkup(<AffinitySection affinity={{ ...affinity, avoidsSeason }} />);

describe("AffinitySection", () => {
  it("names the season the avoid shares were counted in, in the tile, summary and caption", () => {
    const html = show(2025);
    expect(html.split("counted in the 2025 season").length - 1).toBeGreaterThanOrEqual(3);
    expect(html).not.toContain("this season");
  });

  it("does not guess a season it was not given", () => {
    for (const html of [show(null), show()]) {
      expect(html).toContain("counted in the latest season we have");
      expect(html).not.toContain("this season");
    }
  });

  it("keeps the count column heading short and gives a screen reader the full term", () => {
    expect(show(2026)).toContain(
      '<span aria-hidden="true">Seasons</span><span class="sr-only">League-seasons rostered</span>',
    );
  });
});
