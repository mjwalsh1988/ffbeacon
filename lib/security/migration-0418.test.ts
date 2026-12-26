import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** SQL only, comments removed, whitespace collapsed, lower-cased. */
const body = readFileSync(
  path.resolve(__dirname, "..", "..", "supabase", "migrations", "0418_account_deletions.sql"),
  "utf8",
)
  .split("\n")
  .map((line) => line.replace(/--.*$/, ""))
  .join(" ")
  .replace(/\s+/g, " ")
  .toLowerCase();

describe("0418 account_deletions", () => {
  it("is closed to every role but the service role", () => {
    expect(body).toContain("alter table public.account_deletions enable row level security");
    expect(body).toContain(
      "revoke all on table public.account_deletions from public, anon, authenticated",
    );
    expect(body.match(/create policy/g)).toHaveLength(1);
    expect(body).toContain("for all to service_role using (true) with check (true)");
  });

  it("holds no email address and no name", () => {
    const columns = body.slice(body.indexOf("create table"), body.indexOf("create index"));
    expect(columns).not.toMatch(/email|name/);
  });

  it("refuses a token whose account is gone, and keeps the grants it had", () => {
    expect(body).toContain("from auth.users where id = (select auth.uid())");
    expect(body).toContain("and suspended_at is not null");
    expect(body).toContain(
      "revoke execute on function public.account_is_active() from public, anon, authenticated",
    );
    expect(body).toContain(
      "grant execute on function public.account_is_active() to authenticated, service_role",
    );
  });
});
