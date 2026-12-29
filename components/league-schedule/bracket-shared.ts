/**
 * What the bracket components share: each bracket's name, the column layout
 * with its connector classes, and the values every game needs to draw.
 */

import type { BracketStyle } from "@/lib/league-schedule/bracket";

export const TITLE: Record<BracketStyle, string> = {
  championship: "Championship bracket",
  toilet: "Toilet bowl",
  consolation: "Consolation bracket",
};

/**
 * Three columns are wider than the content column at lg, so they wait for xl.
 * Below the breakpoint a left rail joins a round's games, ending at the last
 * one; from it the rail goes and the column connectors show. Every class is written out in full, because
 * Tailwind reads whole strings.
 */
export const LAYOUT = {
  lg: {
    list: "space-y-8 lg:grid lg:gap-x-8 lg:space-y-0 lg:[grid-template-columns:repeat(var(--rounds),minmax(15rem,1fr))] lg:[grid-template-rows:auto_1fr_auto]",
    round: "min-w-0 lg:row-span-3 lg:grid lg:[grid-template-rows:subgrid]",
    games:
      "mt-3 space-y-4 lg:grid lg:[grid-template-rows:var(--row-tracks)] lg:space-y-0",
    indent: "ml-1 pl-4 lg:ml-0 lg:pl-0",
    bye: "relative lg:flex lg:items-center lg:py-2",
    cell: "relative lg:flex lg:items-center lg:py-2",
    tick: "absolute -left-4 w-4 border-t-2 border-line lg:hidden",
    stem: "absolute -left-4 top-0 border-l-2 border-line lg:hidden",
    spine: "absolute -left-4 hidden border-l-2 border-line lg:block",
    into: "absolute -left-4 top-1/2 hidden w-4 border-t-2 border-line lg:block",
    out: "absolute -right-4 top-1/2 hidden w-4 border-t-2 lg:block",
  },
  xl: {
    list: "space-y-8 xl:grid xl:gap-x-8 xl:space-y-0 xl:[grid-template-columns:repeat(var(--rounds),minmax(15rem,1fr))] xl:[grid-template-rows:auto_1fr_auto]",
    round: "min-w-0 xl:row-span-3 xl:grid xl:[grid-template-rows:subgrid]",
    games:
      "mt-3 space-y-4 xl:grid xl:[grid-template-rows:var(--row-tracks)] xl:space-y-0",
    indent: "ml-1 pl-4 xl:ml-0 xl:pl-0",
    bye: "relative xl:flex xl:items-center xl:py-2",
    cell: "relative xl:flex xl:items-center xl:py-2",
    tick: "absolute -left-4 w-4 border-t-2 border-line xl:hidden",
    stem: "absolute -left-4 top-0 border-l-2 border-line xl:hidden",
    spine: "absolute -left-4 hidden border-l-2 border-line xl:block",
    into: "absolute -left-4 top-1/2 hidden w-4 border-t-2 border-line xl:block",
    out: "absolute -right-4 top-1/2 hidden w-4 border-t-2 xl:block",
  },
};

export type Layout = (typeof LAYOUT)["lg"];

export type GameContext = {
  sleeperLeagueId: string;
  linkUsername: string | null;
  /** The reader's own roster, or null. */
  ownRosterId: number | null;
  /** Championship seeds by roster. Empty for the losers bracket. */
  seeds: ReadonlyMap<number, number>;
  /** In a toilet bowl, moving on goes down. */
  toilet: boolean;
};
