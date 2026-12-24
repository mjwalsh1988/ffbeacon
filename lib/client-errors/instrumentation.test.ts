import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const listeners: Record<string, (event: unknown) => void> = {};
const sendBeacon = vi.fn((_url: string, _blob: Blob) => true);
const fetchSpy = vi.fn(async (_url: string, _init: RequestInit) => new Response(null));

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
    documentElement: { children: [] },
    body: { children: [] },
  });
  vi.stubGlobal("navigator", { sendBeacon });
  vi.stubGlobal("fetch", fetchSpy);
  await import("@/instrumentation-client");
});

afterAll(() => {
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
