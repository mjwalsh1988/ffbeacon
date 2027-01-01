import { button, heard, mount, pushState, settle, tags } from "./room-test-dom";
import { fakeDocument, FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { click, fire, spoken, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { createElement, createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RoomTabBar, type RoomTabBarProps } from "./room-tab-bar";
import { ROOM_VIEWS, roomViewHref } from "./view-links";

beforeEach(() => {
  vi.useFakeTimers();
  pushState.mockClear();
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const props = (over: Partial<RoomTabBarProps> = {}): RoomTabBarProps => ({
  view: "draft",
  pathname: "/mock-draft/ABC",
  search: "",
  chatOn: true,
  unreadChat: 3,
  onSelectView: vi.fn(),
  menuOpen: false,
  onOpenMenu: vi.fn(),
  ...over,
});

const links = () => tags("a");

describe("RoomTabBar", () => {
  it("has a real link for every view and a Menu button, all named", async () => {
    await mount(createElement(RoomTabBar, props()));
    expect(tags("nav")[0]!.getAttribute("aria-label")).toBe("Room views");
    expect(links().map((a) => a.getAttribute("href"))).toEqual(
      ROOM_VIEWS.map((view) => roomViewHref("/mock-draft/ABC", "", view)),
    );
    expect(links().map(spoken)).toEqual(["Draft", "Board", "Teams", "Chat 3 new"]);
    expect(links().map((a) => a.getAttribute("aria-current"))).toEqual(["page", null, null, null]);
    expect(button("Menu").getAttribute("aria-expanded")).toBe("false");
  });

  it("reads Log with chat off and no count with nothing unread", async () => {
    await mount(createElement(RoomTabBar, props({ chatOn: false })));
    expect(spoken(links()[3]!)).toBe("Log");
  });

  it("changes the view, says so, and leaves modified clicks alone", async () => {
    const given = props();
    await mount(createElement(RoomTabBar, given));
    const modified = await fire(links()[1]!, "click", { button: 0, metaKey: true });
    expect(modified.defaultPrevented).toBe(false);
    await fire(links()[1]!, "click", { button: 0 });
    await settle();
    expect(pushState).toHaveBeenCalledWith(null, "", "/mock-draft/ABC?view=board");
    expect(given.onSelectView).toHaveBeenCalledWith("board");
    expect(heard()).toBe("Showing Board.");
  });

  it("opens the menu, hands back its button and marks no view while open", async () => {
    const onOpenMenu = vi.fn();
    const menuButtonRef = createRef<HTMLButtonElement>();
    await mount(createElement(RoomTabBar, props({ onOpenMenu, menuButtonRef })));
    await click(button("Menu"));
    expect(onOpenMenu).toHaveBeenCalledOnce();
    expect(menuButtonRef.current).toBe(button("Menu"));
    await unmount();
    await mount(createElement(RoomTabBar, props({ menuOpen: true })));
    expect(links().every((a) => a.getAttribute("aria-current") === null)).toBe(true);
  });

  it("publishes its height and clears it when it goes", async () => {
    const root = fakeDocument.documentElement;
    Object.defineProperty(FakeElement.prototype, "offsetHeight", { get: () => 56, configurable: true });
    root.style.removeProperty = (name: string) => delete root.style[name];
    await mount(createElement(RoomTabBar, props()));
    expect(root.style["--tab-bar-h"]).toBe("58px");
    await unmount();
    expect(root.style["--tab-bar-h"]).toBeUndefined();
    delete (FakeElement.prototype as unknown as { offsetHeight?: number }).offsetHeight;
  });

  it("draws at the end of the body with a hidden spacer", async () => {
    await mount(createElement(RoomTabBar, props()));
    const nav = tags("nav")[0]!;
    const box = nav.parentNode as unknown as { parentNode: unknown; children: (typeof nav)[] };
    expect(box.parentNode).toBe(fakeDocument.body);
    expect(box.children[0]!.getAttribute("aria-hidden")).toBe("true");
  });
});
