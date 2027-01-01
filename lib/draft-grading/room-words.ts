/**
 * The sentences of a written grade review that compare a team with its room.
 *
 * Owns how far a draft was above or below the room average, where a team ranks for
 * the value of its picks, and which of those a review may say. A value total means
 * little to a drafter, and nearly every team gains on the market price, so none of
 * these sentences prints one (plan 21.4 item 30).
 *
 * Every sentence comes from the stored scores, so a grade saved with older words is
 * reworded when it is read, by the same code that words a new one. The review itself is
 * put together in lib/on-the-clock/draft-grade.ts.
 *
 * Pure and safe in the browser.
 */

export type RoomSide = "above" | "close" | "below";

/** A score this near the room average, as a percent of it, is called close to it. */
const CLOSE_PERCENT = 3;

export function ordinalWord(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  if (mod10 === 1) return `${n}st`;
  if (mod10 === 2) return `${n}nd`;
  if (mod10 === 3) return `${n}rd`;
  return `${n}th`;
}

interface Standing {
  /** Null when the average and the place point different ways, as one very bad draft can make them. */
  side: RoomSide | null;
  percent: number;
  rank: number;
  higher: number;
  /** Other teams with the same score. */
  same: number;
  lower: number;
}

/**
 * `scores` holds every team's score, this one included. Strict, so two teams tied
 * across the middle take no side: one of them is shown in the bottom half.
 */
function standing(score: number, scores: readonly number[]): Standing {
  const average = scores.reduce((sum, value) => sum + value, 0) / scores.length;
  const percent = average > 0 ? Math.round((Math.abs(score - average) / average) * 100) : 0;
  const higher = scores.filter((value) => value > score).length;
  const lower = scores.filter((value) => value < score).length;
  const same = scores.length - higher - lower - 1;
  const place = { percent, rank: higher + 1, higher, same, lower };
  if (percent < CLOSE_PERCENT) return { ...place, side: "close" };
  const side = score > average ? "above" : "below";
  const agrees = side === "above" ? lower > higher : higher > lower;
  return { ...place, side: agrees ? side : null };
}

/** The side a review may take. Null when the average and the place disagree. */
export function roomSide(score: number, scores: readonly number[]): RoomSide | null {
  return standing(score, scores).side;
}

const teams = (count: number) => (count === 1 ? "1 team" : `${count} teams`);

/** How the whole draft compares with the room. Empty with nobody to compare with. */
export function averageSentence(score: number, scores: readonly number[]): string {
  if (scores.length < 2) return "";
  const { side, percent, higher, same, lower } = standing(score, scores);
  if (side === "close") return "This draft is close to the room average.";
  // True whichever way the average points, and it takes no side.
  if (side === null) {
    const tied = same > 0 ? `, ${teams(same)} scored the same` : "";
    return `${teams(higher)} scored higher${tied} and ${teams(lower)} scored lower.`;
  }
  return `This draft scored ${percent}% ${side} the room average.`;
}

/** How a team's picks compare with the room for value, from the scores of that part. */
export function valueSentence(score: number, scores: readonly number[]): string {
  if (scores.length < 2) return "No other team has a pick to compare for value.";
  const { side, rank, same } = standing(score, scores);
  if (side === "close") return "The value of their picks is close to the room average.";
  const place = `${same > 0 ? "Tied for" : "Ranks"} ${ordinalWord(rank)} of ${scores.length} for the value of their picks`;
  return side === null ? `${place}.` : `${place}, ${side} the room average.`;
}

/**
 * True when a sentence states a place in the other half of the room from the side the
 * whole draft takes, such as a top team's lineup ranked 12th of 12. A score can be
 * close to its average, or take no side, and still rank there. `teamCount` is for a
 * sentence that does not say how many teams it ranks against.
 */
export function placeContradicts(evidence: string, side: "above" | "below", teamCount: number): boolean {
  // "in the room" is how a stored mock draft words the lineup place.
  const found = /(\d+)(?:st|nd|rd|th) (?:in the (?:league|room)|of (\d+) for)/.exec(evidence);
  if (!found) return false;
  // Above zero is the bottom half, below zero the top half.
  const half = Number(found[1]) * 2 - (Number(found[2] ?? teamCount) + 1);
  return side === "above" ? half > 0 : half < 0;
}

/** The team's best pick for value. The mock draft headline takes this same sentence out. */
export function bestPickSentence(pick: { playerName: string; pickNo: number }): string {
  return `Their best pick for value was ${pick.playerName} at pick ${pick.pickNo}.`;
}

export function worstPickSentence(pick: { playerName: string; pickNo: number }): string {
  return `The one to argue about is ${pick.playerName} at pick ${pick.pickNo}, a spot that was worth more than the player.`;
}

export function futurePicksSentence(count: number, percentOfTeam: number): string {
  if (count === 0) return "Holds no future picks.";
  return `Holds ${count} future ${count === 1 ? "pick" : "picks"}, ${percentOfTeam}% of the value of their whole team.`;
}

export function tradesSentence(total: number, trades: number): string {
  const result = Math.round(total) === 0 ? "even" : total > 0 ? "ahead" : "behind";
  return `Came out ${result} on value across ${trades} ${trades === 1 ? "trade" : "trades"}.`;
}

/** The side a stored trades sentence takes. */
export function tradesSide(evidence: string): RoomSide {
  if (evidence.startsWith("Came out ahead")) return "above";
  return evidence.startsWith("Came out behind") ? "below" : "close";
}

/** The note after the value sentence that says some picks were not graded, if there is one. */
export function ungradedNoteOf(evidence: string): string {
  return /Graded on \d+ of \d+ picks; .*$/.exec(evidence)?.[0] ?? "";
}

/** Older stored sentences about future picks and trades printed raw value. Any other text is left alone. */
export function withoutRawValue(evidence: string): string {
  const future = /^Holds (\d+) future picks? worth [\d,]+, (-?\d+)% of everything they own\.$/.exec(evidence);
  if (future) return futurePicksSentence(Number(future[1]), Number(future[2]));
  const trade = /^Came out ([\d,]+) points (ahead|behind) across (\d+) trades?\.$/.exec(evidence);
  if (!trade) return evidence;
  const total = Number(trade[1].replaceAll(",", "")) * (trade[2] === "ahead" ? 1 : -1);
  return tradesSentence(total, Number(trade[3]));
}
