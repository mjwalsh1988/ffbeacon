import { SleeperAvatar } from "@/components/sleeper-avatar";
import type { StandingsRow } from "@/lib/league-schedule/final-standings";
import { ownerLine } from "@/lib/team-label";
import { ordinal, recordLabel } from "./format";

/** Second or third place of a finished league. Server component. */
export function StandingsPodiumTile({ row, own }: { row: StandingsRow; own: boolean }) {
  const owner = ownerLine(row.name, row.handle);
  return (
    <li className={`min-w-0 p-5 ${own ? "ss-row-mine" : "band"}`}>
      <p className="ss-display text-[72px] text-ink">{ordinal(row.best)}</p>
      <div className="mt-3 flex items-start gap-3">
        <SleeperAvatar avatarId={row.avatar} title="" size={40} />
        <div className="min-w-0 flex-1">
          <p className="break-words text-lg font-bold text-ink">{row.name}</p>
          {owner && <p className="break-words text-xs text-ink-subtle">{owner}</p>}
          <p className="text-xs text-ink-muted">{`Record ${recordLabel(row.record)}`}</p>
          {row.decidedBy && <p className="text-xs text-ink-muted">{row.decidedBy}</p>}
        </div>
      </div>
      {own && (
        <p className="mt-3">
          <span className="ss-tag">Your team</span>
        </p>
      )}
    </li>
  );
}
