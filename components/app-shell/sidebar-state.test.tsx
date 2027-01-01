import "@/app/tools/trade-calculator/characterization-dom";
import { mount, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MobileNavProvider, useMobileNav } from "./sidebar-state";

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

it("starts with the site tabs and lets a page replace them", async () => {
  let state!: ReturnType<typeof useMobileNav>;
  function Probe() {
    state = useMobileNav();
    return null;
  }
  await mount(
    <MobileNavProvider>
      <Probe />
    </MobileNavProvider>,
  );
  expect(state.tabsReplaced).toBe(false);
  await act(async () => state.setTabsReplaced(true));
  expect(state.tabsReplaced).toBe(true);
  await act(async () => state.setTabsReplaced(false));
  expect(state.tabsReplaced).toBe(false);
});
