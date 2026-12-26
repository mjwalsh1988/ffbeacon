/**
 * The setup screen when the board's open run could not be saved (audit 348).
 */
import "../trade-calculator/characterization-dom";
import {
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
});
