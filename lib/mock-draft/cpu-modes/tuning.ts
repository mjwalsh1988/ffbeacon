/**
 * The admin rules for the numbers in a mode's profile.
 *
 * Owns the label, help and allowed range of each one, written once for every mode in
 * the list. The path starts with "modes." and the mode's slug, so a change to one
 * mode never moves another. Pure.
 */

import type { WeightRule } from "../cpu-weights";
import { CPU_SIGNALS, SIGNAL_IDS } from "../cpu-signals";
import type { CpuMode, LineupStage } from "./types";

type ProfileRule = Omit<WeightRule, "path" | "group" | "part"> & { key: string };

const STAGE_WORDS: Record<LineupStage, string> = {
  open: "before the lineup is full",
  filled: "once the lineup is full",
};

const share = (key: string, label: string, help: string, min = 0, max = 1): ProfileRule => ({ key, label, help, min, max });
const whole = (key: string, label: string, help: string, min: number, max: number): ProfileRule => ({
  key,
  label,
  help,
  min,
  max,
  whole: true,
});

const SCORING_RULES: ProfileRule[] = (["open", "filled"] as const).flatMap((stage) =>
  SIGNAL_IDS.filter((id) => (CPU_SIGNALS[id].stages as readonly string[]).includes(stage)).map((id) => ({
    key: `scoring.${stage}.${id}`,
    label: `Weight of ${CPU_SIGNALS[id].words}, ${STAGE_WORDS[stage]}`,
    help: "0 ignores it. A higher number counts it for more.",
    min: 0,
    max: 2,
  })),
);

/** The rules under one heading. */
const PARTS: readonly { id: string; title: string; rules: readonly ProfileRule[] }[] = [
  { id: "scoring", title: "What it weighs", rules: SCORING_RULES },
  {
    id: "injuries",
    title: "Injuries",
    rules: [
      share("availability.severe", "Worth left with a long injury", "For a player listed out with an injury such as an ACL or Achilles. 0.6 takes 40 percent off."),
      share("availability.severeOlder", "Worth left with a long injury at 27 or older", "Running backs count from 25."),
      share("availability.out", "Worth left when listed out", "For any other player listed IR, Out or PUP during a season."),
      share("availability.minor", "Worth left with a small injury", "Questionable, doubtful, or out late in a season with an injury that heals before the next. 1 ignores it."),
      share("availability.highRisk", "Worth left with a high risk flag", "For players with the high risk injury flag."),
      share("availability.repeat", "Worth left with a repeat injuries flag", "For players with the repeat injuries flag."),
      share("availability.unknown", "Worth left when injuries are not known", "For a player whose injuries could not be read."),
      whole("maxOut.early", "Most players listed out early in the draft", "The team passes on any more until later. How many rounds are early is under Draft length and season.", 0, 30),
      whole("maxOut.total", "Most players listed out in the whole draft", "More are allowed in a long draft. How many is under Draft length and season.", 0, 30),
    ],
  },
  {
    id: "age",
    title: "Age and rookie picks",
    rules: [
      share("age.from", "Age the age number starts", "Players this age and older.", 20, 45),
      share("age.fromRb", "Age it starts for running backs", "Running backs this age and older.", 20, 45),
      share("age.factor", "Worth of an older player", "1 is no change. 0.85 takes 15 percent off. 1.075 adds 7.5 percent.", 0, 2),
      share("rookiePicks.factor", "Worth of a rookie pick", "1 is no change. Above 1 makes rookie picks more wanted.", 0, 3),
      share("rookiePicks.maxShare", "Most rookie picks, as a share of rounds", "0.2 means up to 20 percent of the team's picks."),
      whole("rookiePicks.maxWhileOpen", "Most rookie picks before the lineup is full", "While a starting spot is empty.", 0, 30),
    ],
  },
  {
    id: "mind",
    title: "Falling players and its own opinion",
    rules: [
      share("fallBonus", "Extra worth of a player who falls", "0.2 adds up to 20 percent once he is 16 picks past his price. 0 ignores it."),
      share("fallNeedsProduction", "Points a falling player needs", "0 is any player. 0.7 means only one who fills an empty starting spot and outscores 70 percent of the other options."),
      share("reachRounds", "Rounds ahead of his price a player may go", "Ahead of both his rank and ADP. Half of it in round 1. A pick the lineup forces is not held back.", 0.5, 10),
      share("lastCall", "Extra need when good starters are about to run out", "For a quarterback or tight end the team still has to start. 0 ignores it.", 0, 2),
      share("patience", "Patience at quarterback and tight end", "0.6 takes about 60 percent off one who is not a star, on average, while good ones should be left later. Each team strays a lot from it, up to 90 percent off. 0 never waits."),
      share("runTrigger", "Picks that start a run", "At quarterback or tight end, among the last round of picks. From here the team waits less. Each team strays from it. Stars do not count.", 1, 32),
      share("taste", "How much teams differ on a player", "0.24 moves a player's worth by up to 25 percent, by team. 0 makes teams on this mode agree.", 0, 0.3),
      share("positionLean", "How much teams lean toward a position", "0.14 moves a position's worth by up to 21 percent, by team. 0 gives no lean.", 0, 0.3),
      share("topFall", "Rounds a first round player may fall", "Past his rank. The next team then takes him, unless he is hurt or high risk. It differs by player and room, by the number under Judging players.", 0.1, 30),
      share("longFall", "Rounds any other player may fall", "Past the later of his rank and ADP. The next team with room for him then takes him, unless he is hurt or high risk.", 1, 30),
      share("minShareOfBest", "Lowest worth drawn, as a share of the best option", "0.8 leaves out anyone worth under 80 percent of the best option."),
    ],
  },
  {
    id: "roster",
    title: "Roster shape",
    rules: [
      share("roster.rbLean", "Lean toward running backs", "0 follows the starting lineup. 0.05 moves 5 percent of the roster from receiver to running back.", -0.5, 0.5),
      share("roster.surplusFactor", "Worth of a player past the target at his position", "Applied again for each extra player. 1 ignores it."),
      share("roster.backupFactor", "Worth of an early backup quarterback or tight end", "While a starting spot is empty. Under 1, he is also only taken as a bargain. 1 ignores it."),
      share("roster.sameTeamFactor", "Worth of a third player at one position from one NFL team", "Applied again for a fourth. 1 ignores it."),
      share("roster.benchRunFactor", "Worth of a bench quarterback or tight end right after another", "Applied again for each such pick in a row, and once more for the same position. 1 ignores it."),
      share("roster.benchRunFall", "Rounds he must fall to be taken anyway", "Past both his rank and ADP. The markdown above is then dropped.", 0, 30),
      share("roster.backReceiverRatio", "Most bench players at one of running back and receiver for each at the other", "2 means a bench never pushes a team past twice as many of one as the other.", 1, 30),
      whole("roster.benchFloor", "Bench players kept at running back and receiver", "Fewer in a short draft. 0 sets no floor.", 0, 5),
      whole("roster.extra", "Players allowed past the target at a position", "The position is closed to the team after that.", 0, 30),
    ],
  },
];

/** The headings inside a mode on the admin page, in order. */
export const MODE_PARTS: readonly { id: string; title: string }[] = PARTS.map(({ id, title }) => ({ id, title }));

/** Every number of one mode, for the admin form and its checks. */
export function modeRules(mode: Pick<CpuMode, "slug" | "label">): WeightRule[] {
  return PARTS.flatMap((part) =>
    part.rules.map(({ key, label, ...rule }) => ({
      ...rule,
      path: `modes.${mode.slug}.${key}`,
      label: `${mode.label}: ${label.charAt(0).toLowerCase()}${label.slice(1)}`,
      group: `modes.${mode.slug}`,
      part: part.id,
    })),
  );
}
