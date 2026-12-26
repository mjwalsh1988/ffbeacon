/**
 * The phone sheet after a failed load (audits 261 and 262): it never says there
 * is nothing saved, and a press asks again while hover and focus do not.
 */
import { fakeDocument, FakeEvent, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BookmarkResult } from "@/lib/bookmarks/types";

const listBookmarks = vi.fn<() => Promise<BookmarkResult>>();
const moveBookmark = vi.fn<() => Promise<BookmarkResult>>();
vi.mock("@/app/actions/bookmarks", () => ({
  listBookmarks: () => listBookmarks(),
  deleteBookmark: vi.fn(),
  moveBookmark: () => moveBookmark(),
  renameBookmark: vi.fn(),
  setBookmarkBarEnabled: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({ default: (p: { children: ReactNode }) => <a href="/x">{p.children}</a> }));
vi.mock("@/components/bookmarks/bookmark-link", () => ({
  BookmarkLink: (p: { children: ReactNode; "data-row-link"?: boolean }) => (
    <a href="/x" data-row-link={p["data-row-link"]}>
      {p.children}
    </a>
  ),
}));
vi.mock("@/components/slide-up-dialog", () => ({
  SlideUpDialog: (p: { open: boolean; children: ReactNode }) => (p.open ? <div>{p.children}</div> : null),
}));
vi.mock("@/components/confirm-dialog", () => ({ ConfirmDialog: () => null }));

const FAILED = { ok: false as const, error: "Your bookmarks could not be loaded. Please try again." };
const LIST = {
  ok: true as const,
  bookmarks: [{ id: "a", path: "/tools/faab", label: "Bids", sortOrder: 0, imageUrl: null }],
  barEnabled: true,
};

let root: ReturnType<typeof createRoot>;
let container: FakeElement;
let store: typeof import("./store");

beforeEach(async () => {
  // The store is module state, so each test takes a fresh copy of it.
  vi.resetModules();
  listBookmarks.mockReset();
  store = await import("./store");
  const { BookmarksLauncher } = await import("./bookmarks-launcher");
  container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  root = createRoot(container as unknown as Element);
  await act(async () =>
    root.render(<BookmarksLauncher initial={{ bookmarks: null, barEnabled: true }} everyWidth />),
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  fakeDocument.body.removeChild(container);
});

const button = (text: string) =>
  container.querySelectorAll("button").find((b) => b.textContent === text)!;
const fire = (el: FakeElement, type: string) =>
  act(async () => void el.dispatchEvent(new FakeEvent(type, { button: 0 })));

describe("after a failed load", () => {
  it("says so, never that nothing is saved, and only a press asks again", async () => {
    listBookmarks.mockResolvedValue(FAILED);
    await fire(button("Bookmarks"), "click");
    expect(container.textContent).toContain(FAILED.error);
    expect(container.textContent).not.toContain("Nothing saved yet");
    expect(listBookmarks).toHaveBeenCalledTimes(1);

    await fire(button("Bookmarks"), "focusin");
    await fire(button("Bookmarks"), "touchstart");
    expect(listBookmarks).toHaveBeenCalledTimes(1);

    listBookmarks.mockResolvedValue(LIST);
    await fire(button("Bookmarks"), "click");
    expect(listBookmarks).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain("Bids");
    expect(container.textContent).not.toContain(FAILED.error);
  });

  it("has a Try again button that loads the list", async () => {
    listBookmarks.mockResolvedValue(FAILED);
    await fire(button("Bookmarks"), "click");
    listBookmarks.mockResolvedValue(LIST);
    await fire(button("Try again"), "click");
    expect(container.textContent).toContain("Bids");
    expect(button("Try again")).toBeUndefined();
    expect(fakeDocument.activeElement).toBe(container.querySelector("[data-row-link]"));
  });
});

describe("a change whose list could not be read back", () => {
  it("makes the change that is known and keeps the bar setting", async () => {
    listBookmarks.mockResolvedValue(LIST);
    await fire(button("Bookmarks"), "click");
    await act(async () =>
      store.publishActionResult({ ok: true, bookmarks: null, barEnabled: null }, () => []),
    );
    expect(store.readSnapshot()).toMatchObject({ bookmarks: [], barEnabled: true, loaded: true });
  });

  it("keeps an incomplete list not loaded through a later move", async () => {
    const two = [LIST.bookmarks[0]!, { ...LIST.bookmarks[0]!, id: "b", path: "/b", sortOrder: 1 }];
    const { useBookmarkActions } = await import("./use-bookmark-actions");
    let move!: ReturnType<typeof useBookmarkActions>["move"];
    function Probe() {
      move = useBookmarkActions(two, true).move;
      return null;
    }
    const probe = createRoot(fakeDocument.createElement("div") as unknown as Element);
    await act(async () => probe.render(<Probe />));
    await act(async () => {
      store.publishBookmarks({ bookmarks: two, barEnabled: true, loaded: true });
      store.publishActionResult({ ok: true, bookmarks: null, barEnabled: true });
    });
    moveBookmark.mockResolvedValue({ ok: true, bookmarks: null, barEnabled: true });
    await act(async () => move(two[1]!, "earlier"));
    expect(store.readSnapshot()).toMatchObject({ loaded: false });
    await act(async () => probe.unmount());
  });

  it("marks the list not loaded when the change cannot be made here", async () => {
    listBookmarks.mockResolvedValue(LIST);
    await fire(button("Bookmarks"), "click");
    await act(async () => store.publishActionResult({ ok: true, bookmarks: null, barEnabled: false }));
    expect(store.readSnapshot()).toMatchObject({ barEnabled: false, loaded: false });
    expect(store.readSnapshot()?.bookmarks).toHaveLength(1);
  });
});
