/**
 * The letterhead at the top of the sheet: a line saying who wrote it, then one
 * filled block in two halves. The left half is the team (picture, name, status
 * and four facts), the right half is the overall grade on its speedometer. The
 * settings the report was made with sit under both, out of the way.
 *
 * The halves split by the sheet's own width (the sheet-md variant), because the
 * league menu and the review rail leave it much narrower than the screen.
 *
 * Everything here comes from the stored view plus the league row, so the
 * letterhead and the body were written from the same numbers at the same
 * moment; the "Prepared" line is the view's own generatedAt.
 */

import type { ReactNode } from "react";
import { formatEastern } from "@/lib/datetime";
import { recordLabel } from "@/components/league-schedule/format";
import { SleeperAvatar } from "@/components/sleeper-avatar";
import { GRADE_TICKS } from "@/lib/league-blueprint/heat";
import type { BlueprintView } from "@/lib/league-blueprint/types";
import { HeatMeter } from "./heat-meter";

export const BLUEPRINT_TITLE_ID = "blueprint-title";

/** One of the four facts beside the team: the label over a large value. */
function Fact({ label, wide = false, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={`min-w-0 ${wide ? "col-span-2" : ""}`}>
      <dt className="ss-label font-semibold text-ink-subtle">{label}</dt>
      <dd className="mt-1 break-words text-xl font-bold leading-snug text-ink">{children}</dd>
    </div>
  );
}

/** One setting the report was made with. */
function Setting({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="ss-label font-semibold text-ink-subtle">{label}</dt>
      <dd className="break-words text-sm font-medium text-ink">{children}</dd>
    </div>
  );
}

/** A long single word (many team names are a handle) is set smaller, so it is not cut in the middle. */
function nameSize(name: string): string {
  const longest = Math.max(0, ...name.split(/\s+/).map((w) => w.length));
  if (longest > 16) return "text-[20px] sheet-lg:text-[26px]";
  if (longest > 8) return "text-[26px] sheet-lg:text-[36px]";
  return "text-[34px] sheet-lg:text-[50px]";
}

export function Letterhead({
  view,
  own = false,
  children,
}: {
  view: BlueprintView;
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

      <div className="band mt-4">
        <div className="grid sheet-md:grid-cols-[minmax(0,1fr)_17rem] sheet-lg:grid-cols-[minmax(0,1fr)_minmax(0,27rem)] sheet-md:items-center">
          <div className="min-w-0 p-5 sheet-lg:p-8">
            <div className="flex items-start gap-4">
              <SleeperAvatar avatarId={h.ownerAvatarId} title="" size={72} />
              <div className="min-w-0 flex-1">
                <h2 id={BLUEPRINT_TITLE_ID} className={`ss-display break-words ${nameSize(h.teamName)}`}>
                  {h.teamName}
                </h2>
                {status && <p className="ss-tag ss-tag-violet mt-3 !text-sm">{status.label}</p>}
              </div>
            </div>
            {h.frozenSeasonNote && <p className="mt-4 text-sm font-medium text-ink">{h.frozenSeasonNote}</p>}
            <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5">
              <Fact label="Record">{recordLabel(h.record)}</Fact>
              <Fact label="Points for">
                {h.record.pointsFor.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
              </Fact>
              <Fact label="League">{h.leagueKind === "chopped" ? `${h.teamCount} teams left` : `${h.teamCount} teams`}</Fact>
              {!status && <Fact label="Standing">Not computed yet</Fact>}
              {h.ownerHandle && (
                <Fact label="Manager" wide={h.ownerHandle.length > 9}>
                  {`@${h.ownerHandle}`}
                </Fact>
              )}
            </dl>
          </div>
          <div className="min-w-0 px-5 pb-8 sheet-md:py-5 sheet-md:pl-0 sheet-lg:py-8 sheet-lg:pr-6">
            <HeatMeter
              fraction={view.standing.overall / 10}
              ticks={GRADE_TICKS}
              label="Overall grade"
              figure={view.standing.overall.toFixed(1)}
              unit="out of 10"
            />
          </div>
        </div>
        <div className="border-t border-line-soft p-5 sheet-lg:px-8">
          <dl className="flex flex-wrap gap-x-10 gap-y-3">
            <Setting label="Format">{h.formatDisplay}</Setting>
            <Setting label="Values">{h.sourceDisplay}</Setting>
            {h.pickSourceDisplay && <Setting label="Pick values">{h.pickSourceDisplay}</Setting>}
            <Setting label="Prepared">{formatEastern(view.generatedAt)}</Setting>
          </dl>
          {h.formatTags.length > 0 && (
            <ul role="list" aria-label="League format" className="mt-4 flex flex-wrap gap-1.5">
              {h.formatTags.map((t) => (
                <li key={t.key} className="ss-tag !border-transparent bg-wash">
                  {t.label}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {children && <div className="mt-8">{children}</div>}
    </header>
  );
}
