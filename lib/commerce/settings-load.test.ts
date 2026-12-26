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
  saveCommerceSettings,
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

const corruptRow = { data: { settings: { storefront: { maxOpenOrders: -1 } } }, error: null };

// In order: the first two run before this module has read a good copy.
describe("loadCommerceSettings", () => {
  it("sells nothing on a failed or invalid read with no good copy, for a seller", async () => {
    for (const answer of [failed, corruptRow]) {
      const settings = await loadCommerceSettings(client(answer, answer), { forSale: true });
      expect(settings.storefront.enabled).toBe(false);
      expect(settings.payments).toMatchObject({ stripe: false, paypal: false, venmo: false });
      expect(settings.coupons.enabled).toBe(false);
    }
  });

  it("tries once more before closing on a server with no good copy", async () => {
    // A fresh copy of the module, as a new server has.
    vi.resetModules();
    const fresh = await import("./settings");
    const memo = await import("@/lib/memo-ttl");
    memo.bustMemo(COMMERCE_SETTINGS_MEMO_KEY);
    const settings = await fresh.loadCommerceSettings(client(failed, { data: null, error: null }), {
      forSale: true,
    });
    expect(settings).toEqual(DEFAULT_COMMERCE_SETTINGS);
    memo.bustMemo(COMMERCE_SETTINGS_MEMO_KEY);
  });

  it("keeps the normal values for the webhook and the hourly job, and reads again", async () => {
    const db = client(failed, failed, off);
    expect(await loadCommerceSettings(db)).toEqual(DEFAULT_COMMERCE_SETTINGS);
    expect((await loadCommerceSettings(db)).storefront.enabled).toBe(false);
  });

  it("stands the last good copy in for a failed read", async () => {
    await loadCommerceSettings(client(off));
    bustMemo(COMMERCE_SETTINGS_MEMO_KEY);
    const settings = await loadCommerceSettings(client(failed), { forSale: true });
    expect(settings.storefront.enabled).toBe(false);
    expect(settings.payments.stripe).toBe(true);
  });

  it("takes a save as the good copy", async () => {
    const db = { from: () => ({ upsert: async () => ({ error: null }) }) } as never;
    const saved = structuredClone(DEFAULT_COMMERCE_SETTINGS);
    saved.payments.venmo = false;
    await saveCommerceSettings(db, saved, null);
    bustMemo(COMMERCE_SETTINGS_MEMO_KEY);
    expect((await loadCommerceSettings(client(failed))).payments.venmo).toBe(false);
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
