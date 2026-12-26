import { tierLabel, tierRanges, type BoardPlayer } from "@/lib/ranking-boards";

/** A ranking board with nothing to change on it, for an account over its limit. */
export function ReadOnlyBoard({
  name,
  players,
  tiersEnabled,
  tierBreaks,
  tierLabels,
}: {
  name: string;
  players: BoardPlayer[];
  tiersEnabled: boolean;
  tierBreaks: number[];
  tierLabels: Record<string, string>;
}) {
  const ranges =
    tiersEnabled && tierBreaks.length > 0
      ? tierRanges(tierBreaks, players.length)
      : [{ tier: 0, start: 1, end: players.length }];
  return (
    <section aria-labelledby="board-name" className="ss-section">
      <h2 id="board-name" className="ss-display break-words text-[28px] text-ink sm:text-[32px]">
        {name}
      </h2>
      {players.length === 0 && <p className="mt-4 text-base text-ink-muted">This board has no players on it.</p>}
      {players.length > 0 &&
        ranges.map((range) => (
          <div key={range.tier} className="mt-6">
            {range.tier > 0 && (
              <h3 className="text-lg font-bold text-ink">{tierLabel(tierLabels, range.tier)}</h3>
            )}
            <ol start={range.start} className="mt-2 list-decimal border-t border-line-soft pl-10">
              {players.slice(range.start - 1, range.end).map((player) => (
                <li key={player.playerId} className="border-b border-line-soft py-2 text-base text-ink">
                  <span className="font-semibold">{player.name}</span>{" "}
                  <span className="text-ink-muted">
                    {player.position}, {player.team ?? "no team"}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        ))}
    </section>
  );
}
