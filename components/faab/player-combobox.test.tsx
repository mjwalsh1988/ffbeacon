import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PlayerCombobox, matchStatusText, shouldBlurAfterPick } from "./player-combobox";

// This repo has no DOM test environment, so the behavior that needs focus
// events is held by the pure helpers plus assertions on the source, and the
// markup by a static render.
const source = readFileSync(join(process.cwd(), "components", "faab", "player-combobox.tsx"), "utf8");

function render() {
  return renderToStaticMarkup(
    createElement(PlayerCombobox, {
      players: [],
      query: "",
      onQueryChange: () => {},
      selected: null,
      onSelect: () => {},
      formatName: "Redraft 1QB PPR",
    }),
  );
}

describe("PlayerCombobox", () => {
  it("starts closed with one empty polite status element and unchanged listbox roles", () => {
    const html = render();
    expect(html).toContain('aria-expanded="false"');
    expect(html.match(/role="status"/g)).toHaveLength(1);
    expect(html).toContain('role="status" aria-live="polite" class="sr-only"></p>');
    expect(html).not.toContain('role="listbox"');
  });

  it("blurs only after a mouse or touch pick, never after an Enter pick", () => {
    expect(shouldBlurAfterPick(true)).toBe(true);
    expect(shouldBlurAfterPick(false)).toBe(false);
    expect(source).toContain("commit(matches[activeIdx], false);");
    expect(source).toContain("commit(p, true);");
  });

  it("closes the list when focus leaves the wrapper", () => {
    expect(source).toContain("onBlur={(event) => {");
    expect(source).toContain("wrapperRef.current?.contains(next)");
    expect(source).toMatch(/contains\(next\)\) return;\s+setOpen\(false\);/);
  });

  it("keeps the scrolling list out of the Tab order", () => {
    expect(source).toMatch(/role="listbox"[\s\S]{0,400}tabIndex=\{-1\}/);
  });

  it("words the status after typing settles", () => {
    expect(matchStatusText(0)).toBe("No players match");
    expect(matchStatusText(1)).toBe("1 player matches");
    expect(matchStatusText(12)).toBe("12 players match");
    expect(source).toContain("STATUS_DEBOUNCE_MS = 400");
    expect(source).toContain("clearTimeout(timer)");
  });
});
