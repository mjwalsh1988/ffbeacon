import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BADGE_STYLES, type BadgeStyle } from "@/lib/permissions/badge-styles";
import { MemberName } from "./member-name";

/** The markup with tags removed, which is what a screen reader walks. */
const text = (markup: string) => markup.replace(/<[^>]+>/g, "");

const badge = (style: BadgeStyle) => ({ style, label: "Mod" });
const draw = (style: BadgeStyle) =>
  renderToStaticMarkup(<MemberName name="Michael" badge={badge(style)} />);

describe("MemberName", () => {
  it("prints only the name when there is no badge", () => {
    const markup = renderToStaticMarkup(<MemberName name="Michael" badge={null} />);
    expect(text(markup)).toBe("Michael");
    expect(markup).not.toContain("<img");
  });

  it.each(BADGE_STYLES)("reads the name then the label for %s", (style) => {
    const markup = draw(style);
    expect(text(markup)).toBe("Michael, Mod");
    expect(markup).toContain(">Michael</span>");
    expect(markup.includes("<img")).toBe(style.startsWith("mark_"));
    if (style.startsWith("mark_")) expect(markup).toContain('alt=""');
  });

  it("grays the mark for the outline style only", () => {
    expect(draw("mark_full")).not.toContain("grayscale");
    expect(draw("mark_outline")).toContain("grayscale");
  });

  it("keeps the name, comma and badge in one inline flow", () => {
    for (const style of BADGE_STYLES) {
      const markup = draw(style);
      expect(markup).not.toMatch(/sr-only|flex/);
      expect(markup).toContain('<span class="text-[0px]">, </span>');
    }
  });

  it.each(BADGE_STYLES.filter((s) => s.startsWith("tag_")))("lets a long %s tag wrap", (style) => {
    expect(draw(style)).toContain("max-w-full whitespace-normal break-words");
  });

  it("truncates the name when asked", () => {
    expect(renderToStaticMarkup(<MemberName name="Michael" badge={null} truncate />)).toContain(
      "truncate",
    );
  });
});
