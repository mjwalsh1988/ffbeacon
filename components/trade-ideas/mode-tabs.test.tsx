/**
 * Both tabs change only the query of the page they are on, so each is a plain
 * anchor that names itself as the focus target on the new page.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { isFocusFragment } from "@/components/fragment-focus";
import { ModeTabs } from "./mode-tabs";

describe("ModeTabs", () => {
  const html = renderToStaticMarkup(
    <ModeTabs
      active="build"
      sleeperLeagueId="123"
      linkUsername={null}
      source="ktc"
      rosterId={2}
    />,
  );

  it.each(["suggested", "build"])("links the %s tab with its focus fragment", (mode) => {
    expect(html).toContain(`id="trade-mode-${mode}"`);
    expect(html).toContain(
      `href="/leagues/123/trade-ideas?mode=${mode}&amp;source=ktc&amp;roster=2#trade-mode-${mode}"`,
    );
    expect(isFocusFragment(`trade-mode-${mode}`)).toBe(true);
  });

  it("marks the open tab and has a live region ready", () => {
    expect(html).toMatch(/aria-current="page"[^>]*>.*Build a trade/);
    expect(html).toContain('aria-live="polite"');
  });
});
