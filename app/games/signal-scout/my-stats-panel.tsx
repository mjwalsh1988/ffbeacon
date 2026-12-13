import { Target } from "lucide-react";
import { StatReadout } from "@/components/dashboard-panel";
import type { MyScoutStats } from "./signal-scout-client";

/**
 * "My Scout Record" stats panel (plan signal-scout-plan.md section 3).
 *
 * It lives in the RAIL now, above the leaderboards, rather than beside the
 * start button in the game column. Your own record and everyone else's are the
 * same kind of thing, so they belong together, and the game column is left for
 * the game.
 *
 * Server-safe presentational component: renders straight from the stats the
 * server page resolves from signal_scout_user_stats, so it carries no
 * "use client" of its own.
 *
 * RENDERED TWICE, like the How It Works explainer beneath it: once in the rail
 * and once in the slide-up sheet, both in the DOM at the same time whenever the
 * sheet is open. The heading id therefore cannot be hardcoded, and every caller
 * passes its own.
 *
 * Win rate math matches plan section 8: rounds_won / rounds_played, with
 * solved-too-late rounds counted in the denominator only (they are already
 * included in roundsPlayed, so no separate handling is needed here).
 */
export function MyStatsPanel({
  stats,
  headingId = "signal-scout-my-stats-heading",
}: {
  stats: MyScoutStats;
  /** Unique per rendered copy. See the RENDERED TWICE note above. */
  headingId?: string;
}) {
  const winRate =
    stats.roundsPlayed === 0
      ? null
      : Math.round((stats.roundsWon / stats.roundsPlayed) * 1000) / 10;

  return (
    <section
      aria-labelledby={headingId}
      className="border-t border-line pt-6"
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="flex h-9 w-9 shrink-0 items-center justify-center text-accent"
        >
          <Target className="h-6 w-6" />
        </span>
        <div className="min-w-0">
          <p className="ss-kicker">
            Your record
          </p>
          <h3 id={headingId} className="ss-display text-[22px] text-ink sm:text-[24px]">
            My Scout Record
          </h3>
        </div>
      </div>

      <dl aria-label="Your Signal Scout stats" className="mt-3 grid grid-cols-2 gap-2">
        <StatReadout
          label="Total points"
          value={stats.totalPoints.toLocaleString("en-US")}
          accent="cyan"
        />
        <StatReadout label="Rounds played" value={String(stats.roundsPlayed)} accent="ink" />
        <StatReadout label="Wins" value={String(stats.roundsWon)} accent="purple" />
        <WinRateTile winRate={winRate} />
        <StatReadout
          label="Best Signal Streak"
          value={String(stats.bestSignalStreak)}
          accent="purple"
        />
        <StatReadout
          label="Best Daily Scout Streak"
          value={String(stats.bestDailyStreak)}
          accent="cyan"
        />
      </dl>

      <p className="mt-3 text-xs leading-relaxed text-ink-subtle">
        {stats.roundsSolvedLate} solved late, {stats.roundsFailed} failed, {stats.roundsSkipped} skipped
      </p>
    </section>
  );
}

function WinRateTile({ winRate }: { winRate: number | null }) {
  return (
    <div className="border-t border-line-soft pt-2">
      <dt className="ss-label text-ink-subtle">Win rate</dt>
      {winRate === null ? (
        <dd className="ss-fig mt-1 text-lg font-bold text-ink-muted">
          <span aria-hidden="true">-</span>
          <span className="sr-only">no data</span>
        </dd>
      ) : (
        <dd className="ss-fig mt-1 text-lg font-bold text-ink">{winRate}%</dd>
      )}
    </div>
  );
}
