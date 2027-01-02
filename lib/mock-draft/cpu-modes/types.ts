/**
 * What a computer team mode is.
 *
 * Owns the shape of a mode and of its profile. A mode is one object in one file in
 * this folder, listed once in list.ts. The engine (cpu.ts) reads the profile and
 * never asks which mode it has. Pure.
 */

import type { SignalId } from "../cpu-signals";
import type { DraftKindSlug } from "../types";

/** open: a starting spot is empty. filled: every starting spot has a player. */
export type LineupStage = "open" | "filled";

export type SignalWeights = Partial<Record<SignalId, number>>;

/** Every number a mode drafts by. An admin can change each one for each mode. */
export interface CpuModeProfile {
  /** How much each signal counts. Left out means 0, which switches the signal off. */
  scoring: Readonly<Record<LineupStage, SignalWeights>>;
  /** The share of a player's worth that is left, by injury. 1 ignores it. */
  availability: {
    /** Listed out with an injury that takes most of a year, such as an ACL. */
    severe: number;
    /** The same for an older player: 27, or 25 for a running back. */
    severeOlder: number;
    /** Listed IR, Out or PUP with anything else. */
    out: number;
    /** Questionable or doubtful, or out with an injury that heals before the season. */
    minor: number;
    /** Injury level 3. */
    highRisk: number;
    /** Injury level 2. */
    repeat: number;
    /** We could not read his injuries. Never treated as healthy. */
    unknown: number;
  };
  /**
   * The most players listed out: in the early rounds, and over a draft of usual length.
   * The second grows in a longer one. The draft kind says what is early and long.
   */
  maxOut: { early: number; total: number };
  /** Worth is multiplied by factor from this age on. Under 1 marks down, over 1 marks up. */
  age: { from: number; fromRb: number; factor: number };
  rookiePicks: {
    /** Multiplies a rookie pick's value. */
    factor: number;
    /** Most of the team's picks, as a share of all rounds. */
    maxShare: number;
    /** Most while a starting spot is open. */
    maxWhileOpen: number;
  };
  /** The most a player's worth rises when he falls past his rank and ADP. 0.2 is 20 percent. */
  fallBonus: number;
  /**
   * 0 gives the bonus to any healthy player who falls. Above 0, only to one who fills an
   * open starting spot and outscores this share of the other options this season.
   */
  fallNeedsProduction: number;
  /**
   * Rounds ahead of both his rank and his ADP a player may be taken. A person who wants
   * someone that far down the list knows he can wait. Half as many in round 1. Forced picks
   * and rookie picks are free.
   */
  reachRounds: number;
  /**
   * Added to need for a quarterback or tight end when the team has an empty starting spot
   * there and the good ones are about to run out. 0 is off.
   */
  lastCall: number;
  /**
   * Share of a quarterback's or tight end's worth held back while the team can wait for
   * one (patience.ts). Each team strays up to 80 percent from it, and the
   * whole room strays by the roomPatienceSpread weight. 0 is off.
   */
  patience: number;
  /** Of the last round of picks, how many at a position make a run this team joins. Stars are not counted. */
  runTrigger: number;
  /** How far this team's opinion of a player strays. 0.24 is up to 25 percent, where it is held. */
  taste: number;
  /** How far a team leans toward some positions for the whole draft. 0.14 is up to 21 percent. */
  positionLean: number;
  /**
   * Rounds a first round player may fall past his FF Beacon rank. The next team then takes
   * him, unless he is hurt or high risk. Halfway between his rank and ADP must be in round 1.
   * The topFallSpread weight varies it by room and player.
   */
  topFall: number;
  /** The same for anyone else, in rounds past the later of his rank and his ADP. */
  longFall: number;
  /** Options worth less than this share of the best one are left out of the draw. */
  minShareOfBest: number;
  roster: {
    /** Added to the share of running backs the lineup calls for. */
    rbLean: number;
    /** Worth is multiplied by this for each player at or past the target. 1 is no markdown. */
    surplusFactor: number;
    /**
     * Worth of a quarterback or tight end past the lineup's own spots, while a starting spot
     * is open. Under 1, one with nowhere to start is also left out of the draw, so only a
     * real bargain gets him taken. 1 is no rule.
     */
    backupFactor: number;
    /** Bench players at running back and at receiver a team ends with at least. 0 is no floor. */
    benchFloor: number;
    /** Players a team may take past the target before the position is closed to it. */
    extra: number;
    /** Worth is multiplied by this for each player past the second at one position from one NFL team. */
    sameTeamFactor: number;
    /**
     * Worth of a quarterback or tight end who would sit on the bench, right after a pick
     * at either. Applied again for each such pick in a row, and once more for the same
     * position. 1 is no markdown.
     */
    benchRunFactor: number;
    /** The markdown above is dropped once he falls this many rounds past his rank and ADP. */
    benchRunFall: number;
    /** On the bench, the most running backs for each receiver, and receivers for each running back. */
    backReceiverRatio: number;
  };
}

/** How the mode's tag is drawn. The classes are in plan-tag.tsx. */
export type CpuModeLook = "ink" | "plain" | "violet" | "lamp" | "dashed";

export interface CpuMode {
  /** Stored with the team. Never change it: lower case letters, digits, hyphens or underscores. */
  slug: string;
  label: string;
  /** One plain sentence for the room owner. */
  meaning: string;
  /** The admin page's line about it. */
  adminNote: string;
  look: CpuModeLook;
  /** The draft kinds that offer it, and which of their formats. */
  offeredIn: { kinds: readonly DraftKindSlug[]; formats: "all" | readonly string[] };
  /** Given to random teams. */
  inRandomDeal: boolean;
  /**
   * The fewest and most computer teams on this mode, kept by the random deal when a
   * room has two or more. Teams the room owner set count toward both and are never
   * changed. Left out means no limit. min must not be above max.
   */
  dealLimits?: { min?: number; max?: number };
  /** Used for a team the computer takes over mid-draft. One mode per draft kind. */
  takeover: boolean;
  profile: CpuModeProfile;
}
