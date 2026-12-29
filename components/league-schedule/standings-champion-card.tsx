import { SleeperAvatar } from "@/components/sleeper-avatar";
import type { StandingsRow } from "@/lib/league-schedule/final-standings";
import { ownerLine } from "@/lib/team-label";
import { ordinal, recordLabel } from "./format";
import { StandingsLeaderTags } from "./standings-leader-tags";

/**
 * First place of a finished league, across the whole width. A league with no
 * playoffs has a best record and no champion, so no lamp. Server component.
 */
export function StandingsChampionCard({
  row,
  own,
  byRecord,
}: {
  row: StandingsRow;
  own: boolean;
  byRecord: boolean;
}) {
  const owner = ownerLine(row.name, row.handle);
  return (
    <li
      className={`flex min-w-0 flex-wrap sm:col-span-2 ${own ? "ss-row-mine" : "band"}`}
    >
      <p
        className={`ss-display flex flex-auto items-center justify-center px-6 py-4 text-[96px] sm:px-8 sm:text-[128px] ${byRecord ? "text-ink" : "bg-lamp text-on-lamp"}`}
      >
        {ordinal(row.best)}
      </p>
      <div className="min-w-0 flex-[999_1_26rem] self-center p-5 sm:p-8">
        <StandingsLeaderTags champion={!byRecord} bestRecord={byRecord} own={own} />
        <div className="mt-4 flex items-center gap-4">
          <SleeperAvatar avatarId={row.avatar} title="" size={64} />
          <div className="min-w-0 flex-1">
            <p className="ss-display break-words text-[clamp(32px,3.6vw,52px)] text-ink">{row.name}</p>
            {owner && <p className="break-words text-sm font-semibold text-ink">{owner}</p>}
          </div>
        </div>
        <p className="mt-3 text-sm text-ink-muted">{`Record ${recordLabel(row.record)}`}</p>
        {row.decidedBy && <p className="text-sm text-ink-muted">{row.decidedBy}</p>}
      </div>
    </li>
  );
}
