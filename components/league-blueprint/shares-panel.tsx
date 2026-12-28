/**
 * Share of the league (plan 9.7): two equal figures on purpose, value share
 * and production share, each with its league rank and a share bar on ONE
 * common scale with the even split marked, so the two bars can be compared
 * with each other and with an average team. The bar fill is one of the
 * places a fill is used.
 */

import { NO_PRODUCTION } from "@/lib/league-blueprint/shares";
import type { BlueprintView, ShareFigure } from "@/lib/league-blueprint/types";
import { rankOf, SECONDARY_LABEL } from "./bits";
import { SheetSection } from "./sheet";

function Share({
  label,
  figure,
  teamCount,
  empty,
  scaleMax,
}: {
  label: string;
  figure: ShareFigure;
  teamCount: number;
  empty: string;
  /** The percent at the right end of the track, shared by both bars. */
  scaleMax: number;
}) {
  const even = 100 / Math.max(teamCount, 1);
  const width = figure.pct === null ? 0 : Math.min(100, (figure.pct / scaleMax) * 100);
  const tick = Math.min(100, (even / scaleMax) * 100);
  return (
    <div className="min-w-0 bg-wash p-5">
      <p className={SECONDARY_LABEL}>{label}</p>
      {figure.pct === null ? (
        <p className="mt-1 text-sm text-ink-muted">{empty}</p>
      ) : (
        <>
          <p className={"ss-display mt-2 text-[56px]"}>
            {figure.pct.toFixed(1)}%<span className="sr-only"> of the league</span>
          </p>
          <p className="mt-1 text-base font-semibold text-ink">{rankOf(figure.rank, teamCount)}</p>
          <div aria-hidden="true" className="relative mt-5 h-4 overflow-hidden bg-line-soft">
            <div className="h-full bg-violet" style={{ width: `${width}%` }} />
            <span className="absolute top-0 h-full w-1 bg-ink" style={{ left: `${tick}%` }} />
          </div>
          <p className="mt-3 text-sm text-ink-muted">
            {figure.pct >= even
              ? `${(figure.pct - even).toFixed(1)} percentage points above an even ${even.toFixed(1)}% share (the mark).`
              : `${(even - figure.pct).toFixed(1)} percentage points below an even ${even.toFixed(1)}% share (the mark).`}
          </p>
        </>
      )}
    </div>
  );
}

export function SharesPanel({ view, number }: { view: BlueprintView; number: string }) {
  const T = view.header.teamCount;
  const even = 100 / Math.max(T, 1);
  // The track ends at three even shares or the larger figure, whichever is
  // more, so a dominant roster still fits and an average one sits a third in.
  const scaleMax = Math.max(even * 3, view.shares.value.pct ?? 0, view.shares.production.pct ?? 0);
  return (
    <SheetSection
      id="bp-shares"
      number={number}
      title="Share of the league"
      helper={`How much of the league's total value and scoring this roster holds. An even split is ${even.toFixed(1)}% each across ${T} teams.`}
    >
      <div className="grid gap-3 body-sm:grid-cols-2">
        <Share label="Value share" figure={view.shares.value} teamCount={T} empty="No values for this format yet." scaleMax={scaleMax} />
        <Share label="Production share" figure={view.shares.production} teamCount={T} empty={NO_PRODUCTION} scaleMax={scaleMax} />
      </div>
    </SheetSection>
  );
}
