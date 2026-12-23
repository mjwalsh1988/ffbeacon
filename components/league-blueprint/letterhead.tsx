/**
 * The letterhead at the top of the sheet: who wrote it (FF Beacon), what it
 * is (a Game Plan), who it is about (the team, the manager, the league),
 * the overall grade in ss-display, and the report details as a grid of
 * labels over values.
 *
 * It is one column that wraps, not a split at a screen width: the sheet is
 * much narrower than the screen (the site sub menu and the review rail both
 * take from it), so a fixed second column squeezed the details.
 *
 * Everything here comes from the stored view plus the league row, so the
 * letterhead and the body were written from the same numbers at the same
 * moment; the "Prepared" line is the view's own generatedAt.
 */

import type { ReactNode } from "react";
import { formatEastern } from "@/lib/datetime";
import { recordLabel } from "@/components/league-schedule/format";
import type { BlueprintView } from "@/lib/league-blueprint/types";

export const BLUEPRINT_TITLE_ID = "blueprint-title";

/** One figure in the details grid: the label over its value, so neither can
 *  run into the other however narrow the column is. */
function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="ss-label font-semibold text-ink-subtle">{label}</dt>
      <dd className="break-words text-sm font-medium leading-snug text-ink">{children}</dd>
    </div>
  );
}

/** One paragraph of inline runs, so it is read as one phrase. */
function GradeLine({ overall }: { overall: number }) {
  return (
    <p className="whitespace-nowrap">
      <span className="ss-label">Overall grade: </span>
      <span className="ss-display mx-1 text-[clamp(48px,5vw,64px)] text-ink">{overall.toFixed(1)}</span>
      <span className="ss-label"> out of 10</span>
    </p>
  );
}

export function Letterhead({
  view,
  leagueName,
  own = false,
  children,
}: {
  view: BlueprintView;
  leagueName: string;
  /** The reader's own team. */
  own?: boolean;
  /** The share strip, placed under the details. */
  children?: ReactNode;
}) {
  const h = view.header;
  const status = view.standing.status;
  return (
    <header className="pb-4 pt-3">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <p className="flex items-center gap-2.5">
          {/* The site's own mark, decorative: the words beside it name the author. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/img/ff-beacon-mark-96.png" alt="" width={28} height={28} className="h-7 w-7 shrink-0" />
          <span className="text-base font-bold text-ink">FF Beacon</span>
          <span aria-hidden="true" className="h-3.5 w-px bg-ink" />
          <span className="ss-kicker">{own ? "My Game Plan" : "Game Plan"}</span>
        </p>
        <p className="ss-label text-ink-subtle">{view.season} season report</p>
      </div>

      {/* The name, the grade and its stamp share a row while they fit. */}
      <div className="mt-3 flex flex-wrap items-center gap-x-8 gap-y-2">
        <h2 id={BLUEPRINT_TITLE_ID} className="ss-display min-w-0 break-words text-[clamp(32px,4vw,44px)]">
          {h.teamName}
        </h2>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <GradeLine overall={view.standing.overall} />
          {status && <p className="ss-stamp ss-stamp-sm ss-stamp-violet">{status.label}</p>}
        </div>
      </div>

      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
        {h.ownerHandle ? `Prepared for @${h.ownerHandle} in ${leagueName}` : `Prepared for the manager of this team in ${leagueName}`}
        : where the team stands, what it is built from, and the moves worth making, from the league&apos;s own numbers.
      </p>
      {h.frozenSeasonNote && <p className="mt-2 text-sm font-medium text-ink">{h.frozenSeasonNote}</p>}
      <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 border-t border-line-soft pt-3 sm:grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))]">
        <Detail label="Record">{recordLabel(h.record)}</Detail>
        <Detail label="Points for">
          {h.record.pointsFor.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
        </Detail>
        <Detail label="Standing">{status ? status.label : "Not computed yet"}</Detail>
        <Detail label="League">{`${h.teamCount} teams`}</Detail>
        <Detail label="Format">{h.formatDisplay}</Detail>
        <Detail label="Values">{h.sourceDisplay}</Detail>
        <Detail label="Prepared">{formatEastern(view.generatedAt)}</Detail>
        {h.pickSourceDisplay && <Detail label="Pick values">{h.pickSourceDisplay}</Detail>}
      </dl>
      {h.formatTags.length > 0 && (
        <ul role="list" aria-label="League format" className="mt-3 flex flex-wrap gap-1.5">
          {h.formatTags.map((t) => (
            <li key={t.key} className="ss-tag">
              {t.label}
            </li>
          ))}
        </ul>
      )}
      {children && <div className="mt-3">{children}</div>}
    </header>
  );
}
