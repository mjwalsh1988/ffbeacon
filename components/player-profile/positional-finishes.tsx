/**
 * Positional finish badges. A finish like "WR4" is the player's season-end rank
 * within their position by fantasy points for the active scoring (computed by
 * the get_player_positional_finishes RPC). Shared by the hero and the overview
 * sidebar; the statistics tab renders its own multi-format matrix.
 */

import { isDefender, positionNoun } from "@/lib/site";
import { ordinal } from "@/lib/number-format";
import { SCORING_KEYS, type PositionalFinish, type ScoringKey } from "@/lib/player-profile";
import { LoadFailed } from "@/components/player-profile/load-failed";

/** Position tags differ by fill and border style as well as letters. */
const POS_CLASS: Record<string, string> = {
  QB: "ss-tag ss-tag-ink",
  RB: "ss-tag ss-tag-violet",
  WR: "ss-tag",
  TE: "ss-tag ss-tag-lamp",
  K: "ss-tag ss-tag-dashed",
  DEF: "ss-tag ss-tag-dashed",
  DL: "ss-tag ss-tag-double",
  LB: "ss-tag ss-tag-dotted",
  DB: "ss-tag ss-tag-wash",
};

export function finishLabel(position: string, finish: number): string {
  return `${(position || "").toUpperCase()}${finish}`;
}

function posClass(position: string): string {
  return POS_CLASS[(position || "").toUpperCase()] ?? "ss-tag ss-tag-wash";
}

/**
 * A newest-first row of up to N season finish cards. `finishes` must already be
 * filtered to a single scoring and sliced to the seasons to show.
 */
export function LastThreeFinishes({
  position,
  finishes,
  emptyLabel = "No positional finishes yet",
  compact = false,
}: {
  position: string;
  /** A defender's idp123 finishes carry no PPR scoring key, so only the
   *  season and the finish are required. Null when they could not be read. */
  finishes: Array<
    Pick<PositionalFinish, "season" | "finish"> & { scoring?: string; toDate?: boolean }
  > | null;
  emptyLabel?: string;
  /** Compact mode: on mobile the cards shrink and split the row evenly so all
   *  three fit on one line, or wrap to a second row where the column is too
   *  narrow for that; at sm and up they restore to their natural size. */
  compact?: boolean;
}) {
  if (finishes === null) return <LoadFailed what="Positional finishes" />;
  if (finishes.length === 0) {
    return <p className="text-sm text-ink-muted">{emptyLabel}</p>;
  }
  return (
    <ol
      className={
        compact
          ? "grid grid-cols-[repeat(auto-fit,minmax(3.5rem,1fr))] gap-x-2 sm:flex sm:flex-wrap sm:gap-2"
          : "flex flex-wrap gap-2"
      }
    >
      {finishes.map((f) => {
        const label = finishLabel(position, f.finish);
        const finishWords = f.toDate ? `${f.season} finish to date` : `${f.season} finish`;
        return (
          <li
            key={`${f.season}-${f.scoring ?? "idp123"}`}
            className={`border-t border-line-soft text-center ${
              compact
                ? "min-w-0 py-2 sm:px-3"
                : "px-3 py-2"
            }`}
            aria-label={
              isDefender(position)
                ? `${finishWords}: ${ordinal(f.finish)} among ${positionNoun(position, "plural")}`
                : `${finishWords}: ${label}`
            }
          >
            <p
              className={`font-semibold uppercase tracking-wide text-ink-subtle ${
                "text-xs"
              }`}
            >
              {f.toDate ? `${f.season} to date` : f.season}
            </p>
            <p
              className={`mt-0.5 inline-flex font-mono font-bold tabular-nums ${posClass(
                position,
              )} ${compact ? "text-sm sm:text-lg" : "text-lg"}`}
            >
              {label}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Condensed, sidebar-friendly positional finishes. Instead of a wide
 * season x scoring table, each season is a compact ruled block that stacks the three
 * scoring finishes (PPR / Half / Std) as small labeled cells, so the whole
 * history reads top-to-bottom in a narrow column. Newest season first. Each card
 * carries an aria-label naming the season so screen readers announce context
 * before the per-format finishes.
 */
export function SeasonFinishesRail({
  position,
  finishes,
  emptyLabel = "No scored seasons on file to compute positional finishes.",
}: {
  position: string;
  /** Null when they could not be read. */
  finishes: Array<PositionalFinish & { toDate?: boolean }> | null;
  emptyLabel?: string;
}) {
  if (finishes === null) return <LoadFailed what="Positional finishes" />;
  // season -> scoring -> finish
  const bySeason = new Map<number, Map<ScoringKey, PositionalFinish>>();
  for (const f of finishes) {
    let m = bySeason.get(f.season);
    if (!m) {
      m = new Map();
      bySeason.set(f.season, m);
    }
    m.set(f.scoring, f);
  }
  const seasons = Array.from(bySeason.keys()).sort((a, b) => b - a);

  if (seasons.length === 0) {
    return <p className="text-sm text-ink-muted">{emptyLabel}</p>;
  }

  return (
    <ul className="space-y-4">
      {seasons.map((season) => {
        const row = bySeason.get(season);
        const toDate = finishes.some((f) => f.season === season && f.toDate);
        return (
          <li
            key={season}
            aria-label={`${season} positional finishes${toDate ? " to date" : ""}`}
            className="border-t border-line-soft pt-3"
          >
            <p className="mb-2 font-mono text-sm font-semibold tabular-nums text-ink">
              {toDate ? `${season} to date` : season}
            </p>
            <dl className="grid grid-cols-3 gap-2">
              {SCORING_KEYS.map((s) => {
                const f = row?.get(s.key);
                return (
                  <div
                    key={s.key}
                    className="pt-2 text-center"
                  >
                    <dt className="ss-label text-ink-subtle">
                      {s.short}
                    </dt>
                    <dd className="mt-1">
                      {f ? (
                        <span
                          className={`inline-flex font-mono text-sm font-bold tabular-nums ${posClass(
                            position,
                          )}`}
                        >
                          {finishLabel(position, f.finish)}
                        </span>
                      ) : (
                        <span className="font-mono text-sm text-ink-subtle">-</span>
                      )}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </li>
        );
      })}
    </ul>
  );
}
