/** The highlighted search suggestion is a solid fill in every list. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const sources = ["app", "components"].flatMap((dir) =>
  readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".tsx") && !/(\.test|characterization)/.test(file))
    .map((file) => join(dir, file).replaceAll("\\", "/")),
);
const read = (file: string) => readFileSync(file, "utf8");
const lists = sources.filter((file) => read(file).includes('role="option"'));

describe("search suggestion highlight", () => {
  it("finds the suggestion lists", () => {
    expect(lists.length).toBeGreaterThanOrEqual(7);
  });

  it.each(lists)("%s paints its active option with the shared class", (file) => {
    expect(read(file)).toContain("ss-option-active");
    expect(read(file)).not.toMatch(/(isActive|active) \? "[^"]*bg-wash/);
  });

  it.each([
    "components/player-picker.tsx",
    "components/league-switcher.tsx",
    "app/guides/fantasy-football-terms/glossary-classroom.tsx",
  ])("%s highlights its search results on hover and focus", (file) => {
    expect(read(file)).toContain("ss-option-hover");
  });

  it("fills a picked Who Should I Start player when it is the active one", () => {
    expect(read("app/tools/who-should-i-start/start-sit-picker.tsx")).toContain(
      'cursor-not-allowed ${isActive ? "ss-option-active" : "opacity-40"}',
    );
  });

  it("recolors the text inside the row, so no name is ink on ink", () => {
    expect(read("app/globals.css")).toMatch(
      /\.ss-option-active\.ss-option-active :not\(\.ss-tag, \.ss-tag \*, \.bg-wash\),\s*\.ss-option-hover\.ss-option-hover:is\(:hover, :focus-visible\)\s*:not\(\.ss-tag, \.ss-tag \*, \.bg-wash\) \{\s*color: inherit;/,
    );
  });

  it("rings the focused button and outlines the option in forced colors", () => {
    const css = read("app/globals.css");
    expect(css).toMatch(
      /\.ss-option-hover\.ss-option-hover:focus-visible \{\s*outline: 3px solid rgb\(var\(--c-ground\)\);\s*outline-offset: -5px;/,
    );
    expect(css).toMatch(
      /@media \(forced-colors: active\) \{\s*\.ss-option-active \{\s*outline: 2px solid;/,
    );
  });

  it("fills the highlighted row with ink and writes on it in the ground color", () => {
    const css = read("app/globals.css");
    expect(css).toMatch(
      /\.ss-option-active\.ss-option-active,\s*\.ss-option-hover\.ss-option-hover:is\(:hover, :focus-visible\) \{\s*background-color: rgb\(var\(--c-ink\)\);\s*color: rgb\(var\(--c-ground\)\);/,
    );
  });
});
