/** The manage page says when the list could not be loaded (audit 261). */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Bookmark } from "@/lib/bookmarks/types";

let list: Bookmark[] | null = null;
vi.mock("@/lib/bookmarks/load", () => ({ readBookmarksStrict: async () => list }));
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedPage: async () => null }));
vi.mock("@/lib/nav-viewer", () => ({ getNavViewer: async () => ({ bookmarksBarEnabled: true }) }));
vi.mock("./bookmarks-manager", () => ({ BookmarksManager: () => <p>manager</p> }));

import BookmarksPage from "./page";

describe("the manage bookmarks page", () => {
  it("shows the failure in place of the manager", async () => {
    list = null;
    const html = renderToStaticMarkup(await BookmarksPage());
    expect(html).toContain("Your bookmarks could not be loaded. Reload the page to try again.");
    expect(html).not.toContain("manager");
  });

  it("shows the manager for an empty list", async () => {
    list = [];
    expect(renderToStaticMarkup(await BookmarksPage())).toContain("manager");
  });
});
