import "@/app/tools/trade-calculator/characterization-dom";
import { click, mount, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { button, buttons, tags } from "../draft/draft-fixtures";
import { StepRail } from "./step-rail";

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

it("names the steps, marks the current one and reports errors in words", async () => {
  const onGo = vi.fn();
  await mount(<StepRail current={2} errorSteps={[5]} onGo={onGo} />);
  expect(tags("nav")[0]!.getAttribute("aria-label")).toBe("Setup steps");
  expect(buttons()).toHaveLength(5);
  expect(button("2 Size").getAttribute("aria-current")).toBe("step");
  expect(button("1 Format").hasAttribute("aria-current")).toBe(false);
  await click(button("5 Invite, has an error Fix"));
  expect(onGo).toHaveBeenCalledWith(5);
});

it("draws a bottom border on the current step only, so forced colors marks one", async () => {
  await mount(<StepRail current={2} errorSteps={[]} onGo={() => {}} />);
  expect(button("2 Size").getAttribute("class")).toContain("border-b-4");
  expect(button("1 Format").getAttribute("class")).not.toContain("border-b-4");
});
