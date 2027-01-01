import { ordinal } from "@/lib/league-team-status";
import type { StoredSteal } from "@/lib/mock-draft/draft-results";
import type { PartEntry } from "../player-parts";

/** One steal as the results page draws it, large (BestSteal) or as a row (StealRow). */
export interface StealEntry {
  steal: StoredSteal;
  /** For the photo, the name and the tags. Undefined when the pick is not on the page. */
  player: PartEntry | undefined;
  /** "10.01" */
  pick: string;
  /** "Team 4, Sam (You)" */
  team: string;
  /** True for the reader's own team. */
  mine: boolean;
  /** The player page. Undefined when it is not known. */
  href: string | undefined;
  /** The last place on the track, the same for every steal listed. */
  most: number;
}

/** "Pick 10.01. Ranked 44th, taken 121st." */
export function stealLine({ steal, pick }: StealEntry): string {
  return `Pick ${pick}. Ranked ${ordinal(steal.rank)}, taken ${ordinal(steal.place)}.`;
}
