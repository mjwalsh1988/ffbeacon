import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  row: { data: null as unknown, error: null as null | { message: string; code?: string } },
  writes: [] as Record<string, unknown>[],
}));

function client() {
  const reader = {
    select: () => reader,
    eq: () => reader,
    maybeSingle: async () => mocks.row,
  };
  const writer = {
    eq: () => writer,
    select: () => writer,
    maybeSingle: async () => ({ data: { updated_at: "2026-12-31T01:00:00.000Z" }, error: null }),
  };
  return {
    from: () => ({
      ...reader,
      update: (values: Record<string, unknown>) => {
        mocks.writes.push(values);
        return writer;
      },
      insert: (values: Record<string, unknown>) => {
        mocks.writes.push(values);
        return writer;
      },
    }),
  };
}

vi.mock("server-only", () => ({}));
vi.mock("react", () => ({ cache: <T,>(fn: T) => fn }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => client() }));

import { DEFAULT_CPU_WEIGHTS } from "./cpu-weights";
import { applyMockDraftPatch, defaultMockDraftSettings, NUMBER_RULES, parseMockDraftSettings } from "./settings-rules";
import { getMockDraftSettings, isMockDraftEnabled, requireMockDraftSettings, updateMockDraftSettings } from "./settings-store";

const AT = "2026-12-31T00:00:00.000Z";
const stored = (settings: unknown) => ({ data: { settings, updated_at: AT }, error: null });
const save = (patch: unknown) => updateMockDraftSettings(client() as never, patch, "admin-id", AT);

beforeEach(() => {
  mocks.row = stored({ feature: { enabled: true } });
  mocks.writes = [];
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("getMockDraftSettings", () => {
  it("is off with defaults when there is no row", async () => {
    mocks.row = { data: null, error: null };
    expect(await getMockDraftSettings()).toEqual(defaultMockDraftSettings());
    expect(await isMockDraftEnabled()).toBe(false);
  });

  it("says when the blocked words could not be read, and logs it", async () => {
    mocks.row = stored({ feature: { enabled: true }, blockedWords: "word" });
    expect((await getMockDraftSettings()).blockedWordsUnreadable).toBe(true);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("blocked words"));
    mocks.row = { data: null, error: { message: "down" } };
    expect((await getMockDraftSettings()).blockedWordsUnreadable).toBe(true);
    mocks.row = stored({ feature: { enabled: true }, blockedWords: ["word"] });
    expect((await getMockDraftSettings()).blockedWordsUnreadable).toBe(false);
  });

  it("is off when the read fails", async () => {
    mocks.row = { data: null, error: { message: "down" } };
    expect(await isMockDraftEnabled()).toBe(false);
  });

  it.each([null, "on", 7, [], { feature: "yes" }, { feature: { enabled: "true" } }])(
    "is off for a broken row: %j",
    async (settings) => {
      mocks.row = stored(settings);
      expect(await isMockDraftEnabled()).toBe(false);
    },
  );

  it("fills missing fields with defaults, a paused room closing after 72 hours", async () => {
    const settings = await getMockDraftSettings();
    expect(settings.feature.enabled).toBe(true);
    expect(settings.limits.openRoomsPerMember).toBe(3);
    expect(settings.retention).toEqual({ chatDays: 30, unusedRoomHours: 24, pausedRoomHours: 72 });
    expect(parseMockDraftSettings({ feature: { enabled: true } }).invalid).toBe(false);
  });

  it("merges a stored weight over the defaults", async () => {
    mocks.row = stored({ feature: { enabled: true }, cpuWeights: { modes: { balanced: { fallBonus: 0.4 } } } });
    const settings = await getMockDraftSettings();
    expect(settings.weights.modes.balanced.fallBonus).toBe(0.4);
    expect(settings.weights.modes.balanced.taste).toBe(DEFAULT_CPU_WEIGHTS.modes.balanced.taste);
    // Only what differs from the code is kept.
    expect(settings.cpuWeights).toEqual({ modes: { balanced: { fallBonus: 0.4 } } });
  });
});

describe("requireMockDraftSettings", () => {
  it("throws for a failed read, where the other reader says off", async () => {
    mocks.row = { data: null, error: { message: "down" } };
    await expect(requireMockDraftSettings()).rejects.toThrow("mock draft settings read failed");
    expect(await isMockDraftEnabled()).toBe(false);
  });

  it("gives the same settings as the other reader once the row can be read", async () => {
    expect(await requireMockDraftSettings()).toEqual(await getMockDraftSettings());
    mocks.row = { data: null, error: null };
    expect((await requireMockDraftSettings()).feature.enabled).toBe(false);
  });
});

describe("stored values that cannot be used", () => {
  it.each(NUMBER_RULES)("$group.$key takes its default", (rule) => {
    for (const bad of [rule.min - 1, rule.max + 1, 1.5, "3", null]) {
      const read = parseMockDraftSettings({ feature: { enabled: true }, [rule.group]: { [rule.key]: bad } });
      expect((read.settings[rule.group] as unknown as Record<string, number>)[rule.key]).toBe(rule.fallback);
      expect(read.invalid).toBe(true);
    }
  });

  it("drops bad weights, year and words but keeps the switch", () => {
    const read = parseMockDraftSettings({
      feature: { enabled: true },
      cpuWeights: { modes: { balanced: { fallBonus: 99 } } },
      rookieClassYear: "2027",
      blockedWords: ["Bad", 4],
    });
    expect(read.invalid).toBe(true);
    expect(read.settings.feature.enabled).toBe(true);
    expect(read.settings.cpuWeights).toEqual({});
    expect(read.settings.rookieClassYear).toBeNull();
    expect(read.settings.blockedWords).toEqual(["bad"]);
  });
});

describe("updateMockDraftSettings", () => {
  it.each(NUMBER_RULES)("refuses $group.$key out of range", async (rule) => {
    const result = await save({ [rule.group]: { [rule.key]: rule.max + 1 } });
    expect(result).toMatchObject({ ok: false, errors: [{ path: `${rule.group}.${rule.key}` }] });
    expect(mocks.writes).toHaveLength(0);
  });

  it.each([
    [{ feature: { enabled: "yes" } }, "feature.enabled"],
    [{ rookieClassYear: 1999 }, "rookieClassYear"],
    [{ cpuWeights: { modes: { rebuild: { taste: -1 } } } }, "cpuWeights.modes.rebuild.taste"],
    [{ blockedWords: "word" }, "blockedWords"],
    [{ blockedWords: ["a".repeat(61)] }, "blockedWords"],
  ])("refuses %j", async (patch, path) => {
    const result = await save(patch);
    expect(result).toMatchObject({ ok: false, errors: [{ path }] });
    expect(mocks.writes).toHaveLength(0);
  });

  it("refuses a position share that blocks short drafts with the standard lineup", async () => {
    const result = await save({ cpuWeights: { maxPositionShare: 0.2 } });
    expect(result).toMatchObject({ ok: false, errors: [{ path: "cpuWeights.maxPositionShare" }] });
    expect(mocks.writes).toHaveLength(0);
    expect((await save({ cpuWeights: { maxPositionShare: 0.3 } })).ok).toBe(true);
  });

  it("removes hidden characters before collapsing spaces", async () => {
    await save({ blockedWords: ["bad \u200b word"] });
    expect((mocks.writes[0].settings as Record<string, unknown>).blockedWords).toEqual(["bad word"]);
  });

  it("saves only the changed weights and cleaned words, and keeps the rest", async () => {
    const weights = structuredClone(DEFAULT_CPU_WEIGHTS);
    const result = await save({
      cpuWeights: { ...weights, candidateCount: 40, topPickOdds: [60, 30, 10] },
      blockedWords: ["  Bad   Word ", "bad word", ""],
    });
    expect(result.ok).toBe(true);
    const written = mocks.writes[0].settings as Record<string, unknown>;
    expect(written.cpuWeights).toEqual({ candidateCount: 40, topPickOdds: [60, 30, 10] });
    expect(written.blockedWords).toEqual(["bad word"]);
    expect(written.feature).toEqual({ enabled: true });
    expect(written).not.toHaveProperty("weights");
    expect(written).not.toHaveProperty("blockedWordsUnreadable");
    expect(mocks.writes[0].updated_by).toBe("admin-id");
  });

  it("keeps chat open 30 minutes after the finish unless the admin set 1 to 1440", () => {
    const stored = (chat: object) => parseMockDraftSettings({ feature: { enabled: true }, chat }).settings.chat;
    expect(stored({ messagesPerMember: 8 }).chatAfterFinishMinutes).toBe(30);
    for (const bad of [0, 1441, 5.5, "5", null]) {
      expect(stored({ chatAfterFinishMinutes: bad }).chatAfterFinishMinutes).toBe(30);
      expect(applyMockDraftPatch(defaultMockDraftSettings(), { chat: { chatAfterFinishMinutes: bad } })).toMatchObject({
        ok: false,
        errors: [{ path: "chat.chatAfterFinishMinutes" }],
      });
    }
    for (const good of [1, 1440]) expect(stored({ chatAfterFinishMinutes: good }).chatAfterFinishMinutes).toBe(good);
  });

  it("writes nothing when the row cannot be read", async () => {
    mocks.row = { data: null, error: { message: "down" } };
    expect((await save({ feature: { enabled: true } })).ok).toBe(false);
    expect(mocks.writes).toHaveLength(0);
  });

  it("takes a full set of default weights as no change", () => {
    const result = applyMockDraftPatch(defaultMockDraftSettings(), { cpuWeights: DEFAULT_CPU_WEIGHTS });
    expect(result.ok && result.settings.cpuWeights).toEqual({});
  });

  it("refuses a high risk total that leaves no repeat injuries flag", () => {
    const apply = (injury: Record<string, number>) =>
      applyMockDraftPatch(defaultMockDraftSettings(), { injury });
    expect(apply({ highRiskGames: 4 })).toEqual({
      ok: false,
      errors: [
        {
          path: "injury.highRiskGames",
          message:
            "Missed games for the high risk flag must be more than 4. Any lower and no player could get the repeat injuries flag.",
        },
      ],
    });
    expect(apply({ highRiskGames: 5 }).ok).toBe(true);
    expect(apply({ minGamesPerSeason: 8 }).ok).toBe(false);
    // With one season enough for the flag, players can still hold it.
    expect(apply({ highRiskGames: 4, repeatSeasons: 1 }).ok).toBe(true);
  });
});
