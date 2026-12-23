import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  createAdminClient: vi.fn(),
  rpc: vi.fn(),
  from: vi.fn(),
}));

vi.mock("@/lib/beam/enabled", () => ({ isBeamEnabled: async () => false }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: mocks.createClient,
  createAdminClient: mocks.createAdminClient.mockReturnValue({
    rpc: mocks.rpc,
    from: mocks.from,
  }),
}));

import { POST } from "./route";

describe("POST /api/beam/ask with Ask BEAM off", () => {
  it("returns 404 and claims no rate limit slot and writes nothing", async () => {
    const res = await POST(
      new Request("https://example.test/api/beam/ask", {
        method: "POST",
        headers: { "x-requested-with": "ff-beacon" },
        body: JSON.stringify({ question: "Who is the top running back?" }),
      }),
    );

    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ error: "Not found." });
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
