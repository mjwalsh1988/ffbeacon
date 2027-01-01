import { heard, mount, pushState, settle, tags } from "./room-test-dom";
import { fire, spoken, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseRoomViewParam, roomViewHref, ViewLinks, type ViewLinksProps } from "./view-links";

beforeEach(() => {
  vi.useFakeTimers();
  pushState.mockClear();
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const props = (over: Partial<ViewLinksProps> = {}): ViewLinksProps => ({
  view: "draft",
  pathname: "/mock-draft/ABC",
  search: "",
  chatOn: true,
  unreadChat: 3,
  onSelectView: vi.fn(),
  ...over,
});

const links = () => tags("a");

describe("view address", () => {
  it("reads and writes ?view=", () => {
    expect(parseRoomViewParam("board")).toBe("board");
    expect(parseRoomViewParam("nope")).toBe("draft");
    expect(roomViewHref("/m", "?x=1&view=draft", "teams")).toBe("/m?x=1&view=teams");
  });
});

describe("ViewLinks", () => {
  it("names the nav and links and marks the open one", async () => {
    await mount(createElement(ViewLinks, props()));
    expect(tags("nav")[0]!.getAttribute("aria-label")).toBe("Room views");
    expect(links().map(spoken)).toEqual(["Draft", "Board", "Teams", "Chat and log 3 new"]);
    expect(links().map((a) => a.getAttribute("aria-current"))).toEqual(["page", null, null, null]);
  });

  it("reads Log when chat is off", async () => {
    await mount(createElement(ViewLinks, props({ chatOn: false })));
    expect(spoken(links()[3]!)).toBe("Log");
  });

  it("changes the address, says so, and leaves modified clicks alone", async () => {
    const given = props();
    await mount(createElement(ViewLinks, given));
    const modified = await fire(links()[1]!, "click", { button: 0, ctrlKey: true });
    expect(modified.defaultPrevented).toBe(false);
    expect(pushState).not.toHaveBeenCalled();
    const plain = await fire(links()[1]!, "click", { button: 0 });
    await settle();
    expect(plain.defaultPrevented).toBe(true);
    expect(pushState).toHaveBeenCalledWith(null, "", "/mock-draft/ABC?view=board");
    expect(given.onSelectView).toHaveBeenCalledWith("board");
    expect(heard()).toBe("Showing Board.");
  });
});
