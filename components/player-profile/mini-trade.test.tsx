import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MiniTrade } from "./mini-trade";
import { pickOutcomeKey } from "@/lib/pick-outcomes";
import type { PlayerTrade } from "@/lib/player-trades";

const trade = {
  formatDisplay: "F",
  createdAtSleeper: null,
  sides: [
    {
      rosterId: 1,
      sideLabel: "Team 1",
      players: [],
      picks: [
        { season: 2026, round: 1, pickPosition: null, label: "2026 1st", originalRosterId: 7 },
      ],
    },
  ],
} as unknown as PlayerTrade;

describe("MiniTrade", () => {
  it("says what a used pick became, with no link", () => {
    const html = renderToStaticMarkup(
      <MiniTrade
        trade={trade}
        focusSleeperId="1"
        nowMs={0}
        pickOutcomes={
          new Map([
            [
              pickOutcomeKey(2026, 1, 7, 1),
              {
                kind: "drafted",
                player: { name: "Rookie One", position: "WR", team: "DET", slug: "r", sleeperId: "11" },
              },
            ],
          ])
        }
      />,
    );
    expect(html).toContain("Rookie One");
    expect(html).not.toContain("href=");
  });
});
