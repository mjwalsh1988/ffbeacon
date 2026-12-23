/**
 * A format saved without loading the page (inside a league) outlives the
 * closed popover, and a source picked next keeps it.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const assign = vi.fn();
const saveSource = vi.fn(async (_slug: string) => {});
const saveFormat = vi.fn(async (_slug: string) => {});

vi.mock("react", async (importOriginal) =>
  (await import("@/components/trade-ideas/league-builder-harness")).reactMock(
    await importOriginal(),
  ),
);
vi.mock("next/navigation", () => ({
  usePathname: () => "/leagues/1",
  useSearchParams: () => new URLSearchParams(""),
}));
vi.mock("@/app/actions/preferences", () => ({
  saveSourcePreference: (slug: string) => saveSource(slug),
  saveFormatPreference: (slug: string) => saveFormat(slug),
}));
vi.mock("@/components/info-tooltip", () => ({
  InfoTooltip: () => null,
  SOURCE_INFO_TOOLTIP: "",
  FORMAT_INFO_TOOLTIP: "",
}));

import {
  renderInteractive,
  textOf,
  type TestNode,
} from "@/components/trade-ideas/league-builder-harness";
import { PreferencesMenu } from "./preferences-menu";

const formats = ["one", "two"].map((slug) => ({
  id: slug,
  slug,
  display_name: `Format ${slug}`,
  is_default: false,
}));
const sources = [
  { slug: "alpha", display_name: "Source alpha", description: null, supported_format_slugs: null },
  { slug: "beta", display_name: "Source beta", description: null, supported_format_slugs: ["two"] },
];

afterEach(() => vi.unstubAllGlobals());

describe("PreferencesMenu after saving without a load", () => {
  it("keeps the saved format when reopened and when a source is picked", async () => {
    vi.stubGlobal("window", {
      localStorage: { setItem: vi.fn() },
      location: { href: "https://example.test/leagues/1", pathname: "/leagues/1", search: "", assign },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.stubGlobal("document", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.stubGlobal("requestAnimationFrame", vi.fn());
    vi.stubGlobal("cancelAnimationFrame", vi.fn());

    const view = renderInteractive(
      <PreferencesMenu
        formats={formats}
        initialFormatSlug="one"
        sources={sources}
        initialSourceSlug="alpha"
        allFormats={[]}
        supportedFormatSlugs={null}
      />,
    );
    const opener = () => view.one((n) => n.props["aria-haspopup"] === "dialog", "opener");
    const menus = () => view.all((n) => n.props["aria-haspopup"] === "menu");
    const items = () => view.all((n) => n.props.role === "menuitemradio");
    const rerender: TestNode = { tag: "button", children: [], props: { onClick: () => {} } };

    view.click(opener());
    view.click(menus()[1]);
    view.click(items()[1]);
    await vi.waitFor(() => expect(saveFormat).toHaveBeenCalledWith("two"));
    await Promise.resolve();
    view.click(rerender);

    view.click(opener());
    expect(menus()).toHaveLength(0);
    expect(opener().props["aria-label"]).toContain("Format: Format two.");
    view.click(opener());
    view.click(menus()[1]);
    expect(items().map((n) => n.props["aria-checked"])).toEqual([false, true]);

    view.click(menus()[0]);
    const beta = () => items().find((n) => textOf(n).includes("Source beta"))!;
    expect(textOf(beta())).not.toContain("changes format");
    view.click(beta());
    await vi.waitFor(() => expect(assign).toHaveBeenCalled());
    view.click(rerender);
    expect(textOf(view.root)).not.toContain("will switch");
    expect(assign).toHaveBeenCalledWith("/leagues/1?source=beta#value-settings");
    expect(saveFormat).toHaveBeenCalledTimes(1);
  });
});
