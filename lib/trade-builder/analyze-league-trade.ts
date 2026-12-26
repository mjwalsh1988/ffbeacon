import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { toBuilderView } from "@/lib/signal-check/builder-view";
import { SignalCheckError } from "@/lib/signal-check/errors";
import { resolveFormat } from "@/lib/signal-check/format";
import { runPipeline, sideLimitError } from "@/lib/signal-check/pipeline";
import type { RunSignalCheckResult } from "@/lib/signal-check/run-manual";
import { loadActiveRuleset, loadSignalCheckSettings } from "@/lib/signal-check/settings";
import type { AnalysisInput } from "@/lib/signal-check/types";
import { buildValueResolver } from "@/lib/signal-check/values";

/**
 * analyzeManualTrade (lib/signal-check/run-manual.ts) for a trade between two
 * stored rosters. It never saves, and it tells the pipeline the format came from
 * the league's own settings, as lib/trade-finder-grade.ts does. Without that the
 * calculator and Trade Ideas give one trade two confidence scores.
 *
 * The caller validates and meters first.
 */
export async function analyzeLeagueTrade(input: AnalysisInput): Promise<RunSignalCheckResult> {
  const admin = createAdminClient();
  const strict = { throwOnReadError: true };

  try {
    const settings = await loadSignalCheckSettings(admin, strict);
    if (!settings.enabled) {
      return { ok: false, error: "Signal Check is currently unavailable." };
    }

    // Before any lookup: the values are read for every item sent.
    const tooLong = sideLimitError(input.sides, settings.maxAssetsPerSide);
    if (tooLong) return { ok: false, error: tooLong.message };

    const format = await resolveFormat(admin, input.formatSlug, strict);
    if (!format) {
      return { ok: false, error: "That format is not supported by FF Beacon Values." };
    }

    const built = await buildValueResolver(admin, format, input);
    const ruleset = await loadActiveRuleset(admin, strict);
    const analysis = runPipeline({
      input,
      resolver: built.resolver,
      format,
      source: built.source,
      settings,
      rules: ruleset.rules,
      rulesetVersion: ruleset.version,
      formatAutoDetected: true,
      poolMax: built.poolMax,
    });
    return { ok: true, view: toBuilderView(analysis, settings), shareId: null, shareUrl: null };
  } catch (err) {
    if (err instanceof SignalCheckError) {
      return { ok: false, error: err.message };
    }
    console.error("[signal-check league] analysis failed", err);
    return { ok: false, error: "Something went wrong analyzing that trade. Please try again." };
  }
}
