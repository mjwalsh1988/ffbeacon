import { fakeDocument, FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { click, mount, tick, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act, createElement, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BottomSheet } from "@/components/bottom-sheet";
import { PowerRankingsRow, type PowerRankingsRowData } from "@/components/power-rankings-row";

// The real Link watches the viewport, which this DOM does not have.
vi.mock("next/link", () => ({
  default: ({ href, ...props }: { href: string }) => createElement("a", { href, ...props }),
}));

/** A media query the test can flip, as turning a phone does. */
const media = {
  matches: false,
  queries: [] as string[],
  listeners: new Set<() => void>(),
};

async function turnSideways() {
  media.matches = true;
  await act(async () => {
    for (const listener of [...media.listeners]) listener();
  });
  await tick();
}

const everything = () => fakeDocument.body.all();
const dialog = () => everything().find((el) => el.getAttribute("role") === "dialog");
const overflow = () => (fakeDocument.body as unknown as FakeElement).style.overflow;
const button = (name: string) =>
  everything().find((el) => el.nodeName === "BUTTON" && el.getAttribute("aria-label") === name)!;

beforeEach(() => {
  vi.useFakeTimers();
  media.matches = false;
  media.queries = [];
  media.listeners.clear();
  (fakeDocument.body as unknown as FakeElement).style.overflow = "";
  Object.assign(window, {
    requestAnimationFrame: (run: () => void) => setTimeout(run, 16),
    cancelAnimationFrame: (id: number) => clearTimeout(id),
    setTimeout,
    clearTimeout,
    matchMedia: (query: string) => {
      media.queries.push(query);
      return {
        get matches() {
          return media.matches;
        },
        addEventListener: (_: string, fn: () => void) => media.listeners.add(fn),
        removeEventListener: (_: string, fn: () => void) => media.listeners.delete(fn),
      };
    },
  });
});

afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const data: PowerRankingsRowData = {
  rosterRowId: "r1",
  sleeperRosterId: 1,
  teamName: "Test Team",
  ownerHandle: null,
  ownerAvatarId: null,
  overallRank: 1,
  positionRanks: { QB: 1, RB: 2, WR: 3, TE: 4, PICKS: 5 },
  record: { wins: 1, losses: 0, ties: 0 },
  totalValue: 100,
  powerPulse: 60,
  pulseRank: 2,
  valueRank: 3,
  status: null,
  odds: null,
};

describe("the team sheet on the league overview", () => {
  it("closes when the screen reaches the desktop width, unlocks the page and focuses the team link", async () => {
    await mount(createElement(PowerRankingsRow, { data, teamCount: 12, sleeperLeagueId: "123" }));
    const opener = button("Open details for Test Team");
    opener.focus();
    await click(opener);
    await tick();
    expect(dialog()).toBeDefined();
    expect(overflow()).toBe("hidden");
    expect(media.queries).toContain("(min-width: 768px)");

    await turnSideways();

    expect(dialog()).toBeUndefined();
    expect(overflow()).toBe("");
    expect(fakeDocument.activeElement.nodeName).toBe("A");
    expect(fakeDocument.activeElement.getAttribute("aria-label")).toContain("Test Team");
  });
});

function Harness({ gate }: { gate: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" aria-label="Open sheet" onClick={() => setOpen(true)} />
      <BottomSheet open={open} onClose={() => setOpen(false)} label="Details" hideAboveClass={gate}>
        Content
      </BottomSheet>
    </div>
  );
}

describe("BottomSheet", () => {
  it.each([
    ["a focused opener, as a keyboard or desktop browser leaves it", true],
    ["a tapped opener that never took focus, as on iPhone", false],
  ])("moves focus to a visible control when %s is hidden at the wide width", async (_, focused) => {
    await mount(createElement(Harness, { gate: "md:hidden" }));
    const opener = button("Open sheet") as unknown as HTMLElement;
    if (focused) opener.focus();
    await click(opener as unknown as FakeElement);
    await tick(100);

    // This DOM has no styling: stand in for it. The opener refuses focus once
    // the screen is wide, and the control beside it takes it.
    const link = fakeDocument.createElement("a");
    const openerEl = opener as unknown as FakeElement;
    const wrap = openerEl.parentNode as FakeElement;
    wrap.appendChild(link);
    openerEl.focus = () => {};
    wrap.querySelectorAll = () => [openerEl, link];
    // Focus is inside the sheet, which closing removes.
    fakeDocument.activeElement = fakeDocument.body;

    await turnSideways();

    expect(dialog()).toBeUndefined();
    expect(fakeDocument.activeElement).toBe(link);
    wrap.removeChild(link);
  });

  it.each([
    ["md:hidden", "(min-width: 768px)"],
    ["xl:hidden", "(min-width: 1280px)"],
  ])("closes itself past its %s gate and unlocks the page", async (gate, query) => {
    await mount(createElement(Harness, { gate }));
    await click(button("Open sheet"));
    await tick(100);
    expect(dialog()).toBeDefined();
    expect(overflow()).toBe("hidden");
    expect(media.queries).toContain(query);

    await turnSideways();

    expect(dialog()).toBeUndefined();
    expect(overflow()).toBe("");
    expect(media.listeners.size).toBe(0);
  });
});
