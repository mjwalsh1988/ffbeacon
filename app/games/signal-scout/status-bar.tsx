"use client";

/**
 * Signal Scout status bar: the always-visible "mission readout" once a round
 * exists (or, before one exists, the idle/guest context). Presentational
 * only, built on the shared Panel + StatReadout shells from
 * components/dashboard-panel.tsx so it matches the rest of the site's
 * ruled stat rows. The score is the largest figure on the screen.
 */

import { Panel, StatReadout } from "@/components/dashboard-panel";

export interface SignalScoutStatusBarProps {
  score: number | null;
  signalStreak: number;
  dailyStreak: number;
  wrongGuesses: number;
  maxWrongGuesses: number;
  burned: boolean;
  isAuthenticated: boolean;
  guestRoundsRemaining: number | null;
}

export function SignalScoutStatusBar({
  score,
  signalStreak,
  dailyStreak,
  wrongGuesses,
  maxWrongGuesses,
  burned,
  isAuthenticated,
  guestRoundsRemaining,
}: SignalScoutStatusBarProps) {
  const showGuestTile = guestRoundsRemaining !== null;

  return (
    <Panel id="signal-scout-status" eyebrow="Signal status" title="Mission readout" headingLevel={3}>
      <dl
        aria-label="Game status"
        className={`grid grid-cols-2 gap-2 sm:grid-cols-3 ${showGuestTile ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}
      >
        <ScoreTile score={score} burned={burned} />
        <StatReadout label="Signal Streak" value={String(signalStreak)} accent="purple" />
        <StatReadout label="Daily Scout Streak" value={String(dailyStreak)} accent="cyan" />
        <BadReadsTile wrongGuesses={wrongGuesses} maxWrongGuesses={maxWrongGuesses} />
        {showGuestTile && (
          <StatReadout label="Guest rounds left" value={String(guestRoundsRemaining)} accent="ink" />
        )}
      </dl>
      {!isAuthenticated && (
        <p className="mt-3 text-xs text-ink-subtle">
          Guest streaks last for this visit only. Create a free account to save them and climb the leaderboards.
        </p>
      )}
    </Panel>
  );
}

function ScoreTile({ score, burned }: { score: number | null; burned: boolean }) {
  return (
    <div className="col-span-2 border-t-[3px] border-line pt-2 sm:col-span-3 lg:col-span-1">
      <dt className="ss-label text-ink-subtle">{burned ? "Score, burned out" : "Score"}</dt>
      {burned ? (
        <dd className="ss-display mt-1 text-[clamp(48px,8vw,72px)] text-signal-danger">0</dd>
      ) : score === null ? (
        <dd className="ss-display mt-1 text-[clamp(48px,8vw,72px)] text-ink-muted">--</dd>
      ) : (
        <dd className="ss-display mt-1 text-[clamp(48px,8vw,72px)] text-accent">
          {score.toLocaleString("en-US")}
        </dd>
      )}
    </div>
  );
}

function BadReadsTile({
  wrongGuesses,
  maxWrongGuesses,
}: {
  wrongGuesses: number;
  maxWrongGuesses: number;
}) {
  const pips = Array.from({ length: maxWrongGuesses }, (_, i) => i < wrongGuesses);
  return (
    <div className="border-t-[3px] border-line pt-2">
      <dt className="ss-label text-ink-subtle">Bad Reads</dt>
      <dd className="mt-1 flex items-center gap-2">
        <span aria-hidden="true" className="flex items-center gap-1">
          {pips.map((used, i) => (
            <span
              key={i}
              className={`h-3 w-5 border-2 ${used ? "border-signal-danger-deep bg-signal-danger-deep" : "border-line bg-transparent"}`}
            />
          ))}
        </span>
        <span className="ss-fig text-sm font-semibold text-ink">
          {wrongGuesses} of {maxWrongGuesses}
        </span>
      </dd>
    </div>
  );
}
