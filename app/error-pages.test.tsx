import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Run effects as the page is called: there is no DOM here to mount into.
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useEffect: (effect: () => void) => effect(),
}));

import AppError from "./error";
import LongShotError from "./games/long-shot/error";
import SignalScoutError from "./games/signal-scout/error";
import WouldYouRatherError from "./games/would-you-rather/error";
import GlobalError from "./global-error";

const report = vi.fn();

beforeEach(() => {
  report.mockClear();
  vi.stubGlobal("reportError", report);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const pages = {
  "app/error.tsx": AppError,
  "app/global-error.tsx": GlobalError,
  "long-shot": LongShotError,
  "signal-scout": SignalScoutError,
  "would-you-rather": WouldYouRatherError,
};

describe("error pages", () => {
  it.each(Object.entries(pages))("%s reports the error it caught", (_name, Page) => {
    const error = new Error("boom");
    Page({ error, reset: () => {} });
    expect(report).toHaveBeenCalledWith(error);
  });

  it("copes with a browser that has no reportError", () => {
    vi.stubGlobal("reportError", undefined);
    expect(() => AppError({ error: new Error("boom"), reset: () => {} })).not.toThrow();
  });
});
