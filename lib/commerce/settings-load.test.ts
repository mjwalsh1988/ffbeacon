/** A failed settings read is neither kept nor offered to the settings form. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { bustMemo } from "@/lib/memo-ttl";
import {
  COMMERCE_SETTINGS_MEMO_KEY,
  DEFAULT_COMMERCE_SETTINGS,
  loadCommerceSettings,
  readCommerceSettingsStrict,
} from "./settings";

type Answer = { data: unknown; error: { message: string } | null };

const client = (...answers: Answer[]) => {
  const chain = {
    select: () => chain,
    eq: () => chain,
    maybeSingle: async () => answers.shift() as Answer,
  };
  return { from: () => chain } as unknown as SupabaseClient<Database>;
};

const off = { data: { settings: { storefront: { enabled: false } } }, error: null };
const failed = { data: null, error: { message: "down" } };

beforeEach(() => {
  bustMemo(COMMERCE_SETTINGS_MEMO_KEY);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("loadCommerceSettings", () => {
  it("answers with the defaults on a failed read and reads again next time", async () => {
    const db = client(failed, off);
    expect(await loadCommerceSettings(db)).toEqual(DEFAULT_COMMERCE_SETTINGS);
    expect((await loadCommerceSettings(db)).storefront.enabled).toBe(false);
  });
});

describe("readCommerceSettingsStrict", () => {
  it("throws on a failed read", async () => {
    await expect(readCommerceSettingsStrict(client(failed))).rejects.toThrow("down");
  });

  it("gives the defaults when nothing is saved yet", async () => {
    expect(await readCommerceSettingsStrict(client({ data: null, error: null }))).toEqual({
      settings: DEFAULT_COMMERCE_SETTINGS,
      unreadable: false,
    });
  });

  it("says when the saved row is not valid", async () => {
    const corrupt = { data: { settings: { storefront: { maxOpenOrders: -1 } } }, error: null };
    expect(await readCommerceSettingsStrict(client(corrupt))).toMatchObject({ unreadable: true });
  });
});
