/**
 * Standing (plan 9.3). The overall grade lives in the letterhead's grade
 * box; this section is the reading of it: the Power Pulse status in words
 * with its reason, then the value archetype, the roster archetype and the
 * outlook as three labeled readouts. Every null renders its sentence.
 */

import type { BlueprintView } from "@/lib/league-blueprint/types";
import { SECONDARY_LABEL } from "./bits";
import { SheetSection } from "./sheet";

function Readout({ label, value, note }: { label: string; value: string; note?: string | null }) {
  return (
    <div className="min-w-0 bg-wash p-5">
      <dt className={SECONDARY_LABEL}>{label}</dt>
      <dd className="mt-1">
        <span className="block text-lg font-bold leading-snug text-ink">{value}</span>
        {note && <span className="mt-1.5 block text-sm leading-relaxed text-ink-muted">{note}</span>}
      </dd>
    </div>
  );
}

export function StandingPanel({ view, number }: { view: BlueprintView; number: string }) {
  const s = view.standing;
  return (
    <SheetSection id="bp-standing" number={number} title="Standing" helper="Where this team stands in its own league right now.">
      {s.status ? (
        <div>
          <p className="ss-display text-[36px] text-ink sm:text-[44px]">{s.status.label}</p>
          <p className="mt-2 max-w-2xl text-base leading-relaxed text-ink-muted">{s.status.reason}</p>
        </div>
      ) : (
        <p className="max-w-2xl text-sm leading-relaxed text-ink-muted">{s.standingNote}</p>
      )}
      <dl className="mt-6 grid gap-3 body-md:grid-cols-3">
        <Readout
          label="Team direction"
          value={s.valueArchetype ?? "Not computed yet"}
          note={s.valueArchetype ? null : s.standingNote}
        />
        <Readout
          label="Roster shape"
          value={s.rosterArchetype}
          note={
            s.starterSharePct === null
              ? "No priced players to measure a starter share."
              : `Starters hold ${s.starterSharePct}% of the roster's value.`
          }
        />
        <Readout
          label="Outlook"
          value={
            s.outlook
              ? s.outlook.text
              : view.header.isDynasty
                ? "Not computed yet"
                : view.header.leagueKind === "chopped"
                  ? "Survival"
                  : "One season"
          }
          note={s.outlook ? s.outlook.reason : s.outlookNote}
        />
      </dl>
    </SheetSection>
  );
}
