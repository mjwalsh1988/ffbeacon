import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const listeners: Record<string, (event: unknown) => void> = {};
const sendBeacon = vi.fn((_url: string, _blob: Blob) => true);
const fetchSpy = vi.fn(async (_url: string, _init: RequestInit) => new Response(null));

/** What the page-change observer hands back when asked for its waiting records. */
const waiting: { records: unknown[] } = { records: [] };
const observed: unknown[] = [];
const disconnect = vi.fn();
class FakeObserver {
  observe(target: unknown, options: unknown) {
    observed.push(target, options);
  }
  disconnect = disconnect;
  takeRecords() {
    return waiting.records.splice(0);
  }
}

beforeAll(async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubGlobal("window", {
    location: { pathname: "/a", origin: "https://ffbeacon.com" },
    innerWidth: 390,
    addEventListener: (type: string, listener: (event: unknown) => void) => {
      listeners[type] = listener;
    },
  });
  vi.stubGlobal("document", {
    querySelectorAll: () => [],
    styleSheets: [],
    scripts: [],
    documentElement: { children: [], getAttribute: () => "font-a translated-ltr" },
    body: { children: [] },
  });
  vi.stubGlobal("MutationObserver", FakeObserver);
  vi.stubGlobal("performance", { now: () => 100 });
  vi.useFakeTimers();
  vi.stubGlobal("navigator", { sendBeacon });
  vi.stubGlobal("fetch", fetchSpy);
  await import("@/instrumentation-client");
});

afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

beforeEach(() => {
  sendBeacon.mockClear();
  fetchSpy.mockClear();
});

describe("instrumentation-client", () => {
  it("sends an uncaught error with sendBeacon", async () => {
    listeners.error({ message: "one", error: new Error("one") });
    expect(sendBeacon.mock.calls[0][0]).toBe("/api/client-errors");
    expect(JSON.parse(await sendBeacon.mock.calls[0][1].text())).toMatchObject({
      kind: "error",
      message: "one",
      path: "/a",
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("falls back to fetch when the beacon is refused", () => {
    sendBeacon.mockReturnValueOnce(false);
    listeners.unhandledrejection({ reason: "two" });
    expect(fetchSpy.mock.calls[0][0]).toBe("/api/client-errors");
    expect(fetchSpy.mock.calls[0][1]).toMatchObject({ method: "POST", keepalive: true });
    expect(String(fetchSpy.mock.calls[0][1].body)).toContain('"kind":"rejection"');
  });

  it("watches the whole page for added and removed elements", () => {
    expect(observed[1]).toEqual({ childList: true, subtree: true });
  });

  it("sends the part of the page rebuilt in the commit that reported a hydration error", async () => {
    const target = { nodeType: 1, tagName: "MAIN", className: "", children: [], parentElement: null };
    const node = (tagName: string) => ({ nodeType: 1, tagName, className: "", children: [] });
    waiting.records = [{ target, removedNodes: [node("P")], addedNodes: [node("SPAN")] }];
    listeners.error({ message: "Minified React error #418", error: new Error("x") });
    expect(JSON.parse(await sendBeacon.mock.calls[0][1].text())).toMatchObject({
      translated: true,
      rebuilt: {
        where: ["main"],
        server: ["p"],
        browser: ["span"],
        difference: { path: [], server: "p", browser: "span" },
      },
    });
    expect(waiting.records).toHaveLength(0);
  });

  it("still names the rebuilt part for a late error, and stops after two minutes", async () => {
    // A fresh page load: the reporter sends only a few reports per load.
    // Drop the first load's timer, so only this one can disconnect.
    vi.clearAllTimers();
    vi.resetModules();
    await import("@/instrumentation-client");
    const records = () => [
      {
        target: { nodeType: 1, tagName: "MAIN", className: "", children: [], parentElement: null },
        removedNodes: [{ nodeType: 1, tagName: "P", className: "", children: [] }],
        addedNodes: [],
      },
    ];
    const sent = async (note: string) => {
      // Its own message each time, so the reporter does not drop it as a repeat.
      listeners.error({ message: `Minified React error #418 ${note}`, error: new Error(note) });
      return JSON.parse(await sendBeacon.mock.calls.at(-1)![1].text());
    };
    vi.advanceTimersByTime(44_000);
    waiting.records = records();
    expect((await sent("at 44 seconds")).rebuilt).toMatchObject({ where: ["main"], server: ["p"] });
    disconnect.mockClear();
    vi.advanceTimersByTime(75_999);
    expect(disconnect).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(disconnect).toHaveBeenCalledTimes(1);
    waiting.records = records();
    expect((await sent("at 120 seconds")).rebuilt).toBeNull();
    waiting.records = [];
  });

  it("never throws out of a listener", () => {
    const hostile = Object.defineProperty({}, "error", {
      get: () => {
        throw new Error("nope");
      },
    });
    const rejected = Object.defineProperty({}, "reason", {
      get: () => {
        throw new Error("nope");
      },
    });
    expect(() => listeners.error(hostile)).not.toThrow();
    expect(() => listeners.unhandledrejection(rejected)).not.toThrow();
    expect(sendBeacon).not.toHaveBeenCalled();
  });
});
