/** The removal read, and what the newest migrations say about removals in the database. */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isRemovedFromRoom } from "./removals";
import { MEMBER, ROOM_ID, roomDatabase, WATCHER } from "./test-client";

describe("isRemovedFromRoom", () => {
  it("goes by the person and the room together, and throws when it cannot tell", async () => {
    const db = roomDatabase();
    db.tables.mock_draft_removals = [{ room_id: ROOM_ID, member_id: MEMBER }];
    expect(await isRemovedFromRoom(db.client, ROOM_ID, MEMBER)).toBe(true);
    expect(await isRemovedFromRoom(db.client, ROOM_ID, WATCHER)).toBe(false);
    expect(await isRemovedFromRoom(db.client, "another-room", MEMBER)).toBe(false);
    db.broken.add("mock_draft_removals");
    await expect(isRemovedFromRoom(db.client, ROOM_ID, MEMBER)).rejects.toThrow("removal read failed");
  });
});

describe("the database", () => {
  const dir = path.join(process.cwd(), "supabase", "migrations");
  const files = readdirSync(dir)
    .filter((file) => file.endsWith(".sql"))
    .sort()
    .map((file) => readFileSync(path.join(dir, file), "utf8").replace(/\r\n/g, "\n"));

  /** The body in the last migration that defines the function, which is the one that runs. */
  const body = (name: string) => {
    const start = new RegExp(`create (?:or replace )?function public\\.${name}\\(`);
    const sql = files.filter((text) => start.test(text)).at(-1)!;
    const from = sql.search(start);
    return sql.slice(from, sql.indexOf("\n$$;", from));
  };

  // A later migration that starts from an old copy of one of these would let people back in.
  it.each(["mock_draft_claim_seat", "mock_draft_post_message", "mock_draft_heartbeat", "mock_draft_topic_open"])(
    "%s still refuses a removed person",
    (name) => {
      expect(body(name)).toContain("public.mock_draft_int_is_removed(");
    },
  );

  it("keeps a person out when the owner opens their team, and not when they leave", () => {
    const vacate = body("mock_draft_vacate_seat");
    const write = vacate.indexOf("insert into public.mock_draft_removals");
    expect(write).toBeGreaterThan(-1);
    expect(vacate.slice(0, write)).toContain("if p_action = 'open' and v_member_id is distinct from p_actor_id then");
    // After every refusal, so a refused change removes nobody.
    expect(vacate.indexOf("return public.mock_draft_int_result(p_room_id, v_refusal)")).toBeLessThan(write);
  });

  it("removes only the person the owner saw", () => {
    const vacate = body("mock_draft_vacate_seat");
    expect(vacate).toContain("p_expected_member_id uuid default null");
    expect(vacate).toContain("if p_action = 'open' and p_expected_member_id is null then\n    raise exception");
    const moved = vacate.indexOf(
      "when p_action = 'open' and v_member_id is distinct from p_expected_member_id then 'seat_moved'",
    );
    expect(moved).toBeGreaterThan(vacate.indexOf("then 'seat_empty'"));
    expect(moved).toBeLessThan(vacate.indexOf("insert into public.mock_draft_removals"));
  });

  it("leaves no older form of the function that could be called without that person", () => {
    const sql = files.join("\n");
    const old = "public.mock_draft_vacate_seat(uuid, integer, text, uuid, text);";
    expect(sql).toContain(`drop function ${old}`);
    const granted = "public.mock_draft_vacate_seat(uuid, integer, text, uuid, text, uuid)";
    expect(sql).toContain(`revoke all on function ${granted}\n  from public, anon, authenticated;`);
    expect(sql).toContain(`grant execute on function ${granted}\n  to service_role;`);
  });

  it("deletes a removal with its room and with the account it names, and shows it to no browser", () => {
    const sql = files.find((text) => text.includes("create table if not exists public.mock_draft_removals"))!;
    expect(sql).toContain("references public.mock_draft_rooms(id) on delete cascade");
    expect(sql).toContain("member_id uuid not null references auth.users(id) on delete cascade");
    // Who did it is in the record of changes, so it is not kept here as well.
    expect(files.join("\n")).toContain("alter table public.mock_draft_removals drop column removed_by;");
    expect(body("mock_draft_vacate_seat")).not.toContain("removed_by");
    expect(sql).toContain("alter table public.mock_draft_removals enable row level security");
    expect(sql).toContain("revoke all on table public.mock_draft_removals from public, anon, authenticated");
    expect(files.join("\n").match(/create policy \S+ on public\.mock_draft_removals/g)).toEqual([
      "create policy mock_draft_removals_service_role_all on public.mock_draft_removals",
    ]);
  });
});
