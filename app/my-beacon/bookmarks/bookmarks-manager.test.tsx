/**
 * An add whose list cannot be read back says so where it can be seen, once
 * (audit 261).
 */
import { fakeDocument, FakeEvent } from "@/app/tools/trade-calculator/characterization-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

vi.mock("@/app/actions/bookmarks", () => ({
  addBookmark: async () => ({ ok: true, bookmarks: null, barEnabled: true, created: true }),
  listBookmarks: vi.fn(),
  deleteBookmark: vi.fn(),
  moveBookmark: vi.fn(),
  renameBookmark: vi.fn(),
  setBookmarkBarEnabled: vi.fn(),
}));
vi.mock("@/components/bookmarks/bookmark-link", () => ({ BookmarkLink: () => null }));
vi.mock("@/components/bookmarks/rename-bookmark-dialog", () => ({ RenameBookmarkDialog: () => null }));
vi.mock("@/components/confirm-dialog", () => ({ ConfirmDialog: () => null }));

const { BookmarksManager } = await import("./bookmarks-manager");

it("shows the reload sentence in one visible element", async () => {
  const container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  await act(async () => root.render(<BookmarksManager initialBookmarks={[]} initialBarEnabled />));
  await act(async () => void container.querySelector("form")!.dispatchEvent(new FakeEvent("submit")));

  const saying = [container, ...container.all()].filter((el) =>
    el.childNodes.some((n) => n.nodeType === 3 && n.textContent.includes("Reload the page to see it")),
  );
  expect(saying).toHaveLength(1);
  expect(saying[0]!.getAttribute("class")).not.toContain("sr-only");
  await act(async () => root.unmount());
  fakeDocument.body.removeChild(container);
});
