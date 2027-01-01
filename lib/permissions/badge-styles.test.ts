import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BADGE_STYLES } from "./badge-styles";

describe("badge styles", () => {
  it("matches the badge_style check constraint in migration 0454", () => {
    const sql = readFileSync(
      join(process.cwd(), "supabase/migrations/0454_roles_and_permissions.sql"),
      "utf8",
    );
    const list = /badge_style in \(([^)]*)\)/.exec(sql)?.[1] ?? "";
    const allowed = [...list.matchAll(/'([a-z_]+)'/g)].map((match) => match[1]);
    expect(allowed).toEqual([...BADGE_STYLES]);
  });
});
