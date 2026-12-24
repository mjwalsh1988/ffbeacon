/** The 30 day rule as shown, and that the database enforces the same one. */

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  changeOpensAt,
  confirmChangeCopy,
  disconnectCopy,
  limitSentence,
  savedMessage,
} from "@/components/sleeper-handle/save-rules-copy";
import { fakeDb } from "@/lib/membership/test-db";
import { loadSleeperSaveLimit, nextChangeAt, SLEEPER_CHANGE_DAYS } from "./limit";

const h = vi.hoisted(() => ({
  db: null as unknown as ReturnType<typeof import("@/lib/membership/test-db").fakeDb>,
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => h.db.client }));

const DAY = 86_400_000;
const NOW = new Date("2026-12-23T12:00:00Z");
const migrations = path.resolve(__dirname, "../../supabase/migrations");
const sql = readFileSync(path.join(migrations, "0404_sleeper_account_limits.sql"), "utf8");
/** The newest migration that defines the function is the one that runs. */
const saveSql = readdirSync(migrations)
  .filter((name) => name.endsWith(".sql"))
  .sort()
  .map((name) => readFileSync(path.join(migrations, name), "utf8"))
  .filter((text) => text.includes("function public.save_sleeper_account("))
  .findLast((text) => /create or replace function public\.save_sleeper_account\(/.test(text))!;

beforeEach(() => {
  h.db = fakeDb({});
});

describe("the 30 days", () => {
  it("opens the next change exactly 30 days after the last one", () => {
    const changed = NOW.toISOString();
    expect(nextChangeAt(null, NOW)).toBeNull();
    expect(nextChangeAt(changed, NOW)).toBe("2027-01-22T12:00:00.000Z");
    expect(nextChangeAt(changed, new Date(NOW.getTime() + 30 * DAY - 1))).not.toBeNull();
    expect(nextChangeAt(changed, new Date(NOW.getTime() + 30 * DAY))).toBeNull();
  });

  it("is the number the database function uses", () => {
    expect(saveSql).toContain(`v_window constant interval := interval '${SLEEPER_CHANGE_DAYS} days';`);
  });

  it("keeps the limit out of reach of the person it is about", () => {
    for (const table of ["sleeper_account_limits", "sleeper_account_resets"]) {
      expect(sql).toContain(`alter table public.${table} enable row level security;`);
      expect(sql).toContain(`revoke all on table public.${table} from anon, authenticated;`);
    }
    expect(sql).not.toMatch(/for \w+ to (anon|authenticated)/);
  });
});

describe("loadSleeperSaveLimit", () => {
  it("tells a first save, an open change and a closed one apart", async () => {
    h.db = fakeDb({
      sleeper_account_limits: [
        { user_id: "open", last_changed_at: null },
        { user_id: "closed", last_changed_at: new Date(Date.now() - DAY).toISOString() },
        { user_id: "over", last_changed_at: new Date(Date.now() - 31 * DAY).toISOString() },
      ],
    });
    expect(await loadSleeperSaveLimit("new")).toEqual({ firstSave: true, nextChangeAt: null });
    expect(await loadSleeperSaveLimit("open")).toEqual({ firstSave: false, nextChangeAt: null });
    expect(await loadSleeperSaveLimit("over")).toEqual({ firstSave: false, nextChangeAt: null });
    expect((await loadSleeperSaveLimit("closed"))?.nextChangeAt).not.toBeNull();
  });

  it("does not guess after a failed read", async () => {
    h.db.failNext("sleeper_account_limits", "select");
    expect(await loadSleeperSaveLimit("open")).toBeNull();
  });
});

describe("the words", () => {
  const nextChange = "2027-01-22T12:00:00.000Z";

  it("says what a save costs in each state", () => {
    expect(limitSentence({ firstSave: true, nextChangeAt: null })).toContain("does not count as a change");
    expect(limitSentence({ firstSave: false, nextChangeAt: null })).toContain("one change available now");
    expect(limitSentence({ firstSave: false, nextChangeAt: nextChange })).toContain(
      "The next change opens on Jan 22, 2027, 7:00 AM EST.",
    );
    // Also shown to somebody who has already saved, so it is never "your" first save.
    expect(limitSentence(null)).toBe(
      "The first save on an account does not count as a change. After it you can change your account once, then once every 30 days.",
    );
  });

  it("gives a time that is never before the change opens", () => {
    // On the opening day the date alone would read as "today" while still locked.
    expect(changeOpensAt("2027-01-23T02:00:00.000Z")).toBe("Jan 22, 2027, 9:00 PM EST");
    expect(changeOpensAt("2027-01-23T02:00:00.001Z")).toBe("Jan 22, 2027, 9:01 PM EST");
  });

  it("names the new username, the cost and the date before a change", () => {
    const copy = confirmChangeCopy({ username: "newname", currentUsername: "old", nextChangeAt: nextChange });
    expect(copy.title).toContain("@newname");
    expect(copy.cost).toBe(
      "This uses your one change. The next change opens 30 days after you agree, on about Jan 22, 2027, 7:00 AM EST.",
    );
    expect(copy.benefits).toContain("@old");
  });

  it("says what a disconnect allows in each state, and promises no more", () => {
    const open = disconnectCopy("old", { firstSave: false, nextChangeAt: null }).body;
    const locked = disconnectCopy("old", { firstSave: false, nextChangeAt: nextChange }).body;
    for (const body of [open, locked, disconnectCopy("old", null).body]) {
      expect(body).toContain("Saving @old again does not use a change");
      expect(body).toContain("if another FF Beacon account has saved it first");
      expect(body).not.toContain("at any time");
    }
    expect(open).toContain("can use your one change, and disconnecting does not give you another one");
    expect(locked).toContain("cannot save a different account until Jan 22, 2027, 7:00 AM EST");
    expect(locked).toContain("disconnecting does not reset the 30 days");
    expect(savedMessage({ username: "a", nextChangeAt: null })).toContain("one change available");
  });
});
