/** The import panel when the league list does not load. */
import "./characterization-dom";
import {
  active,
  byRole,
  click,
  mount,
  pageText,
  queryRole,
  tick,
  unmount,
} from "./characterization-harness";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SleeperImportPanel } from "./sleeper-import-panel";
import { listImportLeagues } from "./import-actions";

vi.mock("./import-actions", () => ({
  listImportLeagues: vi.fn(),
  listLeagueTrades: vi.fn(),
  importAndAnalyze: vi.fn(),
}));
vi.mock("@/app/actions/sleeper-handle", () => ({
  saveSleeperHandle: vi.fn(),
  clearSleeperHandle: vi.fn(),
}));
vi.mock("@/lib/use-step-scroll", () => ({ useStepScroll: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn(), currentSection: () => "trade" }));
vi.mock("next/navigation", () => {
  const router = { push: vi.fn(), refresh: vi.fn() };
  return { useRouter: () => router };
});

const SENTENCE =
  "Sleeper did not answer, so we could not load those leagues. Try again in a moment.";
const FAILED = { ok: false as const, error: SENTENCE };

describe("Sleeper import panel, failed league list", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("self", globalThis);
    vi.mocked(listImportLeagues).mockReset();
  });
  afterEach(async () => {
    await unmount();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("keeps Try again focused while pending, then says the second failure again", async () => {
    vi.mocked(listImportLeagues).mockResolvedValueOnce(FAILED);
    await mount(
      createElement(SleeperImportPanel, {
        signedIn: true,
        initialUsername: "sleeperfan",
        onBack: () => {},
      }),
    );
    let finish!: (value: typeof FAILED) => void;
    vi.mocked(listImportLeagues).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const button = byRole("button", "Try again");
    await click(button);
    expect(active()).toBe(button);
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(queryRole("alert")).toBeNull();
    await click(button);
    expect(listImportLeagues).toHaveBeenCalledTimes(2);

    finish(FAILED);
    await tick();
    expect(byRole("alert").textContent).toBe(SENTENCE);
    expect(byRole("button", "Try again")).toBe(button);
    expect(button.getAttribute("aria-disabled")).toBeNull();
    expect(pageText()).toContain("Your Sleeper league");
  });
});
