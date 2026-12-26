import { Panel } from "@/components/dashboard-panel";
import { fmtPoints, ordinal } from "@/components/league-schedule/format";
import { buildSosRows, type InsightWeek } from "@/lib/league-schedule/insights";
import { scheduleTableIsEmpty } from "@/lib/league-schedule/notices";
import type { ScheduleBoard } from "@/lib/league-schedule/types";
import { ownerLine } from "@/lib/team-label";

// The ready state has no line here: its meaning is the visible table caption.
const SOS_HELPER: Record<Exclude<ScheduleBoard["sosState"], "ready">, string> = {
  "season-over":
    "The regular season is over, so there are no games left to rank. The schedule each team played is below.",
  "no-schedule": "Sleeper has not published the remaining games for this league yet.",
  "not-scored":
    "Power Pulse has not scored this league yet, so there is nothing to rank for the games left.",
};

/**
 * Strength of schedule, both directions, with the direction stated.
 *
 * "SOS rank 1" means the hardest schedule on half the fantasy internet and the
 * easiest on the other half, so the panel says which one it means before the
 * first row rather than leaving a reader to infer it from the points column.
 */
export function SosPanel({
  board,
  insightWeeks,
}: {
  board: ScheduleBoard;
  insightWeeks: InsightWeek[];
}) {
  const rows = buildSosRows(board.teams, insightWeeks);
  // With nothing left to rank, the table is the schedule already played.
  const ready = board.sosState === "ready";
  const ranked = [...rows].sort((a, b) =>
    ready
      ? (a.remainingRank ?? Infinity) - (b.remainingRank ?? Infinity)
      : (a.playedRank ?? Infinity) - (b.playedRank ?? Infinity),
  );

  return (
    <Panel
      eyebrow="Who has it hardest"
      title="Strength of schedule"
      helper={board.sosState === "ready" ? undefined : SOS_HELPER[board.sosState]}
    >
      {ranked.length === 0 ? (
        <p className="text-sm leading-relaxed text-ink-muted">
          No rosters stored for this league yet, so there is nothing to rank.
        </p>
      ) : scheduleTableIsEmpty(board.sosState, ranked) ? (
        <p className="text-sm leading-relaxed text-ink-muted">
          No game has a final score yet, so there is no schedule to compare.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption
              className={
                ready ? "pb-3 text-left text-[15px] leading-relaxed text-ink-muted" : "sr-only"
              }
            >
              {ready ? (
                <>
                  <span className="sr-only">Every team by strength of schedule. </span>
                  Left is opponent points per week in games to come. Played is the rank of the
                  schedule so far. Rank 1 is the hardest.
                </>
              ) : (
                "Every team by the schedule already played. Columns: team, and the rank of that schedule. Rank 1 is the hardest."
              )}
            </caption>
            <thead className="text-left text-xs font-semibold uppercase tracking-wide text-ink-subtle">
              <tr>
                {ready && (
                  <th scope="col" className="py-2 pr-2">
                    Rank
                  </th>
                )}
                <th scope="col" className="py-2 pr-2">
                  Team
                </th>
                {ready && (
                  <th scope="col" className="py-2 pr-2 text-right">
                    Left
                    <span className="sr-only">: opponent points per week, games left</span>
                  </th>
                )}
                <th scope="col" className="py-2 text-right">
                  Played
                  <span className="sr-only">: rank of the schedule already played</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {ranked.map((row) => (
                <tr key={row.sleeperRosterId}>
                  {ready && (
                    <td className="py-2 pr-2 font-mono text-xs tabular-nums text-ink-muted">
                      {row.remainingRank === null ? (
                        // Words, not an abbreviation. The two cells beside this
                        // one say "No games left" and "No games", and "n/a" is
                        // the odd one out for a reader listening to the row:
                        // screen readers voice it as "na", as "n slash a",
                        // or letter by letter, depending on which one is running.
                        <span className="font-sans text-xs font-normal text-ink-subtle">
                          No rank
                        </span>
                      ) : (
                        row.remainingRank
                      )}
                    </td>
                  )}
                  <th
                    scope="row"
                    className="max-w-[10rem] py-2 pr-2 text-left text-xs font-semibold text-ink"
                  >
                    <span className="block truncate">{row.teamName}</span>
                    {ownerLine(row.teamName, row.ownerHandle) && (
                      <span className="block truncate text-xs font-normal text-ink-subtle">
                        {ownerLine(row.teamName, row.ownerHandle)}
                      </span>
                    )}
                  </th>
                  {ready && (
                    <td className="py-2 pr-2 text-right font-mono text-xs tabular-nums text-ink">
                      {row.remainingPoints === null ? (
                        <span className="font-sans text-xs font-normal text-ink-subtle">
                          No games left
                        </span>
                      ) : (
                        <span>{fmtPoints(row.remainingPoints)}</span>
                      )}
                    </td>
                  )}
                  <td className="py-2 text-right font-mono text-xs tabular-nums text-ink-muted">
                    {row.playedRank === null ? (
                      <span className="font-sans text-xs font-normal text-ink-subtle">
                        No games
                      </span>
                    ) : (
                      <span>
                        {ordinal(row.playedRank)}
                        <span className="sr-only">{" "}hardest</span>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
