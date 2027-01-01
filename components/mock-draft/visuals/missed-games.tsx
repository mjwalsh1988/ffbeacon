const GAMES = 17;

/**
 * Games missed to injury as seventeen cells for each season, the missed ones dashed
 * (design spec 3, P13). It says how many and not which, so they stand at the end.
 */
export function MissedGames({ seasons }: { seasons: readonly { season: number; gamesMissed: number }[] }) {
  return (
    <div
      role="img"
      aria-label={`Games missed to injury. ${seasons.map((row) => `${row.season}, ${row.gamesMissed}`).join(". ")}.`}
      className="mt-3"
    >
      <div aria-hidden="true" className="space-y-2">
        {seasons.map(({ season, gamesMissed }) => (
          <div key={season} className="flex items-center gap-3">
            <span className="ss-fig w-10 shrink-0 text-sm text-ink-muted">{season}</span>
            <span className="flex min-w-0 flex-1 gap-0.5">
              {Array.from({ length: GAMES }, (_, game) => (
                <span
                  key={game}
                  className={`h-4 min-w-0 flex-1 border ${
                    game < GAMES - gamesMissed ? "border-ink bg-ink" : "border-dashed border-line"
                  }`}
                />
              ))}
            </span>
            <span className="ss-fig w-16 shrink-0 text-right text-sm text-ink">{`${gamesMissed} out`}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
