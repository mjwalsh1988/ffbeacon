/** The moving sample can be paused, and its button is still there when it ends. */
import { FakeElement, fakeWindow } from "@/app/tools/trade-calculator/characterization-dom";
import { accessibleName, all, byRole, click, mount, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { createElement } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SampleBoard } from "./sample-board";

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

it("pauses and plays with one button, hidden when nothing moves", async () => {
  await mount(createElement(SampleBoard, { graded: true }));
  const button = byRole("button");
  expect(accessibleName(button)).toBe("Pause the sample draft");
  expect(button.getAttribute("class")).toContain("motion-reduce:hidden");
  await click(button);
  expect(accessibleName(byRole("button"))).toBe("Play the sample draft");
});

it("draws 18 picks, and round 2 runs back", async () => {
  await mount(createElement(SampleBoard, { graded: false }));
  const names = all()
    .filter((el) => el.nodeName === "SPAN" && /^(QB|RB|WR|TE)[0-9]$/.test(el.textContent))
    .map((el) => el.textContent);
  expect(new Set(names).size).toBe(18);
  expect(names.slice(6, 12)).toEqual(["WR5", "RB3", "WR4", "TE1", "QB3", "WR3"]);
});

it("keeps the button one width, so a longer word never wraps the row", async () => {
  await mount(createElement(SampleBoard, { graded: true }));
  expect(byRole("button").getAttribute("class")!.split(" ")).toContain("w-28");
});

it("leaves the button out of the name of the figure", async () => {
  await mount(createElement(SampleBoard, { graded: true }));
  const figure = all().find((el) => el.nodeName === "FIGURE")!;
  expect(accessibleName(figure)).toBe(
    "Sample draft. Six teams make three rounds of picks, then your team gets a grade.",
  );
});

/** The drawing ran out before the page script loaded, so no end event ever comes. */
it.each([
  ["ended already", false, "finished", "Play again the sample draft"],
  ["still running", false, "running", "Pause the sample draft"],
  ["not moving by choice", true, "finished", "Pause the sample draft"],
])("on load, a drawing %s", async (_label, reduced, playState, name) => {
  const dom = FakeElement.prototype as unknown as { getAnimations?: () => { playState: string }[] };
  const win = fakeWindow as unknown as { matchMedia?: () => { matches: boolean } };
  dom.getAnimations = () => [{ playState }];
  win.matchMedia = () => ({ matches: reduced });
  try {
    await mount(createElement(SampleBoard, { graded: true }));
    expect(accessibleName(byRole("button"))).toBe(name);
  } finally {
    delete dom.getAnimations;
    delete win.matchMedia;
  }
});
