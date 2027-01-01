import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isPermissionKey, PERMISSIONS } from "./keys";

const migration = readFileSync(
  path.join(
    process.cwd(),
    "supabase/migrations/0454_roles_and_permissions.sql",
  ),
  "utf8",
);

describe("permission keys", () => {
  it("are lowercase dotted names", () => {
    for (const { key } of PERMISSIONS) {
      expect(key).toMatch(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/);
      expect(key.length).toBeLessThanOrEqual(64);
    }
  });

  it("are unique", () => {
    const keys = PERMISSIONS.map((p) => p.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("all have a description and a group", () => {
    for (const { description, group } of PERMISSIONS) {
      expect(description.trim()).not.toBe("");
      expect(group.trim()).not.toBe("");
    }
  });

  it("include every key the migration seeds", () => {
    const seeded = [
      ...migration.matchAll(/\('(?:admin|staff)', '([^']+)'\)/g),
    ].map((m) => m[1]);
    expect(seeded.length).toBeGreaterThan(0);
    for (const key of seeded) expect(isPermissionKey(key)).toBe(true);
  });

  it("reject anything not in the list", () => {
    expect(isPermissionKey("mock_draft.delete_everything")).toBe(false);
    expect(isPermissionKey(undefined)).toBe(false);
  });
});
