/**
 * A signed-in reader who still holds a guest board is offered it, and nothing
 * is claimed until they press the button (audit 351).
 */
import "../trade-calculator/characterization-dom";
import { active, byRole, click, mount, tick, unmount } from "../trade-calculator/characterization-harness";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RankerApp } from "./ranker-app";
import { claimGuestBoardAction } from "./actions";

vi.mock("./actions", () => ({ claimGuestBoardAction: vi.fn() }));
vi.mock("./wizard", () => ({ Wizard: () => null }));
vi.mock("./runner", () => ({ Runner: () => null }));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

describe("RankerApp with a guest board left in the browser", () => {
  it("claims only when asked, and shows why it could not", async () => {
    vi.mocked(claimGuestBoardAction).mockResolvedValue({ ok: false, error: "No room." });
    await mount(
      createElement(RankerApp, {
        initialPayload: null,
        signedIn: true,
        formats: [],
        sources: [],
        defaultSourceSlug: null,
        defaultFormatSlug: "f",
        limits: {} as never,
        boards: [],
        presetBoardId: null,
        hasGuestBoard: false,
        claim: false,
        guestBoardName: "Sunday board",
        publishedFormatSlugs: [],
      }),
    );
    expect(document.body.textContent).toContain("guest board named Sunday board");
    expect(claimGuestBoardAction).not.toHaveBeenCalled();

    await click(byRole("button", "Keep the board you built as a guest"));
    await tick();

    expect(claimGuestBoardAction).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).toContain("No room.");
  });
});

describe("RankerApp after a claim link's claim failed", () => {
  it("offers the button and keeps focus on it through a retry", async () => {
    vi.mocked(claimGuestBoardAction).mockReset().mockResolvedValue({ ok: false, error: "No room." });
    await mount(
      createElement(RankerApp, {
        initialPayload: null,
        signedIn: true,
        formats: [],
        sources: [],
        defaultSourceSlug: null,
        defaultFormatSlug: "f",
        limits: {} as never,
        boards: [],
        presetBoardId: null,
        hasGuestBoard: false,
        claim: true,
        guestBoardName: "Sunday board",
        publishedFormatSlugs: [],
      }),
    );
    await tick();
    const button = byRole("button", "Keep the board you built as a guest");
    await click(button);
    await tick();
    expect(claimGuestBoardAction).toHaveBeenCalledTimes(2);
    expect(active()).toBe(button);
    expect(document.body.textContent).toContain("No room.");
  });
});
