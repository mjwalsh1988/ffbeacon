/**
 * What a bid's sentences call the team it is priced for.
 *
 * "Your" is said only of the reader's own saved account. The team of a Sleeper
 * account somebody looked up is "this team". Left out, the flag means the
 * reader's own team, which is what every surface without a lookup shows.
 *
 * Only the wording depends on it. No figure does.
 *
 * Pure.
 */

export type TeamWords = {
  /** "your" or "this team's" */
  your: string;
  Your: string;
  /** "you" or "this team" */
  you: string;
  You: string;
  /** The verbs that follow: "you hold", "this team holds". */
  hold: string;
  have: string;
  /** "Your league" or "This league" */
  YourLeague: string;
};

const OWN: TeamWords = {
  your: "your",
  Your: "Your",
  you: "you",
  You: "You",
  hold: "hold",
  have: "have",
  YourLeague: "Your league",
};

const LOOKED_UP: TeamWords = {
  your: "this team's",
  Your: "This team's",
  you: "this team",
  You: "This team",
  hold: "holds",
  have: "has",
  YourLeague: "This league",
};

export function teamWords(ownTeam: boolean | undefined): TeamWords {
  return ownTeam === false ? LOOKED_UP : OWN;
}
