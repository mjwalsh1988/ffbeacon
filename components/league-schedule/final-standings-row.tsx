import { Trophy } from "lucide-react";
import { SleeperAvatar } from "@/components/sleeper-avatar";
import type { FinalStandings, StandingsRow } from "@/lib/league-schedule/final-standings";
import { ownerLine } from "@/lib/team-label";
import { CHIP, ordinal, recordLabel } from "./format";

/**
 * One team's finishing place: a list item, drawn as a podium tile for the top
 * three of a finished league and as a ruled row otherwise. Server component.
 */
export function FinalStandingsRow({
  row,
  own,
  state,
  champion = false,
  bestRecord = false,
  podium = false,
  strip,
}: {
  row: StandingsRow;
  own: boolean;
  state: FinalStandings["state"];
  champion?: boolean;
  /** First place of a league with no playoffs. */
  bestRecord?: boolean;
  podium?: boolean;
  /** Number of teams, to draw the reachable places. Null draws no strip. */
  strip: number | null;
}) {
  const owner = ownerLine(row.name, row.handle);
  // A finished league has nothing left to play, so its open places are not
  // ones a team "can" still reach.
  const unrecorded = state === "unrecorded";
  const range = `${ordinal(row.best)} to ${ordinal(row.worst)}`;
  const place = row.locked
    ? ordinal(row.best)
    : unrecorded
      ? `Place not recorded, ${range}`
      : `Can finish ${range}`;
  // In the final state the status sentence already says every place is recorded.
  const lockTag =
    state === "final" ? null : row.locked ? "Locked" : unrecorded ? "Not recorded" : "Pending";
  const tags = (champion || bestRecord || lockTag || own) && (
    <p className="flex flex-wrap items-center gap-1.5">
      {champion && (
        <span className={`${CHIP} ss-tag-lamp inline-flex items-center gap-1`}>
          <Trophy aria-hidden="true" className="h-3 w-3" />
          Champion
        </span>
      )}
      {bestRecord && <span className={CHIP}>Best record</span>}
      {lockTag && (
        <span className={`${CHIP} ${row.locked ? "ss-tag-ink" : "ss-tag-dashed"}`}>{lockTag}</span>
      )}
      {own && <span className={CHIP}>Your team</span>}
    </p>
  );
  const details = (
    <div className="min-w-0 flex-1">
      <p className={`break-words font-bold text-ink ${podium ? "text-lg" : "text-sm"}`}>
        {row.name}
      </p>
      {owner && <p className="break-words text-xs text-ink-subtle">{owner}</p>}
      <p className="text-xs text-ink-muted">{`Record ${recordLabel(row.record)}`}</p>
      {row.decidedBy && <p className="text-xs text-ink-muted">{row.decidedBy}</p>}
    </div>
  );

  if (podium) {
    return (
      <li className={`min-w-0 p-5 ${own ? "ss-row-mine" : "band"}`}>
        <p className={`ss-display text-ink ${row.best === 1 ? "text-[72px]" : "text-[48px]"}`}>
          {place}
        </p>
        <div className="mt-3 flex items-start gap-3">
          <SleeperAvatar avatarId={row.avatar} title="" size={row.best === 1 ? 48 : 36} />
          {details}
        </div>
        {tags && <div className="mt-3">{tags}</div>}
      </li>
    );
  }

  return (
    <li
      className={`min-w-0 border-b border-line-soft px-2 py-3 sm:col-span-3 ${own ? "ss-row-mine" : ""}`}
    >
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <p
          className={
            row.locked
              ? "ss-display w-16 shrink-0 text-[28px] text-ink"
              : "ss-label w-full font-semibold text-ink sm:w-44 sm:shrink-0"
          }
        >
          {place}
        </p>
        <SleeperAvatar avatarId={row.avatar} title="" size={28} />
        {details}
        {tags}
      </div>
      {strip !== null && !row.locked && (
        <div aria-hidden="true" className="mt-2 flex gap-px">
          {Array.from({ length: strip }, (_, i) => (
            <span
              key={i}
              className={`h-2 min-w-0 flex-1 border ${
                row.places.includes(i + 1) ? "border-ink bg-ink" : "border-line-soft bg-transparent"
              }`}
            />
          ))}
        </div>
      )}
    </li>
  );
}
