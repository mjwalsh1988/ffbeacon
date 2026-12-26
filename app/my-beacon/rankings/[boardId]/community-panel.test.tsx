/** The community switch: saved, refused, and a request that got no reply. */
import "../../../tools/trade-calculator/characterization-dom";
import { active, byRole, click, mount, pageText, unmount } from "../../../tools/trade-calculator/characterization-harness";
import { createElement } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  save: (async () => ({ ok: true })) as () => Promise<{ ok: true } | { ok: false; error: string }>,
}));
vi.mock("../actions", () => ({ saveBoardMeta: () => h.save() }));

import { CommunityPanel } from "./community-panel";

const toggle = () => byRole("switch", "Include in community rankings");

beforeEach(async () => {
  vi.useFakeTimers();
  h.save = async () => ({ ok: true });
  await mount(
    createElement(CommunityPanel, {
      boardId: "b",
      initialOptOut: false,
      playerCount: 60,
      minPlayers: 50,
      hasFormat: true,
      formats: [],
      canSetFormat: false,
    }),
  );
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

it("says a saved choice, and keeps focus on the switch", async () => {
  await click(toggle());
  expect(toggle().getAttribute("aria-checked")).toBe("false");
  expect(byRole("status").textContent).toBe("This board is left out of the community rankings.");
  expect(active()).toBe(toggle());
});

it("goes back and says why when the save is refused", async () => {
  h.save = async () => ({ ok: false, error: "Could not save your changes. Please try again." });
  await click(toggle());
  expect(toggle().getAttribute("aria-checked")).toBe("true");
  expect(byRole("status").textContent).toBe("Could not save your changes. Please try again.");
});

it("goes back, says so and stays on screen when the request gets no reply", async () => {
  h.save = async () => {
    throw new Error("fetch failed");
  };
  await click(toggle());
  expect(toggle().getAttribute("aria-checked")).toBe("true");
  expect(byRole("status").textContent).toBe(
    "We could not confirm that change. Reload this page to see the current setting.",
  );
  expect(pageText()).toContain("Include in community rankings");
});

it("stays focusable while saving, and takes no second press", async () => {
  let calls = 0;
  h.save = () => {
    calls++;
    return new Promise(() => {});
  };
  await click(toggle());
  expect(toggle().getAttribute("aria-disabled")).toBe("true");
  expect(toggle().disabled).toBeFalsy();
  await click(toggle());
  expect(calls).toBe(1);
});
