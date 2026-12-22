/**
 * Focus in the header's format and source menus. A choice must close the menu
 * and return focus to the trigger at once, not when the navigation commits, and
 * moving through the menu must not be undone by a later render.
 */
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
const frames = vi.fn();
/** Navigations held back, as a pending transition holds them. */
let held: Array<() => void> = [];

vi.mock("react", async (importOriginal) => {
  const harness = await import("@/components/trade-ideas/league-builder-harness");
  const mocked = harness.reactMock(await importOriginal());
  const useTransition = () => [false, (run: () => void) => held.push(run)];
  return { ...mocked, useTransition, default: { ...mocked.default, useTransition } };
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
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
  held = [];
  vi.stubGlobal("window", { localStorage: { setItem: vi.fn() } });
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
  it("closes the menu before the navigation runs, then navigates", () => {
    const view = renderInteractive(element);
    view.click(view.one(trigger, "trigger"));
    view.click(view.all(item)[1]);

    expect(view.all(menu)).toHaveLength(0);
    expect(push).not.toHaveBeenCalled();
    held.forEach((run) => run());
    expect(push).toHaveBeenCalledTimes(1);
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
