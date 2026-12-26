import { describe, it, expect, vi, beforeEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import {
  loadManagerPulseSettings,
  readManagerPulseSettingsForEdit,
  saveManagerPulseSettings,
  MANAGER_PULSE_SETTINGS_ID,
} from "./settings";
import {
  DEFAULT_MANAGER_PULSE_SETTINGS,
  mergeManagerPulseSettings,
} from "./default-settings";
import { validateManagerPulseSettings } from "./validate";
import { bustMemo } from "@/lib/memo-ttl";

// loadManagerPulseSettings is memoised for a minute (lib/memo-ttl.ts), keyed
// "settings:manager_pulse" regardless of which mock admin client calls it.
// Without this reset the second test in a run would silently get back the
// first test's cached answer instead of exercising its own mock.
beforeEach(() => {
  bustMemo("settings:manager_pulse");
});

type SelectResult = { data: { settings: unknown } | null; error: { message: string } | null };

function makeAdmin(opts: {
  selectResult?: SelectResult;
  selectThrows?: boolean;
} = {}) {
  const selectResult: SelectResult = opts.selectResult ?? { data: null, error: null };
  const maybeSingle = opts.selectThrows
    ? vi.fn().mockRejectedValue(new Error("boom"))
    : vi.fn().mockResolvedValue(selectResult);
  const eq = vi.fn(() => ({ maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));
  return { admin: { from } as unknown as SupabaseClient<Database>, from, select, eq, maybeSingle };
}

describe("loadManagerPulseSettings", () => {
  it("returns the code defaults when no row exists", async () => {
    const { admin } = makeAdmin({ selectResult: { data: null, error: null } });
    const settings = await loadManagerPulseSettings(admin);
    expect(settings).toEqual(DEFAULT_MANAGER_PULSE_SETTINGS);
  });

  it("returns the code defaults on a query error", async () => {
    const { admin } = makeAdmin({
      selectResult: { data: null, error: { message: "relation does not exist" } },
    });
    const settings = await loadManagerPulseSettings(admin);
    expect(settings).toEqual(DEFAULT_MANAGER_PULSE_SETTINGS);
  });

  it("returns the code defaults when the client throws", async () => {
    const { admin } = makeAdmin({ selectThrows: true });
    const settings = await loadManagerPulseSettings(admin);
    expect(settings).toEqual(DEFAULT_MANAGER_PULSE_SETTINGS);
  });

  it("merges a stored row over the defaults", async () => {
    const { admin } = makeAdmin({
      selectResult: {
        data: { settings: { capture: { seasonWindowDefault: 6 } } },
        error: null,
      },
    });
    const settings = await loadManagerPulseSettings(admin);
    expect(settings.capture.seasonWindowDefault).toBe(6);
    // untouched fields still come from defaults
    expect(settings.capture.maxLeaguesPerRun).toBe(
      DEFAULT_MANAGER_PULSE_SETTINGS.capture.maxLeaguesPerRun,
    );
  });

  it("queries the global row id", async () => {
    const { admin, eq } = makeAdmin();
    await loadManagerPulseSettings(admin);
    expect(eq).toHaveBeenCalledWith("id", MANAGER_PULSE_SETTINGS_ID);
  });
});

describe("readManagerPulseSettingsForEdit", () => {
  it("tells no saved row apart from a failed read", async () => {
    expect(await readManagerPulseSettingsForEdit(makeAdmin().admin)).toEqual({
      ok: true,
      settings: DEFAULT_MANAGER_PULSE_SETTINGS,
      updatedAt: null,
    });
    const failed = makeAdmin({ selectResult: { data: null, error: { message: "timeout" } } });
    expect(await readManagerPulseSettingsForEdit(failed.admin)).toEqual({ ok: false });
    expect(await readManagerPulseSettingsForEdit(makeAdmin({ selectThrows: true }).admin)).toEqual({
      ok: false,
    });
  });

  it("is not answered from the cache the site reads", async () => {
    await loadManagerPulseSettings(makeAdmin().admin);
    const data = { settings: { modelVersion: "stored" }, updated_at: "2026-01-01T00:00:00Z" };
    const result = await readManagerPulseSettingsForEdit(
      makeAdmin({ selectResult: { data, error: null } }).admin,
    );
    expect(result).toMatchObject({
      ok: true,
      settings: { modelVersion: "stored" },
      updatedAt: "2026-01-01T00:00:00Z",
    });
  });
});

describe("saveManagerPulseSettings", () => {
  /** One stored row that insert and update act on the way Postgres would. */
  function makeStore(updatedAt: string | null, writeError?: { message: string; code?: string }) {
    const store = { updatedAt, values: null as Record<string, unknown> | null };
    const answer = (data: unknown, error: unknown = null) => ({
      select: () => ({ maybeSingle: async () => ({ data, error }) }),
    });
    const write = (values: Record<string, unknown>) => {
      store.values = values;
      store.updatedAt = values.updated_at as string;
      return answer({ updated_at: store.updatedAt });
    };
    const from = () => ({
      insert: (values: Record<string, unknown>) => {
        if (writeError) return answer(null, writeError);
        if (store.updatedAt !== null) return answer(null, { code: "23505", message: "duplicate key" });
        return write(values);
      },
      update: (values: Record<string, unknown>) => ({
        eq: (_id: string, id: string) => ({
          eq: (_column: string, expected: string) => {
            if (writeError) return answer(null, writeError);
            return id === MANAGER_PULSE_SETTINGS_ID && expected === store.updatedAt
              ? write(values)
              : answer(null);
          },
        }),
      }),
    });
    return { store, admin: { from } as unknown as SupabaseClient<Database> };
  }
  const save = (admin: SupabaseClient<Database>, expected: string | null) =>
    saveManagerPulseSettings(admin, DEFAULT_MANAGER_PULSE_SETTINGS, "user-1", expected);

  it("saves the first time, and again with the stamp it returned", async () => {
    const { admin, store } = makeStore(null);
    const first = await save(admin, null);
    expect(first).toEqual({ ok: true, updatedAt: store.updatedAt });
    expect(store.values).toMatchObject({
      id: MANAGER_PULSE_SETTINGS_ID,
      settings: DEFAULT_MANAGER_PULSE_SETTINGS,
      updated_by: "user-1",
    });
    expect((await save(admin, store.updatedAt)).ok).toBe(true);
  });

  it.each([
    ["the row changed since the form was filled", "2026-01-02T00:00:00Z", "2026-01-01T00:00:00Z"],
    ["a row appeared where the form found none", "2026-01-02T00:00:00Z", null],
    ["the row is gone", null, "2026-01-01T00:00:00Z"],
  ])("writes nothing when %s", async (_label, storedAt, expected) => {
    const { admin, store } = makeStore(storedAt);
    const result = await save(admin, expected);
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining("Nothing was saved") });
    expect(store.values).toBeNull();
  });

  it("returns the error message when the write fails", async () => {
    const { admin } = makeStore(null, { message: "permission denied" });
    expect(await save(admin, null)).toEqual({ ok: false, error: "permission denied" });
  });
});

describe("mergeManagerPulseSettings", () => {
  it("returns exactly the defaults for a missing row", () => {
    expect(mergeManagerPulseSettings(null)).toEqual(DEFAULT_MANAGER_PULSE_SETTINGS);
    expect(mergeManagerPulseSettings(undefined)).toEqual(DEFAULT_MANAGER_PULSE_SETTINGS);
  });

  it("returns exactly the defaults for a corrupt (non-object) row", () => {
    expect(mergeManagerPulseSettings("nope")).toEqual(DEFAULT_MANAGER_PULSE_SETTINGS);
    expect(mergeManagerPulseSettings(42)).toEqual(DEFAULT_MANAGER_PULSE_SETTINGS);
    expect(mergeManagerPulseSettings([1, 2, 3])).toEqual(DEFAULT_MANAGER_PULSE_SETTINGS);
  });

  it("ignores unknown keys", () => {
    const merged = mergeManagerPulseSettings({
      capture: { seasonWindowDefault: 5, notARealField: "hello" },
      notARealGroup: { anything: true },
    });
    expect(merged.capture.seasonWindowDefault).toBe(5);
    expect((merged.capture as Record<string, unknown>).notARealField).toBeUndefined();
    expect((merged as Record<string, unknown>).notARealGroup).toBeUndefined();
  });

  it("ignores a value of the wrong type and falls back to the default", () => {
    const merged = mergeManagerPulseSettings({
      capture: { seasonWindowDefault: "five" },
      tendency: { enabledForTradeIdeas: "yes" },
    });
    expect(merged.capture.seasonWindowDefault).toBe(
      DEFAULT_MANAGER_PULSE_SETTINGS.capture.seasonWindowDefault,
    );
    expect(merged.tendency.enabledForTradeIdeas).toBe(
      DEFAULT_MANAGER_PULSE_SETTINGS.tendency.enabledForTradeIdeas,
    );
  });

  it("keeps a valid modelVersion and falls back on an invalid one", () => {
    expect(mergeManagerPulseSettings({ modelVersion: "mp-2" }).modelVersion).toBe("mp-2");
    expect(mergeManagerPulseSettings({ modelVersion: "" }).modelVersion).toBe(
      DEFAULT_MANAGER_PULSE_SETTINGS.modelVersion,
    );
    expect(mergeManagerPulseSettings({ modelVersion: 7 }).modelVersion).toBe(
      DEFAULT_MANAGER_PULSE_SETTINGS.modelVersion,
    );
  });
});

describe("validateManagerPulseSettings", () => {
  it.each([0, 501, 24.5])("rejects %s avoid league-seasons", (value) => {
    const invalid = structuredClone(DEFAULT_MANAGER_PULSE_SETTINGS);
    invalid.samples.minAvoidLeagueSeasons = value;
    expect(validateManagerPulseSettings(invalid).ok).toBe(false);
  });

  it("accepts the shipped defaults", () => {
    const result = validateManagerPulseSettings(DEFAULT_MANAGER_PULSE_SETTINGS);
    expect(result.ok).toBe(true);
  });

  it("rejects a season window default below the minimum", () => {
    const invalid = structuredClone(DEFAULT_MANAGER_PULSE_SETTINGS);
    invalid.capture.seasonWindowMin = 4;
    invalid.capture.seasonWindowDefault = 2;
    const result = validateManagerPulseSettings(invalid);
    expect(result.ok).toBe(false);
  });

  it("rejects a season window default above the maximum", () => {
    const invalid = structuredClone(DEFAULT_MANAGER_PULSE_SETTINGS);
    invalid.capture.seasonWindowMax = 3;
    invalid.capture.seasonWindowDefault = 4;
    const result = validateManagerPulseSettings(invalid);
    expect(result.ok).toBe(false);
  });

  it("rejects confidenceLowMax not below confidenceMediumMax", () => {
    const invalid = structuredClone(DEFAULT_MANAGER_PULSE_SETTINGS);
    invalid.tendency.confidenceLowMax = 15;
    invalid.tendency.confidenceMediumMax = 15;
    const result = validateManagerPulseSettings(invalid);
    expect(result.ok).toBe(false);
  });

  it("rejects a modelVersion with uppercase or spaces", () => {
    const invalid = structuredClone(DEFAULT_MANAGER_PULSE_SETTINGS);
    invalid.modelVersion = "MP 1";
    const result = validateManagerPulseSettings(invalid);
    expect(result.ok).toBe(false);
  });

  it("accepts a modelVersion with dots, underscores, and hyphens", () => {
    const valid = structuredClone(DEFAULT_MANAGER_PULSE_SETTINGS);
    valid.modelVersion = "mp-1.2_beta";
    const result = validateManagerPulseSettings(valid);
    expect(result.ok).toBe(true);
  });

  it("rejects a value outside its bound", () => {
    const invalid = structuredClone(DEFAULT_MANAGER_PULSE_SETTINGS);
    invalid.capture.maxLeaguesPerRun = 10000;
    const result = validateManagerPulseSettings(invalid);
    expect(result.ok).toBe(false);
  });

  it("names the field in the error message", () => {
    const invalid = structuredClone(DEFAULT_MANAGER_PULSE_SETTINGS);
    invalid.capture.maxLeaguesPerRun = 10000;
    const result = validateManagerPulseSettings(invalid);
    if (!result.ok) {
      expect(result.error).toContain("maxLeaguesPerRun");
    } else {
      throw new Error("expected validation to fail");
    }
  });
});
