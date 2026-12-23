/**
 * The header button names the source and format in effect on the page: the
 * address first, then the saved choice.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const address = vi.hoisted(() => ({ search: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/rankings",
  useSearchParams: () => new URLSearchParams(address.search),
}));
vi.mock("@/app/actions/preferences", () => ({
  saveFormatPreference: async () => {},
  saveSourcePreference: async () => {},
}));

import { PreferencesMenu } from "./preferences-menu";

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

const render = (search: string, variant: "strip" | "phone" = "strip") => {
  address.search = search;
  return renderToStaticMarkup(
    <PreferencesMenu
      formats={formats}
      initialFormatSlug="one"
      sources={sources}
      initialSourceSlug="alpha"
      allFormats={[]}
      supportedFormatSlugs={null}
      variant={variant}
    />,
  );
};

describe("PreferencesMenu label", () => {
  it("shows the saved choice when the address names none", () => {
    expect(render("")).toContain("Format: Format one. Values: Source alpha.");
  });

  it("shows the address's source and format over the saved ones", () => {
    expect(render("source=beta&format=two")).toContain("Format: Format two. Values: Source beta.");
    expect(render("source=beta", "phone")).toContain("Source beta values");
  });

  it("ignores a source or format the site does not have", () => {
    expect(render("source=nope&format=nope")).toContain("Format: Format one. Values: Source alpha.");
  });
});
