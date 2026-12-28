/**
 * Draft capital by season (plan 9.11). One ruled row per season: the season
 * as the row heading, the picks, the summed value as the row figure with
 * the league rank under it, and a bar drawn to the roster's richest season.
 * No hero. Drawn in dynasty leagues only (the page leaves it out
 * elsewhere); a season whose picks are all unpriced reads "No pick values".
 */

import { REDRAFT_CAPITAL } from "@/lib/league-blueprint/capital";
import type { BlueprintView } from "@/lib/league-blueprint/types";
import { fmtValue, rankOf, ROW_SUB } from "./bits";
import { Bar, RULED, SheetSection } from "./sheet";

export function CapitalPanel({ view, number }: { view: BlueprintView; number: string }) {
  const c = view.capital;
  const T = view.header.teamCount;
  const top = c ? c.seasons.reduce((m, s) => Math.max(m, s.value), 0) : 0;
  return (
    <SheetSection
      id="bp-capital"
      number={number}
      title="Draft capital"
      helper={
        c?.pickSourceDisplay
          ? `Future picks by season. Draft pick values powered by ${c.pickSourceDisplay}.`
          : "Future picks by season, valued in this league's format."
      }
    >
      {!c ? (
        <p className="text-sm leading-relaxed text-ink-muted">{REDRAFT_CAPITAL}</p>
      ) : c.seasons.length === 0 ? (
        <p className="text-sm leading-relaxed text-ink-muted">This roster holds no future picks.</p>
      ) : (
        <ul role="list" className={RULED}>
          {c.seasons.map((s) => {
            const unpriced = s.picks.length > 0 && s.unpricedCount >= s.picks.length;
            return (
            <li key={s.season} className="py-5 first:pt-0">
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                <div className="min-w-0 flex-1 basis-48">
                  <h3 className="ss-display text-[32px] text-ink">{s.season}</h3>
                  <ul role="list" aria-label={`${s.season} picks`} className="mt-3 flex flex-wrap gap-1.5">
                    {s.picks.map((p, i) => (
                      <li key={`${p.label}-${i}`} className="ss-tag !whitespace-normal !border-transparent bg-wash !leading-snug">
                        {p.label}
                        {p.via ? ` ${p.via}` : ""}
                      </li>
                    ))}
                  </ul>
                  {s.unpricedCount > 0 && (
                    <p className="mt-2 text-xs text-ink-subtle">
                      {s.unpricedCount} {s.unpricedCount === 1 ? "pick" : "picks"} unpriced
                    </p>
                  )}
                </div>
                <div className="text-right">
                  {unpriced ? (
                    <p className="text-sm font-medium text-ink-subtle">No pick values</p>
                  ) : (
                    <>
                      <p className="ss-display text-[32px] text-ink">
                        {fmtValue(s.value)}
                        <span className="sr-only"> value</span>
                      </p>
                      <p className={ROW_SUB}>{rankOf(s.rank, T)}</p>
                    </>
                  )}
                </div>
              </div>
              <Bar fraction={!unpriced && top > 0 ? s.value / top : 0} className="mt-4 !h-2.5" />
            </li>
            );
          })}
        </ul>
      )}
    </SheetSection>
  );
}
