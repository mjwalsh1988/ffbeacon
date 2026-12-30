/**
 * The seed, the stored row after migration 0436 and the migration's own check
 * must be the same text.
 */

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BRIEF_INSTRUCTIONS_SEED } from "./instructions-seed";

const AFTER_0436 = "1206589d394b54d3476c5de030cb0814";

describe("the editorial instructions seed", () => {
  const sql = readFileSync("supabase/migrations/0436_brief_desk_playoff_instructions.sql", "utf8");

  it("equals the text migration 0436 writes", () => {
    expect(createHash("md5").update(BRIEF_INSTRUCTIONS_SEED).digest("hex")).toBe(AFTER_0436);
    expect(sql).toContain(AFTER_0436);
  });

  it("ships a migration in plain ASCII", () => {
    expect([...sql].filter((c) => c.charCodeAt(0) > 127)).toEqual([]);
  });
});
