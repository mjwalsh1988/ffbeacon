/**
 * How thin a position is running in a room (design spec 3, 3A.2).
 *
 * Owns the level of each position, its words, and the one spoken line when a position the
 * reader still needs gets thinner. The counts come from positionSupply in starter-need.ts,
 * the same ones the computer teams go by. The limits are measured on simulated drafts
 * (scripts/mock-draft-reads-sim.ts). Pure.
 */

import { positionHeading, positionNoun } from "@/lib/site";
import type { RosterPosition } from "./roster-shape";
import type { PositionSupply } from "./starter-need";

export type SupplyLevel = "set" | "plenty" | "thin" | "last" | "none";

export const SUPPLY_WORDS: Record<SupplyLevel, string> = {
  set: "All teams set",
  plenty: "Plenty",
  thin: "Running thin",
  last: "Last one",
  none: "None left",
};

/** Thin is this many good players or fewer for each open spot. */
const THIN_RATIO = 1.25;
/** And no more good players than this share of every spot in the league. */
const THIN_SHARE = 0.5;

export function supplyLevel(
  { good, owed, started }: PositionSupply,
  { ratio, share }: { ratio: number; share: number } = { ratio: THIN_RATIO, share: THIN_SHARE },
): SupplyLevel {
  if (owed === 0) return "set";
  if (good === 0) return "none";
  if (good === 1) return "last";
  return good <= owed * ratio && good <= started * share ? "thin" : "plenty";
}

const spotWords = (count: number) => `${count} ${count === 1 ? "spot" : "spots"}`;
export const goodLeftWords = (good: number) => `${good} good left`;
export const openSpotWords = (owed: number) => `${spotWords(owed)} open`;

const WARNS: readonly SupplyLevel[] = ["thin", "last", "none"];

function warningText({ position, good, owed }: PositionSupply, level: SupplyLevel): string {
  const many = positionHeading(position);
  if (level === "thin") return `${many} are running thin. ${good} good ones left and ${spotWords(owed)} to fill.`;
  if (level === "last") return `One good ${positionNoun(position)} is left and ${spotWords(owed)} to fill.`;
  return `No good ${positionNoun(position, "plural")} are left.`;
}

/** One position at one level. The room says each key at most once, also after an undo. */
export interface SupplyPart {
  once: string;
  text: string;
}

export const supplyText = (parts: readonly SupplyPart[]) =>
  `${parts.map((part) => part.text).join(" ")} You still need ${parts.length === 1 ? "one" : "them"}.`;

/** The positions that just got thinner and that the reader still needs, one part for each. */
export function supplyWarning(
  before: readonly PositionSupply[],
  after: readonly PositionSupply[],
  /** Positions where the reader has a required starting spot open. */
  needed: ReadonlySet<RosterPosition>,
): SupplyPart[] {
  const old = new Map(before.map((supply) => [supply.position, supplyLevel(supply)]));
  return after.flatMap((supply) => {
    const level = supplyLevel(supply);
    const rank = WARNS.indexOf(level);
    const was = old.get(supply.position);
    return rank < 0 || !needed.has(supply.position) || (was && WARNS.indexOf(was) >= rank)
      ? []
      : [{ once: `supply-${supply.position}-${level}`, text: warningText(supply, level) }];
  });
}
