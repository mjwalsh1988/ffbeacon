import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  PlayerCombobox,
  matchStatusText,
  reserveMatchText,
  searchKey,
  shouldBlurAfterPick,
} from "./player-combobox";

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
    expect(source).toMatch(/contains\(next\)\) return;\s+setOpen\(false\);\s+setActiveIdx\(NO_ACTIVE_OPTION\);/);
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

describe("a typed name that is on a reserve list", () => {
  const onReserve = [
    { name: "Test Achane", sleeper_id: "1", status: "IR" },
    { name: "Test Stevens", sleeper_id: "2", status: "PUP" },
    { name: "Test Three", sleeper_id: "3", status: "NA" },
    { name: "Test Four", sleeper_id: "4", status: "IR" },
  ];

  it("says why, in words that match the status", () => {
    expect(reserveMatchText("achane", onReserve, 16)).toBe(
      "Test Achane is on injured reserve and has no projection for week 16, so this list leaves the player out.",
    );
    expect(reserveMatchText("stevens", onReserve, 16)).toContain(
      "is on the physically unable to perform list",
    );
  });

  it("caps the answer at three names and is empty when nothing matches", () => {
    expect(reserveMatchText("test", onReserve, 16).match(/leaves the player out/g)).toHaveLength(3);
    expect(reserveMatchText("nobody", onReserve, 16)).toBe("");
    const others = [
      { name: "Test Hill", sleeper_id: "7", status: "SUS" },
      { name: "Test Unsigned", sleeper_id: "8", status: "NO TEAM" },
    ];
    expect(reserveMatchText("hill", others, 16)).toBe(
      "Test Hill is suspended and has no projection for week 16, so this list leaves the player out.",
    );
    expect(reserveMatchText("unsigned", others, 16)).toBe(
      "Test Unsigned has no team and has no projection for week 16, so this list leaves the player out.",
    );
    expect(reserveMatchText("  ", onReserve, 16)).toBe("");
    expect(reserveMatchText("achane", onReserve, null)).toBe("");
  });

  it("ignores apostrophes, periods, hyphens and extra spaces", () => {
    const curly = String.fromCharCode(8217);
    const listed = [{ name: "De'Von A.J. Test-Name", sleeper_id: "1", status: "IR" }];
    for (const typed of ["devon", `de${curly}von`, "devon  aj testname", "test-name"]) {
      expect(reserveMatchText(typed, listed, 16)).toContain("injured reserve");
    }
    expect(searchKey(`  De${curly}Von   St.  `)).toBe("devon st");
  });

  it("is used by the empty line, the line under the options and the status line", () => {
    expect(source).toContain("reserveText || matchStatusText(0)");
    expect(source).toContain("[matchStatusText(matchCount), reserveText]");
    expect(source).toContain("{reserveText || <>No players match");
    expect(source).toContain("matches.length > 0 && reserveText");
  });
});
