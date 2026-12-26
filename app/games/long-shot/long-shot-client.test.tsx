// First: installs the in-memory DOM that react-dom reads when it loads.
import "@/app/tools/trade-calculator/characterization-dom";
import { byRole, click, mount, pageText, queryRole, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PageStateDto } from "@/lib/long-shot/types";

const h = vi.hoisted(() => ({ next: vi.fn() }));
vi.mock("@/lib/long-shot/client", async (original) => ({
  ...(await original<typeof import("@/lib/long-shot/client")>()),
  nextPrompt: h.next,
}));

import { LongShotClient } from "./long-shot-client";

const state = {
  gameDate: "2026-12-01",
  active: { attemptId: "a1", hasPending: true },
  hurryUpToday: null,
  todayCompleted: null,
} as unknown as PageStateDto;

describe("Long Shot resume", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    h.next.mockReset().mockResolvedValue({ ok: false, status: 500, code: "server_error" });
  });
  afterEach(async () => {
    await unmount();
    vi.useRealTimers();
  });

  it("offers another try when the pending prompt does not load", async () => {
    await mount(
      createElement(LongShotClient, {
        initialState: state,
        timerSeconds: 30,
        filmRoomEnabled: false,
        leaderboardsEnabled: false,
        initialBoardView: null,
      }),
    );
    expect(pageText()).toContain("Your prompt did not load.");
    expect(pageText()).toContain("Something went wrong. Your attempt is saved.");
    expect(pageText()).not.toContain("Reload the page");
    await click(byRole("button", "Try again"));
    expect(h.next).toHaveBeenCalledTimes(2);
    expect(queryRole("button", "Try again")).not.toBeNull();
  });
});
