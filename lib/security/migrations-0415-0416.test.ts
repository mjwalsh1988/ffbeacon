import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MAX_BOARDS_PER_ACCOUNT } from "@/lib/ranking-boards";

const DIR = path.resolve(__dirname, "..", "..", "supabase", "migrations");

/** SQL only, comments removed, whitespace collapsed, lower-cased. */
function sql(name: string): string {
  return readFileSync(path.join(DIR, name), "utf8")
    .split("\n")
    .map((line) => line.replace(/--.*$/, ""))
    .join(" ")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

describe("0415 replace_ranking_board", () => {
  const body = sql("0415_replace_ranking_board.sql");

  it("runs with the caller's rights and is closed to anon", () => {
    expect(body).toContain("security invoker set search_path = ''");
    expect(body).toContain("from public, anon, authenticated");
    expect(body).toContain("to authenticated, service_role");
  });

  it("locks the board before it deletes, and filters both writes", () => {
    expect(body.indexOf("for update")).toBeLessThan(body.indexOf("delete from"));
    expect(body).toContain("where p.board_id = p_board_id");
    expect(body).toContain("where b.id = p_board_id;");
  });
});

describe("0416 board cap", () => {
  const body = sql("0416_ranking_board_account_cap.sql");

  it("holds the app's limit, on inserts, one account at a time", () => {
    expect(body).toContain(`> ${MAX_BOARDS_PER_ACCOUNT} then`);
    expect(body).toContain("after insert on public.user_ranking_boards referencing new table as new_rows");
    expect(body).toContain("pg_advisory_xact_lock");
    expect(body).not.toContain("after update");
  });
});
