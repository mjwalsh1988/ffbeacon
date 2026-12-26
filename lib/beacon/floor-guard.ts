/**
 * Stop a recompute that is about to publish a flattened position. A bad band or
 * factor setting clamps players to the lowest allowed value, and rankings and
 * trends would then be built from that.
 *
 * Each format and position is judged on its own, because bands are set per
 * position and per format: one of them flattened is a small share of the whole
 * run. Only QB, RB, WR and TE count. Kickers, defenses and defensive players
 * have groups that sit at the floor on a normal night.
 *
 * Some skill players do sit on the floor. Over the 90 days to 2026-12-26 (88
 * runs) the worst single group was 22.1 percent (RB on the dynasty boards), then
 * WR 20.3 and TE 3.8, so the limit should not be lowered far.
 */

export const SKILL_POSITIONS: ReadonlySet<string> = new Set(["QB", "RB", "WR", "TE"]);
export const FLOORED_SHARE_LIMIT = 0.5;
/** Too few rows to judge. The smallest live group has 46. */
export const FLOORED_MIN_ROWS = 20;

export function assertNotFloored(
  rows: ReadonlyArray<{ format: string; position: string; value: number; floor: number }>,
): void {
  const groups = new Map<string, { name: string; total: number; floored: number }>();
  for (const r of rows) {
    if (!SKILL_POSITIONS.has(r.position)) continue;
    const name = `${r.format} ${r.position}`;
    const group = groups.get(name) ?? { name, total: 0, floored: 0 };
    group.total += 1;
    // Values are saved whole, so a floor of 1.5 is saved as 2.
    if (r.value <= Math.round(r.floor)) group.floored += 1;
    groups.set(name, group);
  }
  const bad = [...groups.values()].filter(
    (g) => g.total >= FLOORED_MIN_ROWS && g.floored / g.total > FLOORED_SHARE_LIMIT,
  );
  if (bad.length === 0) return;
  const list = bad.map((g) => `${g.name} (${g.floored} of ${g.total})`).join(", ");
  throw new Error(
    `FF Beacon values were not saved. Most values are at the lowest allowed value in: ${list}. Check the value bands and the adjustment factor settings.`,
  );
}
