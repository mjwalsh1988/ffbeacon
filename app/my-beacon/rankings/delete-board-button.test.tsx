/** Where focus goes when a deleted board takes its own button off the page. */
import "../../tools/trade-calculator/characterization-dom";
import { active, byRole, click, mount, unmount } from "../../tools/trade-calculator/characterization-harness";
import { act, createElement, useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ refresh: () => {}, ok: true }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => h.refresh() }) }));
vi.mock("./actions", () => ({
  deleteBoard: async () => (h.ok ? { ok: true } : { ok: false, error: "Could not delete the board." }),
}));

import { DeleteBoardButton } from "./delete-board-button";

/** The page: refresh reads the list again, without the deleted board. */
function List() {
  const [boards, setBoards] = useState(["One", "Two"]);
  h.refresh = () => setBoards(["Two"]);
  return createElement(
    "div",
    null,
    createElement("h2", { id: "board-list-heading", tabIndex: -1 }, `${boards.length} boards`),
    boards.map((name) => createElement(DeleteBoardButton, { key: name, boardId: name, boardName: name })),
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  h.ok = true;
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const remove = async () => {
  await click(byRole("button", "Delete board One"));
  await click(byRole("button", "Confirm deleting board One"));
};

it("goes to the list's heading, which already gives the new count", async () => {
  await mount(createElement(List));
  await remove();
  expect(active()?.textContent).toBe("1 boards");
});

it("goes back to the delete button when the delete failed", async () => {
  h.ok = false;
  await mount(createElement(List));
  await remove();
  expect(active()?.getAttribute("aria-label")).toBe("Delete board One");
});

it("goes back to the delete button after Cancel", async () => {
  await mount(createElement(List));
  await click(byRole("button", "Delete board One"));
  await click(byRole("button", "Cancel"));
  await act(async () => void vi.advanceTimersByTime(50));
  expect(active()?.getAttribute("aria-label")).toBe("Delete board One");
});
