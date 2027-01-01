import { button, heard, mount, settle, text } from "./room-test-dom";
import { click, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AutopickNotice, type AutopickNoticeProps } from "./autopick-notice";

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

describe("AutopickNotice", () => {
  it("says it once, urgently, and offers control back", async () => {
    const onTakeBack = vi.fn();
    await mount(createElement(AutopickNotice, { onTakeBack, announce: true }));
    await settle();
    expect(heard("assertive")).toBe("You missed two picks. The computer is picking for you.");
    expect(text()).toContain("The computer is picking for you.");
    await click(button("Take back control"));
    expect(onTakeBack).toHaveBeenCalledOnce();
  });

  it("says nothing unless it is told the news is real", async () => {
    // The prop is required. This is what a caller that left it out would get.
    const given = { onTakeBack: vi.fn() } as unknown as AutopickNoticeProps;
    await mount(createElement(AutopickNotice, given));
    await settle();
    expect(heard("assertive")).toBe("");
  });

  it("stays quiet when it is not news, and ignores presses while saving", async () => {
    const onTakeBack = vi.fn();
    await mount(createElement(AutopickNotice, { onTakeBack, announce: false, busy: true }));
    await settle();
    expect(heard("assertive")).toBe("");
    await click(button("Saving"));
    expect(onTakeBack).not.toHaveBeenCalled();
  });
});
