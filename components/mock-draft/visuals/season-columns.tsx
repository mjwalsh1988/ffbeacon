import type { DraftPosition } from "@/lib/on-the-clock/board-types";

/**
 * Past seasons as columns of points a game, with the position finish over each (design
 * spec 3, P13). The table under it has the same figures and more.
 */
export function SeasonColumns({
  seasons,
  position,
}: {
  /** Oldest first. `games` is 0 for a season he did not play. */
  seasons: readonly { season: number; games: number; pointsPerGame: number | null; finish: number | null }[];
  position: DraftPosition;
}) {
  const most = Math.max(...seasons.map((row) => row.pointsPerGame ?? 0));
  if (most <= 0) return null;
  const words = seasons.map(({ season, games, pointsPerGame, finish }) => {
    if (games === 0 || pointsPerGame === null) return `${season}, ${games === 0 ? "did not play" : "not available"}`;
    return `${season}, ${pointsPerGame.toFixed(1)}${finish === null ? "" : `, ${position}${finish}`}`;
  });
  return (
    <div role="img" aria-label={`Points per game by season. ${words.join(". ")}.`} className="mt-4">
      <div aria-hidden="true" className="flex max-w-sm gap-4">
        {seasons.map(({ season, games, pointsPerGame, finish }) => (
          <div key={season} className="flex min-w-0 flex-1 flex-col">
            <div className="flex h-36 flex-col items-center justify-end border-b border-line-strong">
              {pointsPerGame === null || games === 0 ? (
                <span className="flex h-10 w-full items-end justify-center border border-b-0 border-dashed border-line pb-1 text-center text-[11px] text-ink-muted">
                  {games === 0 ? "Did not play" : "No figure"}
                </span>
              ) : (
                <>
                  <span className="ss-display text-2xl text-ink">{finish === null ? "" : `${position}${finish}`}</span>
                  <span
                    className="ss-fig flex w-full items-start justify-center bg-violet pt-1 text-sm font-bold text-on-violet"
                    style={{ height: `${Math.max(22, Math.round((pointsPerGame / most) * 104))}px` }}
                  >
                    {pointsPerGame.toFixed(1)}
                  </span>
                </>
              )}
            </div>
            <span className="ss-fig pt-1 text-center text-xs text-ink-muted">{season}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
