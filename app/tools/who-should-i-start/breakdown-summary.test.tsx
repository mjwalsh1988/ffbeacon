/**
 * The "What is driving it" card never credits the leader with a category they
 * lost, however heavily the lens weights it.
 */
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { makeSide } from "@/lib/breakdown/_test-kit";
import { computeGroupEdge } from "@/lib/breakdown/edge";
import { QuickTakeaways } from "./breakdown-summary";

describe("what is driving it", () => {
  it("names the leader and leaves out the projection they trail on", () => {
    const sides = [
      makeSide({
        name: "Steady",
        overallRank: 8,
        positionRank: 4,
        depthRole: "Starter",
        projectionPoints: 188,
        beatRate: 0.75,
        availabilityRate: 0.95,
        ratioStdev: 0.3,
        weeksPlayed: 10,
      }),
      makeSide({
        name: "Scorer",
        overallRank: 30,
        positionRank: 14,
        depthRole: "Starter",
        projectionPoints: 246,
        beatRate: 0.45,
        availabilityRate: 0.7,
        ratioStdev: 0.8,
        weeksPlayed: 10,
      }),
    ];
    const html = renderToStaticMarkup(
      <QuickTakeaways
        sides={sides.map((s) => s.player)}
        edge={computeGroupEdge(sides, "win-now")}
        lens="win-now"
      />,
    );
    const card = html.split("<li").find((part) => part.includes("What is driving it"));
    expect(card).toContain("Steady leads on ");
    expect(card).not.toContain("rest-of-season points");
  });
});

describe("the safer floor sentence", () => {
  const sides = [
    { name: "Steady", ratioStdev: 0.2 },
    { name: "Swingy", ratioStdev: 0.9 },
  ].map((s, i) =>
    makeSide({
      ...s,
      overallRank: 10 + i,
      positionRank: 5 + i,
      depthRole: "Starter",
      projectionPoints: 200,
      beatRate: 0.5,
      availabilityRate: 0.9,
      weeksPlayed: 10,
    }),
  );

  it.each([
    ["win-now", "composite for the rest of this season."],
    ["this-week", "composite for this week."],
    ["dynasty", "composite for dynasty value."],
  ] as const)("reads as a sentence on the %s lens", (lens, ending) => {
    const html = renderToStaticMarkup(
      <QuickTakeaways sides={sides.map((s) => s.player)} edge={computeGroupEdge(sides, lens)} lens={lens} />,
    );
    const card = html.split("<li").find((part) => part.includes("Safer floor"));
    expect(card).toContain("Steady is the steadiest weekly hold");
    expect(card).toContain(ending);
    expect(html).not.toContain("the the");
    expect(html).not.toContain("the this week");
  });
});
