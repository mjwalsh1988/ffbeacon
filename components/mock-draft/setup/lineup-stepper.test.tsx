import "@/app/tools/trade-calculator/characterization-dom";
import { click, description, mount, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { button } from "../draft/draft-fixtures";
import { LineupStepper } from "./lineup-stepper";

const said: string[] = [];
const announcer = { polite: (line: string) => said.push(line) };
vi.mock("../room-announcer", () => ({ useRoomAnnouncer: () => announcer }));

beforeEach(() => {
  vi.useFakeTimers();
  said.length = 0;
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

it("steps the count and says it", async () => {
  const onChange = vi.fn();
  await mount(<LineupStepper slot="QB" count={1} onChange={onChange} />);
  await click(button("Add one Quarterback spot"));
  expect(onChange).toHaveBeenCalledWith(2);
  await click(button("Remove one Quarterback spot"));
  expect(said).toEqual(["Quarterback, 2", "Quarterback, 0"]);
});

it("stays focusable at a limit and says why", async () => {
  const onChange = vi.fn();
  await mount(<LineupStepper slot="K" count={1} onChange={onChange} />);
  const add = button("Add one Kicker spot");
  expect(add.getAttribute("aria-disabled")).toBe("true");
  expect(add.hasAttribute("disabled")).toBe(false);
  await click(add);
  expect(onChange).not.toHaveBeenCalled();
  expect(said).toEqual(["1 is the most for this spot"]);
  expect(description(add)).toBe("");
});

it("says the fewest at the bottom", async () => {
  await mount(<LineupStepper slot="K" count={0} onChange={() => {}} />);
  await click(button("Remove one Kicker spot"));
  expect(said).toEqual(["0 is the fewest for this spot"]);
});

it("can be lowered from far above the limit", async () => {
  const onChange = vi.fn();
  await mount(<LineupStepper slot="TE" count={5} onChange={onChange} />);
  await click(button("Remove one Tight end spot"));
  expect(onChange).toHaveBeenCalledWith(4);
});
