import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { NAV_TREE_SECTION_IDS, buildNavTree } from "./nav-tree";
import {
  DEFAULT_SITE_LAYOUT,
  type SiteLayoutSettings,
} from "@/lib/site-layout/default-settings";

function layoutWith(memberHome: boolean): SiteLayoutSettings {
  return {
    ...DEFAULT_SITE_LAYOUT,
    cockpit: { ...DEFAULT_SITE_LAYOUT.cockpit, memberHome },
  };
}

function home(isAuthenticated: boolean, memberHome: boolean) {
  const tree = buildNavTree(
    { isAuthenticated, isAdmin: false },
    layoutWith(memberHome),
  );
  const node = tree.find((section) => section.id === "home");
  if (!node) throw new Error("no home section");
  return node;
}

describe("buildNavTree home entry (CK-T134)", () => {
  it("reads My cockpit for a signed-in viewer with the member home on", () => {
    const node = home(true, true);
    expect(node.label).toBe("My cockpit");
    expect(node.id).toBe("home");
    expect(node.href).toBe("/");
  });

  it("reads Home for a guest, and for anyone with the switch off", () => {
    expect(home(false, true).label).toBe("Home");
    expect(home(true, false).label).toBe("Home");
    expect(home(false, false).label).toBe("Home");
  });

  it("copies the node and never changes the shared one", () => {
    const relabeled = home(true, true);
    const plain = home(false, false);
    expect(relabeled).not.toBe(plain);
    expect(relabeled.label).toBe("My cockpit");
    // Asked again after a relabel, a guest still gets Home.
    expect(plain.label).toBe("Home");
    expect(home(false, true).label).toBe("Home");
    expect({ ...relabeled, label: plain.label }).toEqual(plain);
  });

  it("changes no other section and no order", () => {
    const on = buildNavTree(
      { isAuthenticated: true, isAdmin: false },
      layoutWith(true),
    );
    const off = buildNavTree(
      { isAuthenticated: true, isAdmin: false },
      layoutWith(false),
    );
    expect(on.map((section) => section.id)).toEqual(
      off.map((section) => section.id),
    );
    expect(on.filter((section) => section.id !== "home")).toEqual(
      off.filter((section) => section.id !== "home"),
    );
    expect(NAV_TREE_SECTION_IDS).toContain("home");
  });
});
