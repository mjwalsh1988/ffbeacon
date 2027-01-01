import { placesPast, placesWords, timesMark } from "@/lib/mock-draft/pick-value";
import { EntryPhoto, EntryTag, PlayerNameButton } from "../player-parts";
import { RankTrack } from "./rank-track";
import { stealLine, type StealEntry } from "./steal-entry";

/**
 * The best steal of the room as one wide band: the photo, the name and, largest, the measure
 * that makes him the best, with the places beside it. In the shape of the Spotlight on a team's Game Plan. Violet when it is the reader's.
 */
export function BestSteal(entry: StealEntry) {
  const { steal, player, team, mine, href, most } = entry;
  const name = "ss-display !font-black text-[32px] sm:text-[36px]";
  return (
    <li
      className={`${mine ? "ss-row-mine" : "band"} flex flex-col gap-5 p-5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-8 sm:p-8`}
    >
      {player && <EntryPhoto entry={player} size={144} />}
      <div className="min-w-0 flex-1 sm:min-w-64">
        <p className="ss-kicker">Best steal of the draft</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          {player ? (
            <>
              <PlayerNameButton entry={player} href={href} className={name} /> <EntryTag entry={player} />
            </>
          ) : (
            <span className={`${name} text-ink`}>{steal.playerName}</span>
          )}
        </div>
        <p className="mt-2 text-ink">{stealLine(entry)}</p>
        <p className="mt-1 break-words font-bold text-ink">{team}</p>
        <div className="mt-4">
          <RankTrack rank={steal.rank} place={steal.place} most={most} />
        </div>
      </div>{" "}
      <p className="ss-display text-[72px] text-lamp sm:text-right sm:text-[96px]">
        {timesMark(steal).toFixed(1)}
        <span className="block text-2xl text-ink"> times the steal mark</span>
        <span className="block text-2xl text-ink">{` ${placesWords(placesPast(steal))} past his rank`}</span>
      </p>
    </li>
  );
}
