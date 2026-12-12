/**
 * The league-wide figures the page opens with.
 *
 * One hero and two secondaries, per the section pattern in
 * docs/completed/team-blueprint/team-blueprint-plan.md section 10. The hero is
 * the figure a reader repeats to their league chat; everything below it is the
 * evidence for it.
 *
 * WHY THESE AND NOT A SCORE. There is no composite here, on purpose, for the
 * reason given in lib/manager-ledger/engine.ts. What a league wants to know is
 * how much has been thrown away, at three scales: whole games, total points,
 * and the share of what was available.
 *
 * BEST BALL. The lineup sets itself, so there is nothing thrown away to count.
 * The tiles say so in one line and show the season's scope instead.
 *
 * A NULL IS PRINTED AS WORDS, NEVER AS A ZERO. `averageEfficiency` comes back
 * null in a league with too few finished weeks for anyone to be ranked.
 */

import type { LedgerHeadline } from "@/lib/manager-ledger/leaders";
import type { LedgerWords } from "./format";

const HERO = "ss-display text-[clamp(56px,8vw,96px)]";
const SECONDARY = "ss-display text-[clamp(36px,5vw,56px)]";

function Tile({
  label,
  value,
  detail,
  hero = false,
}: {
  label: string;
  /** The figure, one text node including its unit. */
  value: string;
  detail: string;
  hero?: boolean;
}) {
  return (
    <div className={`border-t-3 border-line pt-3 ${hero ? "sm:col-span-2" : ""}`}>
      <h3 className="ss-label font-semibold text-ink-muted">{label}</h3>
      <p className={`mt-2 text-ink ${hero ? HERO : SECONDARY}`}>{value}</p>
      <p className="mt-2 text-sm leading-relaxed text-ink-muted">{detail}</p>
    </div>
  );
}

export function LedgerHeadlineTiles({
  headline,
  teamCount,
  words,
}: {
  headline: LedgerHeadline;
  teamCount: number;
  words: LedgerWords;
}) {
  const weeksText = `${headline.gradedWeeks} finished week${headline.gradedWeeks === 1 ? "" : "s"}`;

  if (!words.gradesLineups) {
    return (
      <div className="grid gap-x-8 gap-y-6 sm:grid-cols-4">
        <Tile
          hero
          label="Finished weeks"
          value={String(headline.gradedWeeks)}
          detail="Best ball sets every lineup itself, so this page grades waivers, trades and the draft."
        />
        <Tile
          label="Teams"
          value={String(teamCount)}
          detail="Every team in the league, graded on the same moves."
        />
      </div>
    );
  }

  return (
    <div className="grid gap-x-8 gap-y-6 sm:grid-cols-4">
      <Tile
        hero
        label={words.winsLeftLabel}
        value={String(headline.winsLeftOnBench)}
        detail={
          words.chopped
            ? `Weeks below the cut line that the team's own bench would have survived, in ${weeksText}.`
            : `Losses across ${teamCount} teams that the loser's own bench would have won, in ${weeksText}.`
        }
      />
      <Tile
        label="Points left behind"
        value={headline.pointsLeft.toFixed(1)}
        detail="Every point left on a bench here, added up."
      />
      <Tile
        label="Average started"
        value={
          headline.averageEfficiency === null
            ? "Not ranked yet"
            : `${Math.round(headline.averageEfficiency * 100)}%`
        }
        detail={
          headline.averageEfficiency === null
            ? "No team has enough finished weeks to rank yet."
            : "The share of their roster's points the average manager started."
        }
      />
    </div>
  );
}
