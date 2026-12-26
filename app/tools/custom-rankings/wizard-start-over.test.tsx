/**
 * The setup screen when the board's open run could not be saved (audit 348).
 */
import "../trade-calculator/characterization-dom";
import {
  active,
  byRole,
  click,
  mount,
  tick,
  unmount,
} from "../trade-calculator/characterization-harness";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Wizard } from "./wizard";
import { startRunAction } from "./actions";

vi.mock("./actions", () => ({ startRunAction: vi.fn() }));
vi.mock("@/components/position-chip", () => ({ PositionChip: () => null }));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

describe("Wizard", () => {
  it("offers to start over without saving the earlier run", async () => {
    vi.mocked(startRunAction).mockResolvedValue({ ok: false, error: "Could not save.", canDiscard: true });
    await mount(
      createElement(Wizard, {
        signedIn: true,
        formats: [],
        sources: [],
        defaultSourceSlug: null,
        defaultFormatSlug: "f",
        limits: {
          defaultDepthMulti: 100,
          defaultDepthSingle: 24,
          maxDepth: 300,
          capMulti: 25,
          capSingle: 12,
          retentionHours: 48,
        },
        boards: [],
        presetBoardId: null,
        hasGuestBoard: false,
        onStarted: () => {},
      }),
    );
    for (let i = 0; i < 3; i += 1) await click(byRole("button", "Next"));
    await click(byRole("button", "Start ranking"));
    await tick();
    await click(byRole("button", "Start over without saving the earlier run"));
    await tick();
    expect(vi.mocked(startRunAction).mock.calls[1][0]).toMatchObject({ discardUnsaved: true });
  });

  it("keeps the setup and says so when the start cannot reach the server", async () => {
    vi.mocked(startRunAction).mockReset().mockRejectedValue(new TypeError("Failed to fetch"));
    await mount(
      createElement(Wizard, {
        signedIn: true,
        formats: [],
        sources: [],
        defaultSourceSlug: null,
        defaultFormatSlug: "f",
        limits: {
          defaultDepthMulti: 100,
          defaultDepthSingle: 24,
          maxDepth: 300,
          capMulti: 25,
          capSingle: 12,
          retentionHours: 48,
        },
        boards: [],
        presetBoardId: null,
        hasGuestBoard: false,
        onStarted: () => {},
      }),
    );
    for (let i = 0; i < 2; i += 1) await click(byRole("button", "Next"));
    // A choice that is not the default, so a reset would show.
    await click(byRole("radio", "Top 48"));
    await click(byRole("button", "Next"));
    const button = byRole("button", "Start ranking");
    await click(button);
    await tick();
    expect(byRole("alert").textContent).toBe(
      "The page did not hear back, so ranking has not opened. Your choices are still here. Try again. If you change them first, look in My Rankings for a board that was already made.",
    );
    expect(document.body.textContent).toContain("Ready to build");
    expect(active()).toBe(button);
    await click(button);
    await tick();
    expect(startRunAction).toHaveBeenCalledTimes(2);
    const [first, second] = vi.mocked(startRunAction).mock.calls.map((c) => c[0]);
    expect(first).toMatchObject({ mode: "new", depth: 48 });
    expect(second).toEqual(first);
    expect(first.requestKey).toMatch(/^[0-9a-f-]{36}$/);

    // A changed choice is a different board, so it gets its own key.
    await click(byRole("button", "Back"));
    await click(byRole("radio", "Top 150"));
    await click(byRole("button", "Next"));
    await click(byRole("button", "Start ranking"));
    await tick();
    const third = vi.mocked(startRunAction).mock.calls[2][0];
    expect(third.depth).toBe(150);
    expect(third.requestKey).not.toBe(first.requestKey);
  });
});

describe("Wizard, a guest whose start was not heard back from", () => {
  it("is not sent to My Rankings, which a guest does not have", async () => {
    vi.mocked(startRunAction).mockReset().mockRejectedValue(new TypeError("Failed to fetch"));
    await mount(
      createElement(Wizard, {
        signedIn: false,
        formats: [],
        sources: [],
        defaultSourceSlug: null,
        defaultFormatSlug: "f",
        limits: {
          defaultDepthMulti: 100,
          defaultDepthSingle: 24,
          maxDepth: 300,
          capMulti: 25,
          capSingle: 12,
          retentionHours: 48,
        },
        boards: [],
        presetBoardId: null,
        hasGuestBoard: false,
        onStarted: () => {},
      }),
    );
    for (let i = 0; i < 3; i += 1) await click(byRole("button", "Next"));
    await click(byRole("button", "Start ranking"));
    await tick();
    expect(byRole("alert").textContent).toBe(
      "The page did not hear back, so ranking has not opened. Your choices are still here. Try again.",
    );
  });
});
