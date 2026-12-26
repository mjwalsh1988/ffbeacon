import { fakeDocument } from "@/app/tools/trade-calculator/characterization-dom";
import { createElement, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  active,
  byRole,
  click,
  mount,
  pageText,
  tick,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import { LoadFailedNotice } from "./load-failed-notice";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(fakeDocument, { querySelector: () => null });
});

afterEach(async () => {
  await unmount();
  vi.useRealTimers();
  refresh.mockReset();
});

describe("the load failed notice", () => {
  it("asks again, keeps focus on the button and says it is still down", async () => {
    await mount(createElement(LoadFailedNotice));
    const button = byRole("button", "Try again");
    button.focus();
    await click(button);
    await tick();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(active()).toBe(button);
    expect(pageText()).toContain("On The Clock still did not load. Try again in a moment.");
  });

  it("moves focus to the page heading once it loads", async () => {
    const heading = fakeDocument.createElement("h1");
    fakeDocument.body.appendChild(heading);
    Object.assign(fakeDocument, { querySelector: () => heading });
    let load = () => {};
    function Page() {
      const [failed, setFailed] = useState(true);
      load = () => setFailed(false);
      return failed ? createElement(LoadFailedNotice) : null;
    }
    refresh.mockImplementation(() => load());
    await mount(createElement(Page));
    await click(byRole("button", "Try again"));
    await tick();
    expect(active()).toBe(heading);
  });
});
