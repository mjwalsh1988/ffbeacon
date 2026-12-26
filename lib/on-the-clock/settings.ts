/**
 * Load + validate On The Clock settings.
 *
 * Settings live as a single jsonb row (id = 'global') in on_the_clock_settings,
 * written only by the admin server action via the service role (the table is
 * service-role-only RLS). The public tool reads them server-side with the
 * service-role client. DEFAULT_ON_THE_CLOCK_SETTINGS is the fallback so a missing
 * or corrupt row degrades gracefully instead of breaking the tool.
 *
 * Mirrors the FAAB settings pattern: each field carries a default so a partial or
 * older row is filled in rather than rejected; wrong types still fail validation.
 */

import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { OnTheClockSettings } from "./types";
import { DEFAULT_ON_THE_CLOCK_SETTINGS } from "./default-settings";
import { memoTtl } from "@/lib/memo-ttl";
import { readSettingsRow, type SettingsForEdit } from "@/lib/admin-settings-row";

type Client = SupabaseClient<Database>;

export const ON_THE_CLOCK_SETTINGS_ID = "global";

const d = DEFAULT_ON_THE_CLOCK_SETTINGS;

const playerPool = z.enum(["everyone", "rookies"]);
const aggressiveness = z.enum(["conservative", "balanced", "aggressive"]);
const dstkBehavior = z.enum(["suppress_until_need", "never", "always_allowed"]);
const buildMode = z.enum(["compete", "balanced", "rebuild"]);

const nonNegative = z.number().min(0);
const unitInterval = z.number().min(0).max(1);
const positiveInt = z.number().int().positive();
const nonNegativeInt = z.number().int().min(0);

export const onTheClockSettingsSchema = z.object({
  feature: z
    .object({
      enabled: z.boolean().default(d.feature.enabled),
    })
    .default(d.feature),

  sourceFormat: z
    .object({
      defaultRankingSource: z
        .string()
        .min(1)
        .nullable()
        .default(d.sourceFormat.defaultRankingSource),
      defaultFormatFallback: z
        .string()
        .min(1)
        .default(d.sourceFormat.defaultFormatFallback),
    })
    .default(d.sourceFormat),

  pools: z
    .object({
      enabledPools: z.array(playerPool).min(1).default(d.pools.enabledPools),
      defaultPool: playerPool.default(d.pools.defaultPool),
    })
    .default(d.pools)
    .refine((p) => p.enabledPools.includes(p.defaultPool), {
      message: "defaultPool must be one of enabledPools",
    }),

  sync: z
    .object({
      cooldownSeconds: positiveInt.default(d.sync.cooldownSeconds),
      lockSeconds: positiveInt.default(d.sync.lockSeconds),
      realtimeEnabled: z.boolean().default(d.sync.realtimeEnabled),
      autoRefreshEnabled: z.boolean().default(d.sync.autoRefreshEnabled),
      autoRefreshSeconds: positiveInt.default(d.sync.autoRefreshSeconds),
    })
    .default(d.sync)
    .refine((s) => s.lockSeconds <= s.cooldownSeconds, {
      message: "lockSeconds must be <= cooldownSeconds",
    })
    // Normalized, not refused. autoRefreshSeconds arrives absent on every row
    // stored before it existed, and a refusal here would fail the WHOLE settings
    // parse for a league whose admin had raised the cooldown past 60, which
    // falls the tool back to defaults and switches it off. Flooring it is the
    // same answer clampOnTheClockSettings gives on the admin save path.
    .transform((s) => ({
      ...s,
      autoRefreshSeconds: Math.max(s.autoRefreshSeconds, s.cooldownSeconds),
    })),

  cache: z
    .object({
      projectionRetentionHours: positiveInt.default(
        d.cache.projectionRetentionHours,
      ),
    })
    .default(d.cache),

  limits: z
    .object({
      maxActiveLeagues: positiveInt.default(d.limits.maxActiveLeagues),
      maxAvailablePlayers: positiveInt.default(d.limits.maxAvailablePlayers),
    })
    .default(d.limits),

  recommendation: z
    .object({
      teamNeedEnabled: z.boolean().default(d.recommendation.teamNeedEnabled),
      aggressiveness: aggressiveness.default(d.recommendation.aggressiveness),
      weights: z
        .object({
          value: nonNegative.default(d.recommendation.weights.value),
          need: nonNegative.default(d.recommendation.weights.need),
          reach: nonNegative.default(d.recommendation.weights.reach),
        })
        .default(d.recommendation.weights),
      maxReachTierBreak: nonNegative.default(
        d.recommendation.maxReachTierBreak,
      ),
    })
    .default(d.recommendation),

  dstk: z
    .object({
      includedInRoom: z.boolean().default(d.dstk.includedInRoom),
      recommendBehavior: dstkBehavior.default(d.dstk.recommendBehavior),
      requireStartingSlot: z.boolean().default(d.dstk.requireStartingSlot),
      minRoundForDst: positiveInt.default(d.dstk.minRoundForDst),
      minRoundForK: positiveInt.default(d.dstk.minRoundForK),
    })
    .default(d.dstk),

  positionAdjust: z
    .object({
      superflexQbMultiplier: z
        .number()
        .positive()
        .default(d.positionAdjust.superflexQbMultiplier),
      tePremiumMultiplier: z
        .number()
        .positive()
        .default(d.positionAdjust.tePremiumMultiplier),
    })
    .default(d.positionAdjust),

  positionFallbackTargets: z
    .object({
      QB: nonNegativeInt.default(d.positionFallbackTargets.QB),
      RB: nonNegativeInt.default(d.positionFallbackTargets.RB),
      WR: nonNegativeInt.default(d.positionFallbackTargets.WR),
      TE: nonNegativeInt.default(d.positionFallbackTargets.TE),
      FLEX: nonNegativeInt.default(d.positionFallbackTargets.FLEX),
      SUPER_FLEX: nonNegativeInt.default(d.positionFallbackTargets.SUPER_FLEX),
      K: nonNegativeInt.default(d.positionFallbackTargets.K),
      DEF: nonNegativeInt.default(d.positionFallbackTargets.DEF),
    })
    .default(d.positionFallbackTargets),

  valueIndicators: z
    .object({
      thresholdPicks: positiveInt.default(d.valueIndicators.thresholdPicks),
    })
    .default(d.valueIndicators),

  mappingVisibility: z
    .object({
      showUnmappedPanel: z
        .boolean()
        .default(d.mappingVisibility.showUnmappedPanel),
    })
    .default(d.mappingVisibility),

  buildMode: z
    .object({
      enabled: z.boolean().default(d.buildMode.enabled),
      defaultMode: buildMode.default(d.buildMode.defaultMode),
      pointsWeightEmpty: unitInterval.default(d.buildMode.pointsWeightEmpty),
      pointsWeightFull: unitInterval.default(d.buildMode.pointsWeightFull),
      competePointsBoost: z
        .number()
        .positive()
        .default(d.buildMode.competePointsBoost),
      rebuildPointsCap: unitInterval.default(d.buildMode.rebuildPointsCap),
      youthWeight: nonNegative.default(d.buildMode.youthWeight),
      upsideWeight: nonNegative.default(d.buildMode.upsideWeight),
      competeValueTilt: nonNegative.default(d.buildMode.competeValueTilt),
      rebuildValueTilt: nonNegative.default(d.buildMode.rebuildValueTilt),
    })
    .default(d.buildMode),

  marginal: z
    .object({
      insuranceWeight: nonNegative.default(d.marginal.insuranceWeight),
      dropoffWeight: nonNegative.default(d.marginal.dropoffWeight),
      minStarterRisk: unitInterval.default(d.marginal.minStarterRisk),
      maxCandidates: positiveInt.default(d.marginal.maxCandidates),
    })
    .default(d.marginal),

  awards: z
    .object({
      enabled: z.record(z.string(), z.boolean()).default(d.awards.enabled),
      minSuccessfulTraderTrades: positiveInt.default(
        d.awards.minSuccessfulTraderTrades,
      ),
      minAdpPicks: positiveInt.default(d.awards.minAdpPicks),
      minAccuracyWeeks: nonNegativeInt.default(d.awards.minAccuracyWeeks),
      minPlayersForLineupAwards: positiveInt.default(
        d.awards.minPlayersForLineupAwards,
      ),
    })
    .default(d.awards),

  grades: z
    .object({
      enabled: z.boolean().default(d.grades.enabled),
      weights: z
        .object({
          market: nonNegative.default(d.grades.weights.market),
          lineup: nonNegative.default(d.grades.weights.lineup),
          construction: nonNegative.default(d.grades.weights.construction),
          reliability: nonNegative.default(d.grades.weights.reliability),
          future: nonNegative.default(d.grades.weights.future),
          trades: nonNegative.default(d.grades.weights.trades),
        })
        .default(d.grades.weights),
      // Redraft grades a different thing and weighs the components differently.
      // Optional on purpose: a settings row written before this existed keeps
      // grading every league on the one set it has, rather than picking up a
      // split its author never chose.
      redraftWeights: z
        .object({
          market: nonNegative.default(d.grades.redraftWeights.market),
          lineup: nonNegative.default(d.grades.redraftWeights.lineup),
          construction: nonNegative.default(
            d.grades.redraftWeights.construction,
          ),
          reliability: nonNegative.default(d.grades.redraftWeights.reliability),
          future: nonNegative.default(d.grades.redraftWeights.future),
          trades: nonNegative.default(d.grades.redraftWeights.trades),
        })
        .default(d.grades.redraftWeights),
      absoluteBlend: unitInterval.default(d.grades.absoluteBlend),
    })
    .default(d.grades)
    .refine(
      (g) =>
        g.weights.market +
          g.weights.lineup +
          g.weights.construction +
          g.weights.reliability +
          g.weights.future +
          g.weights.trades >
        0,
      { message: "at least one grade component must carry weight" },
    )
    .refine(
      (g) =>
        !g.redraftWeights ||
        g.redraftWeights.market +
          g.redraftWeights.lineup +
          g.redraftWeights.construction +
          g.redraftWeights.reliability +
          g.redraftWeights.future +
          g.redraftWeights.trades >
          0,
      { message: "at least one redraft grade component must carry weight" },
    ),

  alerts: z
    .object({
      runWindow: positiveInt.default(d.alerts.runWindow),
      runThreshold: positiveInt.default(d.alerts.runThreshold),
      tierCliffRemaining: positiveInt.default(d.alerts.tierCliffRemaining),
      maxGoneBefore: positiveInt.default(d.alerts.maxGoneBefore),
    })
    .default(d.alerts)
    .refine((a) => a.runThreshold <= a.runWindow, {
      message: "runThreshold must be <= runWindow",
    }),
});

export type ParsedOnTheClockSettings = z.infer<typeof onTheClockSettingsSchema>;

export type ValidateResult =
  { ok: true; settings: OnTheClockSettings } | { ok: false; error: string };

/** Round and clamp n into [min, max]; falls back to `fallback` if not finite. */
function clampInt(
  n: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  const v =
    typeof n === "number" && Number.isFinite(n) ? Math.round(n) : fallback;
  return Math.min(max, Math.max(min, v));
}

/** Clamp a float into [min, max]; falls back to `fallback` if not finite. */
function clampFloat(
  n: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  const v = typeof n === "number" && Number.isFinite(n) ? n : fallback;
  return Math.min(max, Math.max(min, v));
}

/**
 * Coerce an admin-edited settings object into safe ranges BEFORE validation, so a
 * fat-fingered number can never push the public tool into a dangerous state (a
 * 0-second cooldown that hammers Sleeper, a million-row board, a negative weight).
 * Unknown / unwired keys are passed through untouched. lockSeconds is additionally
 * clamped to never exceed cooldownSeconds so the schema refinement always holds.
 */
export function clampOnTheClockSettings(
  raw: OnTheClockSettings,
): OnTheClockSettings {
  const dd = DEFAULT_ON_THE_CLOCK_SETTINGS;
  const cooldownSeconds = clampInt(
    raw.sync?.cooldownSeconds,
    5,
    600,
    dd.sync.cooldownSeconds,
  );
  const lockSeconds = Math.min(
    cooldownSeconds,
    clampInt(raw.sync?.lockSeconds, 1, 120, dd.sync.lockSeconds),
  );
  // Floored at the manual cooldown so the automatic refresh can never be the
  // more aggressive of the two: a shorter auto window would be refused by the
  // manual claim in Postgres and would spend requests to be told so.
  const autoRefreshSeconds = Math.max(
    cooldownSeconds,
    clampInt(
      raw.sync?.autoRefreshSeconds,
      15,
      1800,
      dd.sync.autoRefreshSeconds,
    ),
  );
  return {
    ...raw,
    sync: {
      ...raw.sync,
      cooldownSeconds,
      lockSeconds,
      realtimeEnabled: Boolean(raw.sync?.realtimeEnabled),
      // Absent means "not stated", which for a feature that ships ON has to fall
      // back to the default rather than to false. A payload written before this
      // key existed would otherwise switch every open room's refresh off on the
      // next admin save of anything at all.
      autoRefreshEnabled:
        raw.sync?.autoRefreshEnabled ?? dd.sync.autoRefreshEnabled,
      autoRefreshSeconds,
    },
    cache: {
      ...raw.cache,
      // Floored at the freshness TTL so the prune can never delete a sweep that is
      // still being served, which would spend a rebuild for nothing.
      projectionRetentionHours: clampInt(
        raw.cache?.projectionRetentionHours,
        24,
        8760,
        dd.cache.projectionRetentionHours,
      ),
    },
    limits: {
      ...raw.limits,
      maxActiveLeagues: clampInt(
        raw.limits?.maxActiveLeagues,
        1,
        100,
        dd.limits.maxActiveLeagues,
      ),
      maxAvailablePlayers: clampInt(
        raw.limits?.maxAvailablePlayers,
        10,
        2000,
        dd.limits.maxAvailablePlayers,
      ),
    },
    recommendation: {
      ...raw.recommendation,
      weights: {
        value: clampFloat(
          raw.recommendation?.weights?.value,
          0,
          10,
          dd.recommendation.weights.value,
        ),
        need: clampFloat(
          raw.recommendation?.weights?.need,
          0,
          10,
          dd.recommendation.weights.need,
        ),
        reach: clampFloat(
          raw.recommendation?.weights?.reach,
          0,
          10,
          dd.recommendation.weights.reach,
        ),
      },
      maxReachTierBreak: clampFloat(
        raw.recommendation?.maxReachTierBreak,
        0,
        10,
        dd.recommendation.maxReachTierBreak,
      ),
    },
    dstk: {
      ...raw.dstk,
      minRoundForDst: clampInt(
        raw.dstk?.minRoundForDst,
        1,
        50,
        dd.dstk.minRoundForDst,
      ),
      minRoundForK: clampInt(
        raw.dstk?.minRoundForK,
        1,
        50,
        dd.dstk.minRoundForK,
      ),
    },
    positionAdjust: {
      ...raw.positionAdjust,
      superflexQbMultiplier: clampFloat(
        raw.positionAdjust?.superflexQbMultiplier,
        0.1,
        5,
        dd.positionAdjust.superflexQbMultiplier,
      ),
      tePremiumMultiplier: clampFloat(
        raw.positionAdjust?.tePremiumMultiplier,
        0.1,
        5,
        dd.positionAdjust.tePremiumMultiplier,
      ),
    },
    valueIndicators: {
      thresholdPicks: clampInt(
        raw.valueIndicators?.thresholdPicks,
        1,
        100,
        dd.valueIndicators.thresholdPicks,
      ),
    },
    positionFallbackTargets: {
      QB: clampInt(
        raw.positionFallbackTargets?.QB,
        0,
        20,
        dd.positionFallbackTargets.QB,
      ),
      RB: clampInt(
        raw.positionFallbackTargets?.RB,
        0,
        20,
        dd.positionFallbackTargets.RB,
      ),
      WR: clampInt(
        raw.positionFallbackTargets?.WR,
        0,
        20,
        dd.positionFallbackTargets.WR,
      ),
      TE: clampInt(
        raw.positionFallbackTargets?.TE,
        0,
        20,
        dd.positionFallbackTargets.TE,
      ),
      FLEX: clampInt(
        raw.positionFallbackTargets?.FLEX,
        0,
        20,
        dd.positionFallbackTargets.FLEX,
      ),
      SUPER_FLEX: clampInt(
        raw.positionFallbackTargets?.SUPER_FLEX,
        0,
        20,
        dd.positionFallbackTargets.SUPER_FLEX,
      ),
      K: clampInt(
        raw.positionFallbackTargets?.K,
        0,
        20,
        dd.positionFallbackTargets.K,
      ),
      DEF: clampInt(
        raw.positionFallbackTargets?.DEF,
        0,
        20,
        dd.positionFallbackTargets.DEF,
      ),
    },
    buildMode: {
      ...dd.buildMode,
      ...raw.buildMode,
      pointsWeightEmpty: clampFloat(
        raw.buildMode?.pointsWeightEmpty,
        0,
        1,
        dd.buildMode.pointsWeightEmpty,
      ),
      pointsWeightFull: clampFloat(
        raw.buildMode?.pointsWeightFull,
        0,
        1,
        dd.buildMode.pointsWeightFull,
      ),
      competePointsBoost: clampFloat(
        raw.buildMode?.competePointsBoost,
        0.5,
        3,
        dd.buildMode.competePointsBoost,
      ),
      rebuildPointsCap: clampFloat(
        raw.buildMode?.rebuildPointsCap,
        0,
        1,
        dd.buildMode.rebuildPointsCap,
      ),
      youthWeight: clampFloat(
        raw.buildMode?.youthWeight,
        0,
        2,
        dd.buildMode.youthWeight,
      ),
      upsideWeight: clampFloat(
        raw.buildMode?.upsideWeight,
        0,
        2,
        dd.buildMode.upsideWeight,
      ),
      competeValueTilt: clampFloat(
        raw.buildMode?.competeValueTilt,
        0,
        2,
        dd.buildMode.competeValueTilt,
      ),
      rebuildValueTilt: clampFloat(
        raw.buildMode?.rebuildValueTilt,
        0,
        2,
        dd.buildMode.rebuildValueTilt,
      ),
    },
    marginal: {
      ...dd.marginal,
      ...raw.marginal,
      insuranceWeight: clampFloat(
        raw.marginal?.insuranceWeight,
        0,
        2,
        dd.marginal.insuranceWeight,
      ),
      dropoffWeight: clampFloat(
        raw.marginal?.dropoffWeight,
        0,
        2,
        dd.marginal.dropoffWeight,
      ),
      minStarterRisk: clampFloat(
        raw.marginal?.minStarterRisk,
        0,
        1,
        dd.marginal.minStarterRisk,
      ),
      // The ceiling is a real cost control: each candidate costs a full lineup
      // rebuild for every remaining week, so this is what bounds the request.
      maxCandidates: clampInt(
        raw.marginal?.maxCandidates,
        10,
        300,
        dd.marginal.maxCandidates,
      ),
    },
    awards: {
      ...dd.awards,
      ...raw.awards,
      enabled:
        raw.awards?.enabled && typeof raw.awards.enabled === "object"
          ? raw.awards.enabled
          : {},
      minSuccessfulTraderTrades: clampInt(
        raw.awards?.minSuccessfulTraderTrades,
        1,
        20,
        dd.awards.minSuccessfulTraderTrades,
      ),
      minAdpPicks: clampInt(
        raw.awards?.minAdpPicks,
        1,
        30,
        dd.awards.minAdpPicks,
      ),
      minAccuracyWeeks: clampInt(
        raw.awards?.minAccuracyWeeks,
        0,
        60,
        dd.awards.minAccuracyWeeks,
      ),
      minPlayersForLineupAwards: clampInt(
        raw.awards?.minPlayersForLineupAwards,
        1,
        40,
        dd.awards.minPlayersForLineupAwards,
      ),
    },
    grades: {
      ...dd.grades,
      ...raw.grades,
      weights: {
        market: clampFloat(
          raw.grades?.weights?.market,
          0,
          1,
          dd.grades.weights.market,
        ),
        lineup: clampFloat(
          raw.grades?.weights?.lineup,
          0,
          1,
          dd.grades.weights.lineup,
        ),
        construction: clampFloat(
          raw.grades?.weights?.construction,
          0,
          1,
          dd.grades.weights.construction,
        ),
        reliability: clampFloat(
          raw.grades?.weights?.reliability,
          0,
          1,
          dd.grades.weights.reliability,
        ),
        future: clampFloat(
          raw.grades?.weights?.future,
          0,
          1,
          dd.grades.weights.future,
        ),
        trades: clampFloat(
          raw.grades?.weights?.trades,
          0,
          1,
          dd.grades.weights.trades,
        ),
      },
      absoluteBlend: clampFloat(
        raw.grades?.absoluteBlend,
        0,
        1,
        dd.grades.absoluteBlend,
      ),
    },
    alerts: {
      ...dd.alerts,
      ...raw.alerts,
      runWindow: clampInt(raw.alerts?.runWindow, 2, 40, dd.alerts.runWindow),
      // Kept at or below the window so the schema refinement always holds.
      runThreshold: Math.min(
        clampInt(raw.alerts?.runWindow, 2, 40, dd.alerts.runWindow),
        clampInt(raw.alerts?.runThreshold, 2, 40, dd.alerts.runThreshold),
      ),
      tierCliffRemaining: clampInt(
        raw.alerts?.tierCliffRemaining,
        1,
        20,
        dd.alerts.tierCliffRemaining,
      ),
      maxGoneBefore: clampInt(
        raw.alerts?.maxGoneBefore,
        1,
        60,
        dd.alerts.maxGoneBefore,
      ),
    },
  };
}

/** Validate an untrusted settings object (admin save path). */
export function validateOnTheClockSettings(raw: unknown): ValidateResult {
  const parsed = onTheClockSettingsSchema.safeParse(raw ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path?.join(".") ?? "settings";
    return { ok: false, error: `${path}: ${issue?.message ?? "invalid"}` };
  }
  return { ok: true, settings: parsed.data as OnTheClockSettings };
}

/**
 * Every On The Clock route opens by reading this single row, and an open draft
 * room now asks a route to do that once a minute per viewer on its own. The row
 * changes only when the owner saves the admin form, so re-reading it per request
 * buys nothing and costs a Supabase round trip on the busiest path in the tool.
 * The 60 second TTL memo below carries this, keyed "settings:on_the_clock" so
 * the admin save action can bust it by name.
 */
const SETTINGS_TTL_MS = 60_000;

/**
 * Load settings for the tool. Always returns a complete, valid object: the stored
 * row is merged onto defaults via the schema's per-field defaults, and any failure
 * falls back to DEFAULT_ON_THE_CLOCK_SETTINGS.
 *
 * A query error rejects inside the memo, which evicts it, and resolves to the
 * defaults outside it: a failed read is never cached, so the next call reads
 * again. An unparseable or missing row is a successful read and resolves to the
 * defaults inside the memo, so it is cached for up to SETTINGS_TTL_MS; a fixed
 * row on the next admin save clears it immediately via bustMemo.
 */
function memoSettings(supabase: Client): Promise<OnTheClockSettings> {
  return memoTtl("settings:on_the_clock", SETTINGS_TTL_MS, async () => {
    const { data, error } = await supabase
      .from("on_the_clock_settings")
      .select("settings")
      .eq("id", ON_THE_CLOCK_SETTINGS_ID)
      .maybeSingle();

    if (error) throw error;
    if (!data?.settings) return { ...DEFAULT_ON_THE_CLOCK_SETTINGS };

    const parsed = onTheClockSettingsSchema.safeParse(data.settings);
    if (!parsed.success) {
      console.error(
        "[on-the-clock] stored settings invalid, using defaults",
        parsed.error.issues,
      );
      return { ...DEFAULT_ON_THE_CLOCK_SETTINGS };
    }
    return parsed.data as OnTheClockSettings;
  });
}

export async function loadOnTheClockSettings(
  supabase: Client,
): Promise<OnTheClockSettings> {
  return memoSettings(supabase).catch((error: unknown) => {
    console.error("[on-the-clock] settings read failed, using defaults", error);
    return { ...DEFAULT_ON_THE_CLOCK_SETTINGS };
  });
}

export type OnTheClockSettingsRead =
  { ok: true; settings: OnTheClockSettings } | { ok: false };

/**
 * The same read, for a caller that must tell a failed read from the feature
 * being off (the defaults have it off). A failure is not cached.
 */
export async function readOnTheClockSettings(
  supabase: Client,
): Promise<OnTheClockSettingsRead> {
  try {
    return { ok: true, settings: await memoSettings(supabase) };
  } catch (error) {
    console.error("[on-the-clock] settings read failed", error);
    return { ok: false };
  }
}

/** For the admin form: never cached, and a failed read is said to be one. */
export async function readOnTheClockSettingsForEdit(
  admin: Parameters<typeof readSettingsRow>[0],
): Promise<SettingsForEdit<OnTheClockSettings>> {
  const row = await readSettingsRow(admin, "on_the_clock_settings");
  if (!row.ok) return row;
  const { stored, updatedAt } = row;
  if (stored === null) return { ok: true, settings: DEFAULT_ON_THE_CLOCK_SETTINGS, updatedAt, invalid: false };
  const parsed = ((r) => (r.success ? (r.data as OnTheClockSettings) : null))(onTheClockSettingsSchema.safeParse(stored));
  return { ok: true, settings: parsed ?? DEFAULT_ON_THE_CLOCK_SETTINGS, updatedAt, invalid: parsed === null };
}
