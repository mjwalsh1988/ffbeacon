import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { buildNavTree } from "./nav-tree";
import { DEFAULT_SITE_LAYOUT } from "@/lib/site-layout/default-settings";

function toolIds(mockDraftOn?: boolean, toolOrder = DEFAULT_SITE_LAYOUT.menu.toolOrder) {
  const layout = { ...DEFAULT_SITE_LAYOUT, menu: { ...DEFAULT_SITE_LAYOUT.menu, toolOrder } };
  const tree = buildNavTree({ isAuthenticated: true, isAdmin: false }, layout, mockDraftOn);
  const tools = tree.find((section) => section.id === "tools");
  return (tools?.children ?? []).map((child) => child.id);
}

describe("buildNavTree mock draft entry (MD-T062)", () => {
  it("is not listed unless the caller says the feature is on", () => {
    expect(toolIds()).not.toContain("/tools/mock-draft");
    expect(toolIds(false)).not.toContain("/tools/mock-draft");
  });

  it("is listed once when on, and the other tools are unchanged", () => {
    const on = toolIds(true);
    expect(on.filter((id) => id === "/tools/mock-draft")).toHaveLength(1);
    expect(on.filter((id) => id !== "/tools/mock-draft")).toEqual(toolIds(false));
  });

  it("comes last on a saved order that predates it, until an admin moves it", () => {
    const saved = DEFAULT_SITE_LAYOUT.menu.toolOrder.filter((href) => href !== "/tools/mock-draft");
    expect(toolIds(true, saved).at(-1)).toBe("/tools/mock-draft");
  });

  it.each([
    ["the shipped order", DEFAULT_SITE_LAYOUT.menu.toolOrder],
    ["an empty order", []],
  ])("follows On The Clock with %s", (_label, order) => {
    const on = toolIds(true, order as typeof DEFAULT_SITE_LAYOUT.menu.toolOrder);
    expect(on[on.indexOf("/tools/on-the-clock") + 1]).toBe("/tools/mock-draft");
  });
});
