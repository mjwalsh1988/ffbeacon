import { SleeperAvatar } from "@/components/sleeper-avatar";
import type { StandingsRow } from "@/lib/league-schedule/final-standings";
import { ownerLine } from "@/lib/team-label";
import { ordinal, recordLabel } from "./format";
import { StandingsLeaderTags } from "./standings-leader-tags";

/** A ruled line of a finished league, from fourth place down. Server component. */
export function StandingsPlaceLine({
  row,
  own,
  champion = false,
  bestRecord = false,
}: {
  row: StandingsRow;
  own: boolean;
  champion?: boolean;
  bestRecord?: boolean;
}) {
  const owner = ownerLine(row.name, row.handle);
  return (
    <li
      className={`grid min-w-0 grid-cols-[4rem_auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 border-b border-line-soft px-3 py-3 sm:col-span-2 sm:grid-cols-[4.5rem_auto_minmax(0,1fr)_auto] ${own ? "ss-row-mine" : ""}`}
    >
      <p className="ss-display text-[36px] text-ink">{ordinal(row.best)}</p>
      <SleeperAvatar avatarId={row.avatar} title="" size={32} />
      <div className="min-w-0">
        <p className="break-words text-base font-bold text-ink">{row.name}</p>
        {owner && <p className="break-words text-xs text-ink-subtle">{owner}</p>}
        {row.decidedBy && <p className="text-sm text-ink-muted">{row.decidedBy}</p>}
        <StandingsLeaderTags champion={champion} bestRecord={bestRecord} own={own} />
      </div>
      <p className="col-start-3 text-xs text-ink-muted sm:col-start-4 sm:row-start-1">
        {`Record ${recordLabel(row.record)}`}
      </p>
    </li>
  );
}
