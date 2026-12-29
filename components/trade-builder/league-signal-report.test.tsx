import "@/app/tools/trade-calculator/characterization-dom";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  all,
  byId,
  byRole,
  click,
  mount,
  pageText,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import type { GradeReport } from "@/lib/trade-finder-grade";
import { LeagueSignalReport } from "./league-signal-report";

const side = (key: "a" | "b", teamLabel: string, name: string, value: number) => ({
  side: key,
  teamLabel,
  assets: [{ name, detail: "WR, DET", value, noValue: false, unpriced: false }],
  total: value,
  adjustment: null,
  adjustmentPct: null,
});

const REPORT: GradeReport = {
  view: {
    featureLabel: "Signal Check",
    resultLabel: "Beacon Verdict",
    verdictLabel: "Side A wins by 26.8% of total trade value.",
    winnerSide: "a",
    marginPct: 26.8,
    isNeutral: false,
    isBlowout: false,
    formatDisplay: "Dynasty PPR SF",
    tradeShapeLabel: null,
    confidenceLabel: null,
    confidenceLevel: null,
    explanation: "Side A receives the strongest individual asset in the deal.",
    sides: [side("a", "You", "Star Receiver", 9000), side("b", "Betas", "Solid Back", 5200)],
    hasMissingValues: false,
    hasBlendedPicks: false,
    hasEstimatedPicks: false,
    partial: false,
    unpricedCount: 0,
    graded: true,
    showRawValues: true,
    adjustmentLabel: null,
  },
  assetMeta: {
    a: [{ kind: "player", sleeperId: "1", round: null }],
    b: [{ kind: "player", sleeperId: "2", round: null }],
  },
};

const button = () => byRole("button", "Full Signal Check report");
const headings = () =>
  all()
    .filter((el) => /^H[1-6]$/.test(el.nodeName))
    .map((el) => `${el.nodeName} ${el.textContent}`);

describe("LeagueSignalReport", () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    await mount(createElement(LeagueSignalReport, { report: REPORT }));
  });
  afterEach(async () => {
    await unmount();
    vi.useRealTimers();
  });

  it("is closed at first, and its button names the panel it controls", () => {
    expect(button().getAttribute("aria-expanded")).toBe("false");
    expect(byId(button().getAttribute("aria-controls")!)).not.toBeNull();
    expect(pageText()).toBe("Full Signal Check report");
  });

  it("opens to the full report and closes again", async () => {
    await click(button());
    expect(button().getAttribute("aria-expanded")).toBe("true");
    const panel = byId(button().getAttribute("aria-controls")!)!.textContent;
    expect(panel).toContain("What you receive is worth more by 26.8% of total trade value.");
    expect(panel).toContain("What you receive includes the strongest individual asset in the deal.");
    expect(panel).not.toMatch(/Side [AB]/);
    expect(panel).toContain("Star Receiver");
    expect(panel).toContain("9,000");
    expect(panel).toContain("Solid Back");

    await click(button());
    expect(button().getAttribute("aria-expanded")).toBe("false");
    expect(pageText()).toBe("Full Signal Check report");
  });

  it("names and orders the sides as the builder does, under headings that do not skip a level", async () => {
    await click(button());
    expect(headings()).toEqual([
      "H2 Full Signal Check report",
      "H2 What you receive is worth more by 26.8% of total trade value.",
      "H3 You send",
      "H3 You receive Worth more",
    ]);
  });
});
