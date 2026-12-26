import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ headers: {} as Record<string, string>, cookie: undefined as string | undefined }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(h.headers),
  cookies: async () => ({
    get: (name: string) => (name === "ffb-analytics" && h.cookie ? { value: h.cookie } : undefined),
  }),
}));

import { readAnalyticsState } from "./analytics-consent-server";

const US = { "x-vercel-ip-country": "US" };
const DE = { "x-vercel-ip-country": "DE" };

beforeEach(() => {
  h.headers = {};
  h.cookie = undefined;
});

describe("readAnalyticsState", () => {
  it.each([
    ["the United States", US, true],
    ["Germany", DE, false],
    ["no country", {}, false],
    ["Global Privacy Control", { ...US, "sec-gpc": "1" }, false],
  ])("starts by the request: %s", async (_, headers, on) => {
    h.headers = headers;
    expect(await readAnalyticsState()).toEqual({ startsOn: on, on });
  });

  it("applies a saved choice over the start, and keeps the start as it was", async () => {
    h.headers = { ...DE, "sec-gpc": "1" };
    h.cookie = "on";
    expect(await readAnalyticsState()).toEqual({ startsOn: false, on: true });
    h.headers = US;
    h.cookie = "off";
    expect(await readAnalyticsState()).toEqual({ startsOn: true, on: false });
  });

  it("ignores a value it did not write", async () => {
    h.headers = US;
    h.cookie = "maybe";
    expect(await readAnalyticsState()).toEqual({ startsOn: true, on: true });
  });
});
