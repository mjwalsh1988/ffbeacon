import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Migration 0421 takes metadata away from visitors on the two value tables. Every
 * other column has to stay granted, and nothing that reads with a visitor's
 * access may ask for metadata or "*".
 */

const ROOT = process.cwd();
const read = (path: string) => readFileSync(join(ROOT, path), "utf8").replace(/\r\n/g, "\n");
const sql = read("supabase/migrations/0421_value_tables_public_columns.sql");
const types = read("lib/database.types.ts");

const TABLES = ["player_value_history", "draft_pick_values"] as const;

/** The only readers of metadata on these tables, both on the service role. */
const SERVICE_ROLE_METADATA_READERS = [
  "app/admin/beacon/rankings/page.tsx",
  "lib/calculate-beacon-values.ts",
];

function rowColumns(table: string): string[] {
  const start = types.indexOf(`      ${table}: {\n        Row: {\n`);
  const body = types.slice(types.indexOf("Row: {\n", start) + 7, types.indexOf("Insert: {", start));
  return [...body.matchAll(/^\s+([a-z_0-9]+):/gm)].map((m) => m[1]);
}

/** Grants from 0421 and every later migration, so a new column granted in its
 * own migration passes. */
function grantedColumns(table: string): string[] {
  const grant = new RegExp(`grant select \\(([^)]*)\\) on public\\.${table} to anon, authenticated;`, "g");
  const columns = readdirSync(join(ROOT, "supabase/migrations"))
    .filter((name) => name.endsWith(".sql") && Number(name.slice(0, 4)) >= 421)
    .flatMap((name) => [...read(`supabase/migrations/${name}`).matchAll(grant)])
    .flatMap((match) => match[1].split(","))
    .map((column) => column.trim())
    .filter(Boolean);
  return [...new Set(columns)];
}

function sources(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\./.test(entry.name) ? [path] : [];
  });
}

describe("migration 0421", () => {
  it.each(TABLES)("grants visitors every column of %s except metadata", (table) => {
    const columns = rowColumns(table);
    expect(columns).toContain("metadata");
    expect(grantedColumns(table).sort()).toEqual(columns.filter((c) => c !== "metadata").sort());
    expect(sql).toContain(`revoke select on public.${table} from public, anon, authenticated;`);
  });

  it("finds no other reader that asks these tables for metadata or every column", () => {
    const offenders = new Set<string>();
    for (const file of ["app", "lib", "components"].flatMap(sources)) {
      const code = read(file);
      for (const found of code.matchAll(/\.from\("(?:player_value_history|draft_pick_values)"\)\s*\.select\(\s*(["'`])([\s\S]*?)\1/g)) {
        if (/\*|\bmetadata\b/.test(found[2])) offenders.add(relative(".", file).replace(/\\/g, "/"));
      }
    }
    expect([...offenders].sort()).toEqual(SERVICE_ROLE_METADATA_READERS);
  });
});
