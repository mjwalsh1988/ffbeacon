import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const clear = vi.hoisted(() => vi.fn());
vi.mock("@/lib/beacon-brief/article-cache", () => ({ clearBriefArticleCache: clear }));

import * as route from "./route";

const post = (authorization?: string) =>
  route.POST(
    new Request("https://ffbeacon.com/api/admin/brief-cache", {
      method: "POST",
      headers: authorization ? { authorization } : {},
    }),
  );

beforeEach(() => {
  clear.mockClear();
  vi.stubEnv("CRON_SECRET", "right");
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/admin/brief-cache", () => {
  it.each([
    ["no secret", undefined],
    ["a wrong secret", "Bearer wrong"],
  ])("refuses %s", async (_name, header) => {
    expect((await post(header)).status).toBe(401);
    expect(clear).not.toHaveBeenCalled();
  });

  it("clears with the right secret", async () => {
    expect((await post("Bearer right")).status).toBe(200);
    expect(clear).toHaveBeenCalledTimes(1);
  });

  it("answers no other method", () => {
    expect(Object.keys(route)).not.toContain("GET");
  });
});
