import { fakeDocument } from "@/app/tools/trade-calculator/characterization-dom";
import { mount, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useArrivalFocus, wantArrivalFocus } from "./arrival-focus";

const focus = vi.fn();
const heading = { focus, setAttribute: vi.fn(), hasAttribute: () => false };

function Page() {
  useArrivalFocus();
  return null;
}

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.restoreAllMocks();
  focus.mockReset();
  vi.useRealTimers();
});

describe("focus after moving to a new page", () => {
  const arrive = async () => {
    Object.assign(fakeDocument, { querySelector: () => heading, activeElement: fakeDocument.body });
    await mount(createElement(Page));
  };

  it("goes to the page's heading once, when a button asked for it", async () => {
    wantArrivalFocus();
    await arrive();
    expect(focus).toHaveBeenCalledTimes(1);
    expect(heading.setAttribute).toHaveBeenCalledWith("tabindex", "-1");
    await unmount();
    await arrive();
    expect(focus).toHaveBeenCalledTimes(1);
  });

  it("does nothing on a page opened any other way", async () => {
    await arrive();
    expect(focus).not.toHaveBeenCalled();
  });
});
