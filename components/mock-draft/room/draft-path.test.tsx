import { everything, tags, text } from "../draft/draft-fixtures";
import { mount, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Seat } from "@/lib/mock-draft/types";
import { DraftPath, nextPicks } from "./draft-path";
import { DraftProgress } from "./draft-progress";
import { StartOverlay } from "./start-overlay";

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const classes = () => everything().map((el) => el.getAttribute("class") ?? "");
const slides = () => classes().some((look) => look.includes("md-path-in"));
const seat = (n: number, occupant: Seat["occupant"]) => ({ seat: n, occupant }) as Seat;

describe("nextPicks", () => {
  it("counts from the clock, past picks already made, and stops at the end", () => {
    expect(nextPicks(3, 20, new Set([1, 2, 5]), 4)).toEqual([3, 4, 6, 7]);
    expect(nextPicks(19, 20, new Set())).toEqual([19, 20]);
  });
});

describe("DraftPath", () => {
  let go: (pickNo: number) => void = () => {};
  function Path() {
    const [pickNo, setPickNo] = useState(1);
    go = setPickNo;
    return (
      <DraftPath
        pickNo={pickNo}
        totalPicks={40}
        made={new Set()}
        teams={4}
        order="snake"
        seats={[seat(1, "computer"), seat(2, "member"), seat(3, "computer"), seat(4, "computer")]}
        mySeat={2}
      />
    );
  }

  it("is hidden decoration in snake order with the reader named", async () => {
    await mount(<Path />);
    expect(tags("span")[0]!.getAttribute("aria-hidden")).toBe("true");
    expect(text()).toBe("1You3443You11You34");
    const row = classes().filter((look) => look.includes("ss-fig"));
    expect(row).toHaveLength(12);
    expect(row[0]).toContain("bg-lamp");
    expect(row[1]).toContain("bg-violet");
    expect(row[2]).toContain("border-dashed");
    // A phone has room for eight.
    expect(row.filter((look) => look.includes("max-sm:hidden"))).toHaveLength(4);
  });

  it("slides for a pick, but not for two close together or a pick taken back", async () => {
    await mount(<Path />);
    expect(slides()).toBe(false);
    await act(async () => void vi.advanceTimersByTime(1000));
    await act(async () => go(2));
    expect(slides()).toBe(true);
    await act(async () => void vi.advanceTimersByTime(100));
    await act(async () => go(3));
    expect(slides()).toBe(false);
    await act(async () => void vi.advanceTimersByTime(1000));
    await act(async () => go(2));
    expect(slides()).toBe(false);
  });
});

it("opens the draft for under a second, in the way of nothing", async () => {
  await mount(<StartOverlay teams={4} mySeat={2} />);
  expect(text()).toBe("Round 11234");
  expect(tags("div").find((el) => el.getAttribute("data-start-overlay") !== null)!.getAttribute("class")).toContain(
    "pointer-events-none",
  );
  await act(async () => void vi.advanceTimersByTime(901));
  expect(text()).toBe("");
});

it("fills the progress line by picks made", async () => {
  await mount(<DraftProgress made={10} rounds={4} totalPicks={40} />);
  expect(everything().some((el) => el.style.transform === "scaleX(0.2500)")).toBe(true);
  expect(classes().filter((look) => look.includes("bg-ground"))).toHaveLength(3);
});
