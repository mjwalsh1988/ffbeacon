/**
 * Does this league bid FAAB on waivers?
 *
 * Read from the stored Sleeper league settings, the same keys the FAAB
 * calculator reads: `settings.waiver_budget` is the league's full budget
 * (lib/faab/league-load.ts loadLeagueMoney), and `settings.waiver_type` is 2 for
 * FAAB. Sleeper keeps a default budget of 100 on leagues that run rolling or
 * reverse-order waivers, so a budget alone is not enough when the type says
 * otherwise. A league whose type is missing falls back to the budget.
 *
 * The standalone calculator prices a no-budget league against the budget typed
 * into its manual form. The Waivers page has no such form, so it says in words
 * that there is no bid to price instead.
 */
export function leagueUsesFaab(metadata: unknown): boolean {
  const meta = (metadata ?? {}) as { settings?: Record<string, unknown> | null };
  const settings = meta.settings ?? {};
  const budget = Number(settings.waiver_budget);
  const hasBudget = Number.isFinite(budget) && budget > 0;
  const rawType = settings.waiver_type;
  if (rawType === null || rawType === undefined || rawType === "") return hasBudget;
  const type = Number(rawType);
  if (!Number.isFinite(type)) return hasBudget;
  return type === 2 && hasBudget;
}

/**
 * True when the league states a waiver type that is not FAAB. A league with no
 * budget at all is a different case: the calculator prices it from the typed one.
 */
export function leagueUsesWaiverOrder(metadata: unknown): boolean {
  const meta = (metadata ?? {}) as { settings?: Record<string, unknown> | null };
  const rawType = meta.settings?.waiver_type;
  if (rawType === null || rawType === undefined || rawType === "") return false;
  const type = Number(rawType);
  return Number.isFinite(type) && type !== 2;
}
