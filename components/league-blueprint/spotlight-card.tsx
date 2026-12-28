/**
 * Spotlight (plan 9.15): one player and one figure, the section's hero, with
 * the comparison line and a label saying which spotlight it is (the week's
 * top scorer, the top riser, or the most valuable player).
 */

import { PositionChip } from "@/components/position-chip";
import type { BlueprintView } from "@/lib/league-blueprint/types";
import { HERO_FIGURE, HERO_LABEL } from "./bits";
import { PlayerPhoto, TeamLine } from "./player-cell";
import { SheetSection } from "./sheet";

export function SpotlightCard({ view, number }: { view: BlueprintView; number: string }) {
  const s = view.spotlight;
  const p = s ? view.players[s.playerId] : null;
  return (
    <SheetSection id="bp-spotlight" number={number} title="Spotlight" helper="One player on this roster and the one figure that puts him here.">
      {!s || !p ? (
        <p className="text-sm leading-relaxed text-ink-muted">No priced player on this roster to spotlight yet.</p>
      ) : (
        <div className="band flex flex-col gap-5 p-5 body-md:flex-row body-md:items-center body-md:gap-8 body-md:p-8">
          <div className="flex min-w-0 flex-1 flex-col gap-5 body-sm:flex-row body-sm:items-center body-sm:gap-8">
          <PlayerPhoto p={p} size={144} />
          <div className="min-w-0 flex-1">
            <p className={HERO_LABEL}>{s.label}</p>
            <p className="ss-display mt-2 break-words text-[36px] text-ink">{p.name}</p>
            <p className="mt-2 flex items-center gap-2 text-sm text-ink-subtle">
              <PositionChip position={p.position} className="!border-line" />
              <TeamLine p={p} size={24} />
            </p>
          </div>
          </div>
          <div className="min-w-0 body-md:text-right">
            <p className={HERO_FIGURE}>
              {s.figure}
              <span className="sr-only"> {s.figureUnit}</span>
            </p>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">{s.comparison}</p>
          </div>
        </div>
      )}
    </SheetSection>
  );
}
