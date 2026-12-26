import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Run effects as the page is called: there is no DOM here to mount into.
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useEffect: (effect: () => void) => effect(),
  startTransition: (work: () => void) => work(),
}));
const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

import AppError from "./error";
import LongShotError from "./games/long-shot/error";
import SignalScoutError from "./games/signal-scout/error";
import WouldYouRatherError from "./games/would-you-rather/error";
import GlobalError from "./global-error";

const report = vi.fn();

type Node = { type?: unknown; props?: { children?: unknown; onClick?: () => void } };

/** The onClick of the page's first button, read from the elements it returned. */
function press(node: unknown): boolean {
  if (Array.isArray(node)) return node.some(press);
  if (!node || typeof node !== "object") return false;
  const { type, props } = node as Node;
  if (type === "button") {
    props?.onClick?.();
    return true;
  }
  return press(props?.children);
}

beforeEach(() => {
  refresh.mockClear();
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

  it.each(Object.entries(pages).filter(([name]) => name !== "app/global-error.tsx"))(
    "%s asks the server for the page again on retry",
    (_name, Page) => {
      const reset = vi.fn();
      expect(press(Page({ error: new Error("boom"), reset }))).toBe(true);
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(reset).toHaveBeenCalledTimes(1);
    },
  );

  it("global-error loads the document again on retry", () => {
    const reload = vi.fn();
    vi.stubGlobal("window", { location: { reload } });
    expect(press(GlobalError({ error: new Error("boom") }))).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("copes with a browser that has no reportError", () => {
    vi.stubGlobal("reportError", undefined);
    expect(() => AppError({ error: new Error("boom"), reset: () => {} })).not.toThrow();
  });
});
