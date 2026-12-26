/** /brief/editions keeps a failed read apart from an empty list. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const read = vi.hoisted(() => ({ failed: false }));
vi.mock("@/lib/beacon-brief/cached-reads", () => ({
  loadCachedPublishedBriefs: async () => ({ briefs: [], failed: read.failed }),
}));
vi.mock("@/lib/sitemap/sections", () => ({ hasPublishedEditions: async () => true }));

import BriefEditionsPage from "./page";

const html = async () => renderToStaticMarkup(await BriefEditionsPage());

describe("/brief/editions", () => {
  it("says the list could not be loaded, and gives no count", async () => {
    read.failed = true;
    const page = await html();
    expect(page).toContain("The list of editions could not be loaded.");
    expect(page).not.toContain("No edition has been published yet");
    expect(page).not.toContain("0 editions");
    expect(page).not.toContain("ItemList");
  });

  it("says none is published when the read answered with none", async () => {
    read.failed = false;
    expect(await html()).toContain("No edition has been published yet");
  });
});
