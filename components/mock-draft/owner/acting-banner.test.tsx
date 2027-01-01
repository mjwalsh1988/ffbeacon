import { button, buttonNames, mount, tags, text } from "../room/room-test-dom";
import { active, click, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActingBanner } from "./acting-banner";

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

describe("ActingBanner", () => {
  it("takes focus on its heading and can be canceled when started by hand", async () => {
    const onCancel = vi.fn();
    await mount(createElement(ActingBanner, { teamName: "Team 4", pickNo: 18, automatic: false, onCancel }));
    const heading = tags("h3")[0]!;
    expect(heading.textContent).toBe("Picking for Team 4");
    expect(active()).toBe(heading);
    expect(text()).toContain("Pick 18 overall. Choose from the list.");
    await click(button("Cancel"));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("does not move focus or offer Cancel when automatic", async () => {
    await mount(createElement(ActingBanner, { teamName: "Team 4", pickNo: 18, automatic: true, onCancel: vi.fn() }));
    expect(active()).not.toBe(tags("h3")[0]);
    expect(buttonNames()).toEqual([]);
  });

  it("names a changed pick", async () => {
    await mount(
      createElement(ActingBanner, {
        teamName: "Team 4",
        pickNo: 18,
        changingLabel: "2.06",
        automatic: false,
        onCancel: vi.fn(),
      }),
    );
    expect(tags("h3")[0]!.textContent).toBe("New player for pick 2.06");
  });
});
