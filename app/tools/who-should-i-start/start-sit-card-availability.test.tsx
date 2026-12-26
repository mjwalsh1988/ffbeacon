/** The start/sit card's share of weeks played, when there is no figure. */
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { StartSitProjection } from "@/lib/start-sit/types";
import { StartSitCard } from "./start-sit-card";

const render = (over: Partial<StartSitProjection>) =>
  renderToStaticMarkup(
    createElement(StartSitCard, {
      candidate: {
        playerId: "p",
        sleeperId: "1",
        name: "Sam Test",
        position: "WR",
        team: "DET",
        injuryStatus: null,
      },
      projection: {
        week: 16,
        availability: "projected",
        weeksGraded: 12,
        beatRate: 0.5,
        availabilityRate: null,
        ...over,
      },
      call: "start",
      formatLabel: "PPR",
      scaleMax: 30,
    } as unknown as ComponentProps<typeof StartSitCard>),
  );

describe("start/sit card share of weeks played", () => {
  it("says it could not be loaded when the read failed", () => {
    expect(render({ availabilityUnread: true })).toContain("Could not be loaded");
  });

  it("says a missing figure is not available, and prints a shown one", () => {
    expect(render({})).toContain("Not available");
    expect(render({ availabilityRate: 0.67 })).toContain("67%");
  });
});
