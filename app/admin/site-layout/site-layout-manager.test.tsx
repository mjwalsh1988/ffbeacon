/** The form offers only what the homepage draws (audit 324). */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SITE_LAYOUT } from "@/lib/site-layout/default-settings";

vi.mock("./actions", () => ({ saveSiteLayoutAction: vi.fn() }));

import { SiteLayoutManager } from "./site-layout-manager";

describe("the homepage cards form", () => {
  const html = renderToStaticMarkup(
    <SiteLayoutManager initialSettings={DEFAULT_SITE_LAYOUT} initialUpdatedAt={null} />,
  );

  it("has a tag menu for every card", () => {
    expect(html.match(/>Tag<\/label>/g)).toHaveLength(DEFAULT_SITE_LAYOUT.homepage.cards.length);
  });

  it("has no width control, highlight control or preview", () => {
    expect(html).not.toContain("Card width");
    expect(html).not.toMatch(/[Hh]ighlight/);
    expect(html).not.toContain("Preview on");
  });
});
