import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  createAdminClient: vi.fn(),
  sendEmail: vi.fn(),
}));

vi.mock("@/lib/beam/enabled", () => ({ isBeamEnabled: async () => false }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: mocks.createClient,
  createAdminClient: mocks.createAdminClient,
}));
vi.mock("@/lib/email/send", () => ({ sendEmail: mocks.sendEmail }));

import { POST } from "./route";

describe("POST /api/beam/learn with Ask BEAM off", () => {
  it("returns 404, writes no row and sends no email", async () => {
    const res = await POST(
      new Request("https://example.test/api/beam/learn", {
        method: "POST",
        headers: { origin: "https://example.test" },
        body: JSON.stringify({ question: "Teach BEAM this", name: "Reader" }),
      }),
    );

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ ok: false, error: "Not found." });
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });
});
