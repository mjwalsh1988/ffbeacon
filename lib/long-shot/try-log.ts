/**
 * The admin page's try log, read out of stored long-shot-generate results. Pure.
 *
 * The cron ledger replaces an oversized field with a text note, so `runs` is
 * not always a list: such a run is reported by its start time instead.
 */

import type { TryLog } from "./generate";

export type TryRow = TryLog & { gameDate: string; ranAt: string };

export function readTryLog(genRuns: ReadonlyArray<{ started_at: string; result: unknown }>): {
  tries: TryRow[];
  omittedRuns: string[];
} {
  const tries: TryRow[] = [];
  const omittedRuns: string[] = [];
  for (const run of genRuns) {
    const stored = (run.result as { runs?: unknown; truncated?: unknown } | null) ?? null;
    if (!Array.isArray(stored?.runs)) {
      if (stored?.truncated) omittedRuns.push(run.started_at);
      continue;
    }
    for (const r of stored.runs as Array<{ gameDate?: string; log?: unknown }>) {
      if (!Array.isArray(r?.log)) continue;
      for (const t of r.log as TryLog[]) tries.push({ gameDate: r.gameDate ?? "", ranAt: run.started_at, ...t });
    }
  }
  return { tries, omittedRuns };
}
