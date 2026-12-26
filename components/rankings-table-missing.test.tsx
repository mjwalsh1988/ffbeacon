import {
  fakeDocument,
  FakeElement,
} from "@/app/tools/trade-calculator/characterization-dom";
import {
  click,
  mount,
  spoken,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RankingsTable, type RankingsRow } from "@/components/rankings-table";

// The real Link watches the viewport, which this DOM does not have.
vi.mock("next/link", () => ({
  default: ({ href, ...props }: { href: string }) =>
    createElement("a", { href, ...props }),
}));

/** A ranked player with no team and no value. */
const row: RankingsRow = {
  overall_rank: 1,
  position_rank: 1,
  tier: null,
  tierSize: 0,
  startsTier: false,
  gapToNext: null,
  gapToNextPct: null,
  opensNextTier: false,
  slug: "test-player",
  sleeper_id: null,
  name: "Test Player",
  position: "WR",
  team: null,
  status: "active",
  value: null,
  change_30d_pct: null,
  trend_30d: null,
  rank_change_30d: null,
  show_trend_30d: false,
  high_30d: null,
  low_30d: null,
};

const everything = () => fakeDocument.body.all();
const classOf = (el: FakeElement) => el.getAttribute("class") ?? "";
const cells = () => everything().filter((el) => el.nodeName === "TD");
const wideCells = () => cells().filter((el) => classOf(el).includes("md:table-cell"));
const phoneMetricCell = () =>
  cells().find((el) => classOf(el).split(" ").includes("md:hidden"))!;
const phoneLine = () =>
  everything().find(
    (el) => el.nodeName === "DIV" && classOf(el).includes("pl-[42px]"),
  )!;

/** A wide cell that shows a dash to the eye and says the words aloud. */
function expectDashWithWords(words: string) {
  const cell = wideCells().find((td) => spoken(td) === words);
  expect(cell, words).toBeDefined();
  const [dash, said] = cell!.children;
  expect(dash!.getAttribute("aria-hidden")).toBe("true");
  expect(dash!.textContent).toBe("-");
  expect(classOf(said!)).toBe("sr-only");
}

describe("RankingsTable with a missing team and value", () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    // The detail sheet animates in on a frame, which the fake window lacks.
    Object.assign(window, {
      requestAnimationFrame: (run: () => void) => setTimeout(run, 16),
      cancelAnimationFrame: (id: number) => clearTimeout(id),
      setTimeout,
      clearTimeout,
    });
    await mount(
      createElement(RankingsTable, { rows: [row], positionFilter: null }),
    );
  });

  afterEach(async () => {
    await unmount();
    vi.useRealTimers();
  });

  it("says so in the wide team cell", () => {
    expectDashWithWords("Free agent");
  });

  it("says so in the wide value cell", () => {
    expectDashWithWords("No market value");
  });

  it("says so in the phone's third column", () => {
    expect(spoken(phoneMetricCell())).toBe("No market value");
  });

  it("names the missing team on the phone's second line", () => {
    expect(spoken(phoneLine())).toContain("Free agent");
  });

  it("names the missing value on the second line when another metric leads", async () => {
    const chip = everything().find(
      (el) => el.getAttribute("aria-label") === "Sort by Rank 30d",
    )!;
    await click(chip);
    expect(spoken(phoneLine())).toContain("No market value");
  });

  it("says both in the detail sheet", async () => {
    const open = everything().find(
      (el) => el.getAttribute("aria-label") === "Open details for Test Player",
    )!;
    await click(open);
    const sheet = everything().find((el) => el.getAttribute("role") === "dialog")!;
    const lines = sheet.all().filter((el) => el.nodeName === "P").map(spoken);
    expect(lines).toContain("WR, Free agent, WR#1");
    expect(lines).toContain("No market value");
  });
});
