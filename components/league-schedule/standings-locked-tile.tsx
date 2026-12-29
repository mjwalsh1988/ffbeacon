import { SleeperAvatar } from "@/components/sleeper-avatar";
import type { StandingsRow } from "@/lib/league-schedule/final-standings";
import { ownerLine } from "@/lib/team-label";
import { ordinal, recordLabel } from "./format";
import { PlaceTrack } from "./place-track";

/** A team whose place is settled while others are not. Server component. */
export function StandingsLockedTile({
  row,
  own,
  count,
}: {
  row: StandingsRow;
  own: boolean;
  count: number;
}) {
  const owner = ownerLine(row.name, row.handle);
  return (
    <li className={`min-w-0 p-4 ${own ? "ss-row-mine" : "bg-wash"}`}>
      <p className="ss-display text-[48px] text-ink">{ordinal(row.best)}</p>
      <div className="mt-3 flex items-start gap-3">
        <SleeperAvatar avatarId={row.avatar} title="" size={32} />
        <div className="min-w-0 flex-1">
          <p className="break-words text-sm font-bold text-ink">{row.name}</p>
          {owner && <p className="break-words text-xs text-ink-subtle">{owner}</p>}
          <p className="text-xs text-ink-muted">{`Record ${recordLabel(row.record)}`}</p>
          {row.decidedBy && <p className="text-xs text-ink-muted">{row.decidedBy}</p>}
          {own && (
            <p className="mt-2">
              <span className="ss-tag">Your team</span>
            </p>
          )}
        </div>
      </div>
      <div className="mt-4">
        <PlaceTrack
          places={row.places}
          best={row.best}
          worst={row.worst}
          count={count}
          label={null}
        />
      </div>
    </li>
  );
}
