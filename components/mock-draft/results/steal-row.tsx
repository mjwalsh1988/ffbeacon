import { placesPast, timesMark } from "@/lib/mock-draft/pick-value";
import { EntryPhoto, EntryTag, PlayerNameButton } from "../player-parts";
import { StealTag } from "../visuals/steal-tag";
import { RankTrack } from "./rank-track";
import { stealLine, type StealEntry } from "./steal-entry";

/** One of the steals after the best, as a row. Violet when it is the reader's. */
export function StealRow(entry: StealEntry) {
  const { steal, player, team, mine, href, most } = entry;
  return (
    <li className={`flex items-center gap-4 border-b border-line-soft p-3 ${mine ? "ss-row-mine" : ""}`}>
      {player && <EntryPhoto entry={player} size={72} />}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2">
              {player ? (
                <>
                  <PlayerNameButton entry={player} href={href} className="text-lg" /> <EntryTag entry={player} />
                </>
              ) : (
                <span className="text-lg font-bold text-ink">{steal.playerName}</span>
              )}
            </div>
            <p className="text-sm text-ink-muted">{stealLine(entry)}</p>
            <p className="break-words text-sm text-ink">{team}</p>
          </div>{" "}
          <StealTag places={placesPast(steal)} times={timesMark(steal)} big={steal.big} />
        </div>
        <div className="mt-2">
          <RankTrack rank={steal.rank} place={steal.place} most={most} />
        </div>
      </div>
    </li>
  );
}
