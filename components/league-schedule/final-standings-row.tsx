import { SleeperAvatar } from "@/components/sleeper-avatar";
import type { StandingsRow } from "@/lib/league-schedule/final-standings";
import { ownerLine } from "@/lib/team-label";
import { recordLabel } from "./format";
import { PlaceTrack } from "./place-track";

/**
 * A team whose place is still open: name on one side, its place track on the
 * other. Server component.
 */
export function FinalStandingsRow({
  row,
  own,
  count,
  unrecorded = false,
  lamp = false,
}: {
  row: StandingsRow;
  own: boolean;
  /** Number of teams in the league. */
  count: number;
  /** The league is over, so nothing is still possible. */
  unrecorded?: boolean;
  lamp?: boolean;
}) {
  const owner = ownerLine(row.name, row.handle);
  const lastPossible = !unrecorded && row.worst === count;
  const gap = !unrecorded && row.places.length < row.worst - row.best + 1;
  return (
    <li
      className={`grid min-w-0 gap-4 p-4 lg:grid-cols-[18rem_minmax(0,1fr)] lg:items-center ${own ? "ss-row-mine" : "bg-wash"}`}
    >
      <div className="flex min-w-0 items-start gap-3">
        <SleeperAvatar avatarId={row.avatar} title="" size={40} />
        <div className="min-w-0 flex-1">
          <p className="break-words text-lg font-bold leading-snug text-ink">{row.name}</p>
          {owner && <p className="break-words text-xs text-ink-subtle">{owner}</p>}
          <p className="text-xs text-ink-muted">{`Record ${recordLabel(row.record)}`}</p>
          {(own || lastPossible) && (
            <p className="mt-2 flex flex-wrap gap-1.5">
              {own && <span className="ss-tag">Your team</span>}
              {lastPossible && <span className="ss-tag ss-tag-dashed">Last place possible</span>}
            </p>
          )}
        </div>
      </div>
      <div className="min-w-0">
        <PlaceTrack
          places={row.places}
          best={row.best}
          worst={row.worst}
          count={count}
          lamp={lamp}
          label={unrecorded ? "Place not recorded" : "Can finish"}
        />
        {gap && <p className="mt-1 text-xs text-ink-muted">Not every place in between is possible.</p>}
      </div>
    </li>
  );
}
