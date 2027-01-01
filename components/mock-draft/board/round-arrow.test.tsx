import "@/app/tools/trade-calculator/characterization-dom";
import { all, mount, spoken, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DraftOrderType } from "@/lib/mock-draft/types";
import { ThreeRrTag } from "../three-rr-tag";
import { RoundArrow } from "./round-arrow";

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

async function draw(round: number, order: DraftOrderType) {
  await mount(createElement(RoundArrow, { round, order }));
  const svg = all().find((el) => el.nodeName === "SVG")!;
  const out = {
    words: spoken(all()[0]!),
    flipped: (svg.getAttribute("class") ?? "").includes("-scale-x-100"),
    hidden: svg.getAttribute("aria-hidden"),
    tag: all().some((el) => el.textContent === "3RR"),
  };
  await unmount();
  return out;
}

const LTR = { words: ", left to right", flipped: false, hidden: "true", tag: false };
const RTL = { words: ", right to left", flipped: true, hidden: "true", tag: false };

describe("RoundArrow", () => {
  it("alternates in a snake draft", async () => {
    for (const [round, want] of [LTR, RTL, LTR, RTL].entries()) {
      expect(await draw(round + 1, "snake")).toEqual(want);
    }
  });

  it("repeats round 2 in round 3 with third round reversal, then alternates", async () => {
    expect(await draw(1, "snake_3rr")).toEqual(LTR);
    expect(await draw(2, "snake_3rr")).toEqual(RTL);
    expect(await draw(3, "snake_3rr")).toEqual({
      ...RTL,
      words: ", right to left, third round reversal",
      tag: true,
    });
    expect(await draw(4, "snake_3rr")).toEqual(LTR);
    expect(await draw(5, "snake_3rr")).toEqual(RTL);
  });

  it("runs left to right every round in a linear draft", async () => {
    for (const round of [1, 2, 3, 4]) expect(await draw(round, "linear")).toEqual(LTR);
  });
});

describe("ThreeRrTag", () => {
  it("adds the explanation only when asked", async () => {
    await mount(createElement(ThreeRrTag));
    expect(all().some((el) => el.nodeName === "BUTTON")).toBe(false);
    await unmount();
    await mount(createElement(ThreeRrTag, { explain: true }));
    const button = all().find((el) => el.nodeName === "BUTTON")!;
    expect(button.getAttribute("aria-label")).toContain("third round reversal");
  });
});
