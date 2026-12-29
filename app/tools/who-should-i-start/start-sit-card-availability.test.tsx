/** The start/sit card's share of weeks played, when there is no figure. */
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { StartSitProjection } from "@/lib/start-sit/types";
import { StartSitCard } from "./start-sit-card";

const render = (
  over: Partial<StartSitProjection>,
  lineUnread?: boolean,
  injuryStatus: string | null = null,
  missedWeek: number | null = null,
) =>
  renderToStaticMarkup(
    createElement(StartSitCard, {
      candidate: {
        playerId: "p",
        sleeperId: "1",
        name: "Sam Test",
        position: "WR",
        team: "DET",
        injuryStatus,
      },
      missedWeek,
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
      lineUnread,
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

describe("start/sit card opponent line", () => {
  it("shows a ruled out player's opponent and no bye", () => {
    const html = render({ availability: "out", opponent: "HOU", nflGame: "game" });
    expect(html).toContain("(HOU)");
    expect(html).not.toContain("BYE");
  });

  it("says the other states in words", () => {
    expect(render({ opponent: null, nflGame: "bye" })).toContain("(BYE)");
    expect(render({ opponent: null, nflGame: "no-team" })).toContain("(no team)");
    expect(render({ opponent: null, nflGame: "unknown" })).toContain("(opponent not available)");
  });
});

describe("start/sit card venue", () => {
  it("says home or away from the stored game for that opponent", () => {
    const environment = { opponent: "HOU", isHome: true } as never;
    expect(render({ opponent: "HOU", nflGame: "game", environment })).toContain("(vs HOU)");
    expect(render({ opponent: "DAL", nflGame: "game", environment })).toContain("(DAL)");
  });
});

describe("start/sit card game environment", () => {
  it("says a failed line read could not be loaded, and otherwise that none is out yet", () => {
    expect(render({}, true)).not.toContain("No line yet");
    expect(render({}, true)).toContain("Could not be loaded");
    expect(render({})).toContain("No line yet");
  });
});

describe("start/sit card for a game that has started", () => {
  it("gives no start or sit advice and says when the projection is from", () => {
    const html = render({ points: 8.1, gameState: "over" });
    expect(html).toContain("Projected before kickoff");
    const sit = renderToStaticMarkup(
      createElement(StartSitCard, {
        candidate: { playerId: "p", sleeperId: "1", name: "Sam Test", position: "WR", team: "DET", injuryStatus: null },
        projection: { week: 16, points: 8.1, weeksGraded: 0, beatRate: null, gameState: "over" },
        call: "sit",
        reason: "Ruled out",
        formatLabel: "PPR",
        scaleMax: 30,
      } as unknown as ComponentProps<typeof StartSitCard>),
    );
    expect(sit).toContain("Game started");
    expect(sit).toContain("Game over");
    expect(sit).not.toContain("Sit this player");
    expect(sit).not.toContain("Ruled out");
  });
});

describe("start/sit card status", () => {
  const count = (html: string, text: string) => html.split(text).length - 1;

  it("states each fact once and labels the points as conditional while pending", () => {
    const html = render({ points: 11.4 }, false, "Out", 15);
    for (const text of [">Listed Out.<", ">Missed Week 15.<", ">Week 16 status not confirmed.<"]) {
      expect(count(html, text)).toBe(1);
    }
    expect(count(html, "Projected points if active")).toBe(1);
    expect(html).not.toMatch(/<\/svg>Out</);
  });

  it("does so for Questionable, with no missed week when there is none", () => {
    const html = render({ points: 11.4 }, false, "Questionable");
    expect(html).toContain("Listed Questionable.");
    expect(html).toContain("Projected points if active");
    expect(html).not.toContain("Missed Week");
  });

  it("leaves a ruled out, an untagged and a started card as they were", () => {
    const out = render({ availability: "out", points: null }, false, "Out", 15);
    expect(out).toContain("Ruled out for Week 16");
    expect(out).toMatch(/<\/svg>Out</);
    const clear = render({ points: 11.4 });
    const started = render({ points: 11.4, gameState: "started" }, false, "Out", 15);
    expect(started).toContain("Projected before kickoff");
    for (const html of [out, clear, started]) {
      expect(html).not.toContain("if active");
      expect(html).not.toContain("not confirmed");
      expect(html).not.toContain("Missed Week");
    }
    expect(clear).toContain(">Projected points<");
  });
});
