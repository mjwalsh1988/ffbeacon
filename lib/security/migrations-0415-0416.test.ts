import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_MEMBERSHIP_SETTINGS } from "@/lib/membership/default-settings";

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

  it("holds a cap, on inserts, one account at a time", () => {
    expect(body).toContain("> 50 then");
    expect(body).toContain("after insert on public.user_ranking_boards referencing new table as new_rows");
    expect(body).toContain("pg_advisory_xact_lock");
    expect(body).not.toContain("after update");
  });
});

describe("0419 membership board limit", () => {
  const body = sql("0419_ranking_board_membership_limit.sql");

  it("lets only the service role create a board, under the lock, before it counts", () => {
    const signature = "public.create_ranking_board(uuid, integer, text, text, boolean, uuid, text, uuid[], uuid)";
    expect(body).toContain(`revoke all on function ${signature} from public, anon, authenticated;`);
    expect(body).toContain(`grant execute on function ${signature} to service_role;`);
    expect(body).toContain("security invoker set search_path = ''");
    const lock = body.indexOf("pg_advisory_xact_lock");
    const count = body.indexOf(">= p_limit then");
    expect(lock).toBeGreaterThan(-1);
    expect(lock).toBeLessThan(count);
    expect(count).toBeLessThan(body.indexOf("insert into public.user_ranking_boards"));
    expect(body).toContain("r.suspended_at is not null");
  });

  it("returns the caller's board for a repeated request key, under the lock and before the count", () => {
    expect(body).toContain("on public.user_ranking_boards (user_id, request_key) where request_key is not null");
    const repeat = body.indexOf("where b.user_id = p_user_id and b.request_key = p_request_key");
    expect(body.indexOf("pg_advisory_xact_lock")).toBeLessThan(repeat);
    expect(repeat).toBeLessThan(body.indexOf(">= p_limit then"));
  });

  it("replaces the 0416 cap with the member limit from the settings, and the same default", () => {
    expect(body).toContain("'{rankingboards,memberlimit}'");
    expect(body).toContain(`coalesce(v_ceiling, ${DEFAULT_MEMBERSHIP_SETTINGS.rankingBoards.memberLimit})`);
    expect(body).toContain("> v_ceiling then");
    expect(body).toContain("drop trigger if exists trg_user_ranking_boards_cap");
    expect(body).toContain(
      "revoke all on function public.user_ranking_boards_enforce_cap() from public, anon, authenticated;",
    );
  });
});

describe("0420 boards are created by the server only", () => {
  it("takes only the insert grant away", () => {
    expect(sql("0420_ranking_boards_created_by_server_only.sql").trim()).toBe(
      "revoke insert on public.user_ranking_boards from public, anon, authenticated;",
    );
  });
});
