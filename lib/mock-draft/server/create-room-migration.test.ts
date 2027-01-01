/** What the newest migration says about making a room in the database: one save, or none. */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const dir = path.join(process.cwd(), "supabase", "migrations");
const START = /create (?:or replace )?function public\.mock_draft_create_room\(/;
const sql =
  readdirSync(dir)
    .filter((file) => file.endsWith(".sql"))
    .sort()
    .map((file) => readFileSync(path.join(dir, file), "utf8").replace(/\r\n/g, "\n"))
    .filter((text) => START.test(text))
    .at(-1) ?? "";
const body = sql.slice(sql.search(START), sql.indexOf("\n$$;"));
const code = readFileSync(path.join(__dirname, "create-room.ts"), "utf8");

describe("mock_draft_create_room", () => {
  it("writes the room and its teams, and hides no error that would undo both", () => {
    const room = body.indexOf("insert into public.mock_draft_rooms");
    expect(room).toBeGreaterThan(-1);
    expect(body.indexOf("insert into public.mock_draft_seats")).toBeGreaterThan(room);
    expect(body).not.toMatch(/\bexception\s+when\b/);
  });

  it("counts the open rooms under a lock on the owner, before it writes", () => {
    const lock = body.indexOf("pg_advisory_xact_lock");
    const count = body.indexOf(">= p_max_open");
    expect(lock).toBeGreaterThan(-1);
    expect(count).toBeGreaterThan(lock);
    expect(body.indexOf("insert into")).toBeGreaterThan(count);
  });

  it("is for the server alone", () => {
    const named = "public.mock_draft_create_room(uuid, text, jsonb, text[], integer)";
    expect(body).toContain("security definer\nset search_path = ''");
    expect(sql).toContain(`revoke all on function ${named}\n  from public, anon, authenticated;`);
    expect(sql).toContain(`grant execute on function ${named}\n  to service_role;`);
  });

  it("is the only way the site makes a room", () => {
    expect(code).toContain('"mock_draft_create_room"');
    expect(code).not.toMatch(/\.(insert|delete)\(/);
  });
});
