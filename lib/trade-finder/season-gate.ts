/**
 * Whether a league still has a season that a suggested trade could help. Pure.
 *
 * Dynasty and keeper leagues stay open after the deadline and the last game:
 * trading for next year is the point of them.
 */

/**
 * The last week any one-year league plays. A final can be played in week 18, so
 * the season is over only once that week has ended (the week passed in moves on
 * after a week's last kickoff day).
 */
const LAST_PLAYED_WEEK = 18;

export type TradeSeasonGate =
  | { state: "open" }
  | { state: "deadline-passed"; deadlineWeek: number }
  | { state: "season-over" }
  | { state: "chopped-out"; outWeek: number };

export function tradeSeasonGate(input: {
  /** The reader's elimination week, already null outside a chopped league. */
  outWeek: number | null;
  /** Dynasty or keeper. */
  carriesOver: boolean;
  /** The league outcome phase is complete. */
  complete: boolean;
  /** The NFL week now, never clamped to the regular season. */
  week: number;
  /** Sleeper's `settings.trade_deadline`. 0 and 99 mean no deadline. */
  tradeDeadline: unknown;
}): TradeSeasonGate {
  if (input.outWeek !== null) return { state: "chopped-out", outWeek: input.outWeek };
  if (input.carriesOver) return { state: "open" };
  if (input.complete || input.week > LAST_PLAYED_WEEK) return { state: "season-over" };
  const deadline = Number(input.tradeDeadline);
  if (deadline >= 1 && deadline <= 18 && deadline < input.week) {
    return { state: "deadline-passed", deadlineWeek: deadline };
  }
  return { state: "open" };
}

/** What to say in place of suggestions, or null when the gate is open. */
export function tradeGateCopy(
  gate: TradeSeasonGate,
): { title: string; body: string; error: string } | null {
  switch (gate.state) {
    case "open":
      return null;
    case "deadline-passed": {
      const title = "The trade deadline has passed";
      const body = `Trades closed after week ${gate.deadlineWeek}, so there are no deals to suggest in this league. You can still build one to see how it grades.`;
      return { title, body, error: body };
    }
    case "season-over": {
      const body = "There are no games left for a trade to help with in this league.";
      return { title: "This season is over", body, error: body };
    }
    case "chopped-out": {
      const title = `You were chopped in week ${gate.outWeek}`;
      const body = "Your season in this league is over, so there are no trades to suggest.";
      return { title, body, error: `${title}. ${body}` };
    }
  }
}
