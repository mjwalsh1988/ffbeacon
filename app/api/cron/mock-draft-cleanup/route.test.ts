import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  secretOk: true,
  settings: { ok: true, settings: { marker: "stored" } } as unknown,
  cleanup: vi.fn(),
  names: [] as string[],
  options: undefined as unknown,
}));

vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({ admin: true }) }));
vi.mock("@/lib/cron-auth", () => ({
  verifyCronRequest: () => (h.secretOk ? { ok: true } : { ok: false, status: 401, error: "Unauthorized" }),
}));
vi.mock("@/lib/cron-runs", () => ({
  recordCronRun: async (_admin: unknown, name: string, job: () => Promise<unknown>, options?: unknown) => {
    h.names.push(name);
    h.options = options;
    return job();
  },
}));
vi.mock("@/lib/mock-draft/settings-store", () => ({ readMockDraftSettingsForEdit: async () => h.settings }));
vi.mock("@/lib/mock-draft/server/cleanup", () => ({ runMockDraftCleanup: h.cleanup }));

import { GET } from "./route";

const call = () => GET(new Request("https://ffbeacon.com/api/cron/mock-draft-cleanup"));

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.secretOk = true;
  h.settings = { ok: true, settings: { marker: "stored" } };
  h.names = [];
  h.options = undefined;
  h.cleanup.mockReset().mockResolvedValue({ roomsRemoved: 2, failedSteps: [] });
});

describe("mock draft cleanup route", () => {
  it("refuses a bad or missing secret and does nothing", async () => {
    h.secretOk = false;
    expect((await call()).status).toBe(401);
    expect(h.cleanup).not.toHaveBeenCalled();
    expect(h.names).toEqual([]);
  });

  it("runs with the stored settings and records the counts", async () => {
    expect(await (await call()).json()).toMatchObject({ roomsRemoved: 2 });
    expect(h.cleanup).toHaveBeenCalledWith({ admin: true }, { marker: "stored" });
    expect(h.names).toEqual(["mock-draft-cleanup"]);
  });

  it("records a run that overstays as failed before the platform kills it", async () => {
    await call();
    expect(h.options).toEqual({ timeoutMs: 285_000 });
  });

  it("deletes nothing when a stored setting could not be used", async () => {
    h.settings = { ok: true, invalid: true, settings: { marker: "defaults" } };
    const response = await call();
    expect(response.status).toBe(500);
    expect((await response.json()).error).toContain("could not be used");
    expect(h.cleanup).not.toHaveBeenCalled();
  });

  it("runs when a stored key is only missing", async () => {
    h.settings = { ok: true, invalid: false, settings: { marker: "stored" } };
    expect((await call()).status).toBe(200);
    expect(h.cleanup).toHaveBeenCalledTimes(1);
  });

  it("deletes nothing when the settings cannot be read", async () => {
    h.settings = { ok: false };
    expect((await call()).status).toBe(500);
    expect(h.cleanup).not.toHaveBeenCalled();
  });
});
