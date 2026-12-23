/**
 * Focus in the header's format and source menus. A choice must close the menu
 * and return focus to the trigger at once, not when the navigation commits, and
 * moving through the menu must not be undone by a later render.
 */
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const assign = vi.fn();
const frames = vi.fn();

vi.mock("react", async (importOriginal) =>
  (await import("@/components/trade-ideas/league-builder-harness")).reactMock(
    await importOriginal(),
  ),
);
vi.mock("next/navigation", () => ({
  usePathname: () => "/rankings",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/app/actions/preferences", () => ({
  saveFormatPreference: async () => {},
  saveSourcePreference: async () => {},
}));

import {
  renderInteractive,
  type TestNode,
} from "@/components/trade-ideas/league-builder-harness";
import { FormatToggle } from "@/components/format-toggle";
import { SourceToggle } from "@/components/source-toggle";

const formats = ["one", "two"].map((slug) => ({
  id: slug,
  slug,
  display_name: `Format ${slug}`,
  is_default: false,
}));
const sources = ["alpha", "beta"].map((slug) => ({
  slug,
  display_name: `Source ${slug}`,
  description: null,
  supported_format_slugs: null,
}));

const trigger = (n: TestNode) => n.props["aria-haspopup"] === "menu";
const menu = (n: TestNode) => n.props.role === "menu";
const item = (n: TestNode) => n.props.role === "menuitemradio";

beforeEach(() => {
  vi.stubGlobal("window", {
    localStorage: { setItem: vi.fn() },
    location: {
      href: "https://example.test/rankings",
      pathname: "/rankings",
      search: "",
      assign,
    },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  vi.stubGlobal("document", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.stubGlobal("requestAnimationFrame", frames);
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const cases: Array<[string, ReactElement]> = [
  [
    "FormatToggle",
    // A restricted list is filtered into a new array on every render.
    <FormatToggle key="f" options={formats} initialSlug="one" supportedFormatSlugs={["one", "two"]} />,
  ],
  [
    "SourceToggle",
    <SourceToggle
      key="s"
      options={sources}
      initialSlug="alpha"
      currentFormatSlug="one"
      allFormats={[]}
    />,
  ],
];

describe.each(cases)("%s menu focus", (_name, element) => {
  it("closes the menu at once, then loads the page naming the opener", async () => {
    const view = renderInteractive(element);
    view.click(view.one(trigger, "trigger"));
    view.click(view.all(item)[1]);

    expect(view.all(menu)).toHaveLength(0);
    // The preference is saved before the page is replaced.
    expect(assign).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
    expect(assign.mock.calls[0][0]).toMatch(/^\/rankings\?(format=two|source=beta)#value-settings$/);
  });

  it("does not take focus back to the selected option after an arrow key", () => {
    const view = renderInteractive(element);
    view.click(view.one(trigger, "trigger"));
    expect(frames).toHaveBeenCalledTimes(1);

    const onKeyDown = view.one(menu, "menu").props.onKeyDown as (e: unknown) => void;
    onKeyDown({ key: "ArrowDown", preventDefault: vi.fn() });
    // Any click re-renders; the harness only renders after one.
    view.click({
      tag: "button",
      children: [],
      props: { onClick: () => {} },
    });

    expect(frames).toHaveBeenCalledTimes(1);
    expect(view.all(item)[1].props.tabIndex).toBe(0);
  });
});
