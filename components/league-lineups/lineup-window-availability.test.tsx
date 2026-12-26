/** The player window the Lineups page opens: the share of weeks played. */
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PlayerDetailDialog } from "@/components/league-schedule/player-detail-dialog";
import type { SchedulePlayer } from "@/lib/league-schedule/types";

// The dialog shell portals into document.body, which a static render has none of.
vi.mock("@/components/slide-up-dialog", () => ({
  SlideUpDialog: ({ children }: { children: ReactNode }) => children,
}));

const render = (over: Partial<SchedulePlayer>, showsResults = false) =>
  renderToStaticMarkup(
    createElement(PlayerDetailDialog, {
      player: {
        playerId: "p",
        sleeperId: "1",
        name: "Sam Test",
        position: "QB",
        team: "DET",
        injuryStatus: null,
        nflOpponent: "SF",
        nflIsHome: true,
        opponentMultiplier: null,
        beatRate: 0.5,
        availability: null,
        reliability: null,
        projected: 13.7,
        sigma: null,
        actual: null,
        isInactive: false,
        ...over,
      },
      week: 16,
      showsResults,
      onClose: () => {},
    }),
  );

describe("actual points in the player window", () => {
  it("says a game still to come is not played yet", () => {
    expect(render({ notPlayedYet: true }, true)).toContain("Not played yet");
    expect(render({ actual: 0 }, true)).not.toContain("Not played yet");
  });
});

describe("share of weeks played in the player window", () => {
  it("says it could not be loaded when the read failed", () => {
    expect(render({ availabilityUnread: true })).toContain(
      "Could not be loaded. Try again in a minute.",
    );
  });

  it("says a missing figure is not available, and prints a shown one", () => {
    expect(render({})).not.toContain("Could not be loaded");
    expect(render({})).toContain("Not available");
    expect(render({ availability: 0.67, availabilityRuledOut: 9 })).toContain(
      "Played 67% of the weeks he was projected or ruled out for.",
    );
  });
});
