import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { CLIENT_ERROR_RETENTION_DAYS, pruneClientErrorReports } from "./prune";

const NOW = Date.parse("2026-12-24T12:00:00Z");

function fakeAdmin(result: { error: { message: string } | null; count: number | null }) {
  const lt = vi.fn(async () => result);
  const del = vi.fn(() => ({ lt }));
  const from = vi.fn(() => ({ delete: del }));
  return { admin: { from } as never, from, lt };
}

describe("pruneClientErrorReports", () => {
  it("deletes rows older than 90 days and returns how many", async () => {
    const { admin, from, lt } = fakeAdmin({ error: null, count: 4 });
    expect(await pruneClientErrorReports(admin, NOW)).toBe(4);
    expect(from).toHaveBeenCalledWith("client_error_reports");
    expect(lt).toHaveBeenCalledWith("created_at", "2026-09-25T12:00:00.000Z");
  });

  it("throws when the delete fails", async () => {
    const { admin } = fakeAdmin({ error: { message: "no" }, count: null });
    await expect(pruneClientErrorReports(admin, NOW)).rejects.toThrow("no");
  });

  it("matches what the privacy page promises", () => {
    const page = readFileSync(path.join(process.cwd(), "app/privacy/page.tsx"), "utf8").replace(
      /\s+/g,
      " ",
    );
    expect(page).toContain(`We delete these after ${CLIENT_ERROR_RETENTION_DAYS} days.`);
    expect(page).toContain(`Error reports: ${CLIENT_ERROR_RETENTION_DAYS} days.`);
    expect(page).toContain("salted one-way hash of your IP address");
  });
});
