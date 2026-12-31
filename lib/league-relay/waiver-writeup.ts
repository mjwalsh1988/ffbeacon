/**
 * The waiver and free agent writeups: the single review, and the run digest.
 *
 * WHY THIS IS NOT A SMALL TRADE WRITEUP. A trade is two rosters changing at
 * once and is worth a Monte Carlo season on both sides. A waiver claim is one
 * player arriving, and there are twenty of them on a Wednesday morning. Running
 * the season simulation per claim would put a minute of compute behind the
 * fifteen-minute cron for a message whose whole content is "he is a backup, and
 * they paid 41% of their budget for him".
 *
 * So this is built from figures that are already stored: what the player is
 * projected to score under THIS league's own scoring, what the market thinks of
 * him and which way that has moved this month, what was paid, and who paid it.
 * Every one of those is a single indexed read, and together they say more about
 * a waiver claim than a simulation would.
 *
 * THE COMMENTARY IS ABOUT THE TEAM, NOT JUST THE PLAYER. On top of those figures
 * ./waiver-fit.ts rebuilds the claiming roster's best lineup for the next few
 * weeks with and without the move, which is what says whether the pickup starts,
 * covers a bye or an injury, sits on the bench, or leaves the team worse. The
 * praise and the roast follow that, through ./wire-commentary.ts. The facts
 * (who, what, for how much) open the post; the rest is the take.
 *
 * TWO SHAPES, AND THE RUN SIZE PICKS ONE. A quiet run gets a real review per
 * claim. A busy one gets a single digest that lists every move, because eleven
 * separate embeds is a wall and the one claim worth reading about is buried in
 * the middle of it. Nothing is dropped from the digest list: the whole point of
 * it is that a reader sees all eleven without scrolling past all eleven.
 *
 * FAAB IS THE JOKE AND FAAB IS ALSO THE INFORMATION. A bid is the only moment
 * in a fantasy season where a manager states a number out loud, and it is
 * therefore the only number that can be held against them. Both shapes state
 * the bid as a share of what they had, which is the version that stings.
 *
 * Pure: takes plain data, returns a Writeup.
 */

import { isDefender } from "@/lib/site";
import { say } from "./commentary";
import type { RelayLeague, RelayTeam, Writeup, WriteupField } from "./types";
import type { WaiverFit } from "./waiver-fit";
import {
  BEST_MOVE,
  BIG_BID_BENCH,
  BIG_BID_COVER,
  CHEAP_COVER,
  BIG_BID_STARTER,
  REAL_GAIN,
  REAL_LOSS,
  STEAL,
  WORST_BID,
  WORST_LOSS,
  benchDropLine,
  digestTag,
  fitKind,
  wireFitLines,
} from "./wire-commentary";
import {
  Voice,
  bandFromRank,
  describeBand,
  listOf,
  ordinal,
  pulseFieldSize,
  standingClause,
  type Line,
} from "./voice";
import { endSentence } from "@/lib/end-sentence";

/** One player in a waiver move, with everything cheap we know about him. */
export interface WaiverPlayer {
  name: string;
  position: string;
  nflTeam: string | null;
  /** Sleeper's designation, verbatim. Null when healthy. */
  injuryStatus: string | null;
  /** Projected points per week under the league's own scoring. Null = unpublished. */
  projectedPoints: number | null;
  /** Market value in the league's format. Null when the source does not cover him. */
  value: number | null;
  /** 30-day move in that value, as a percentage. Null without enough history. */
  change30dPct: number | null;
  /** Positional rank by value among rostered players, when known. */
  positionRank: number | null;
}

/** One move, in the shape both the review and the digest read from. */
export interface WaiverMove {
  team: RelayTeam;
  /** Power Pulse rank for the moving team. Null when the league has no cache. */
  pulseRank: number | null;
  kind: "waiver" | "free_agent";
  added: WaiverPlayer[];
  dropped: WaiverPlayer[];
  /** Arrivals and departures with no player row. The digest says so in words. */
  unknownAdded?: number;
  unknownDropped?: number;
  /** FAAB spent, in the league's own budget units. Null on a free agent pickup. */
  faabSpent: number | null;
  week: number | null;
  /** Seeds this move's own voice, so a review reads the same on every render. */
  seedKey: string;
  /**
   * What the move did to this roster's best lineup over the next few weeks, from
   * ./waiver-fit.ts. Null or absent when the roster could not be projected; the
   * review then judges the player alone and makes no claim about the team.
   */
  fit?: WaiverFit | null;
  /** Arrivals who went straight onto injured reserve or the taxi squad. */
  parked?: string[];
}

export interface WaiverWriteupInput extends WaiverMove {
  league: RelayLeague;
  /** The league's full FAAB budget, for the share arithmetic. Null when not a FAAB league. */
  faabBudget: number | null;
  /** What the median winning bid in this league has been this season. Null with no history. */
  faabMedian: number | null;
  /**
   * True when rosters carry into next season, from the league's derived format
   * (see resolveRelayContext). A player who does not start yet is then a stash
   * rather than a wasted roster spot.
   */
  isDynasty?: boolean;
  /** The weakest starting position on this roster by projected output. Null without projections. */
  weakestPosition: string | null;
  snark: number;
  showNumbers: boolean;
  url: string | null;
}

const ADD_OPENERS: Line[] = [
  { heat: 0, text: "A move on the wire." },
  { heat: 0, text: "A roster has changed." },
  { heat: 0.2, text: "Somebody saw something they liked." },
  { heat: 0.3, text: "Somebody was up early." },
  { heat: 0.3, text: "A claim has gone through." },
  { heat: 0.4, text: "This week's wire activity, for the record." },
  { heat: 0.5, text: "The waiver wire has claimed another victim, possibly the person who used it." },
  { heat: 0.5, text: "Somebody has done their homework, or has done something." },
  { heat: 0.6, text: "A decision was made. We are here to examine it." },
  { heat: 0.7, text: "Alert the group chat." },
  { heat: 0.8, text: "Somebody has decided this is the week it turns around." },
  { heat: 0, text: "Wire news." },
  { heat: 0.2, text: "Fresh face on a roster." },
  { heat: 0.3, text: "Somebody went shopping." },
  { heat: 0.4, text: "Somebody read the injury report before everybody else." },
  { heat: 0.6, text: "A bold claim, in more ways than one." },
];

const CUT_OPENERS: Line[] = [
  { heat: 0, text: "A roster spot has been freed up." },
  { heat: 0.2, text: "A drop, with nothing coming the other way." },
  { heat: 0.3, text: "Somebody has cleared a seat." },
  { heat: 0.4, text: "Somebody has decided they have seen enough." },
  { heat: 0.5, text: "The patience ran out this week." },
  { heat: 0.6, text: "A quiet cut, made without ceremony." },
  { heat: 0.7, text: "A player has been released into the wild, unloved and unclaimed." },
  { heat: 0.8, text: "Somebody finally admitted it was not going to happen." },
  { heat: 0, text: "A cut." },
  { heat: 0.3, text: "One less name on a roster." },
  { heat: 0.5, text: "It was fun while it lasted. It was not that fun." },
];

/** Lines about a bid that is large relative to the budget. */
const OVERPAY_LINES: Line[] = [
  { heat: 0.3, text: "That is a lot of budget for a bench spot." },
  { heat: 0.3, text: "That is real money, in a season with a lot of weeks left." },
  { heat: 0.4, text: "The bid says more than the player does." },
  { heat: 0.5, text: "Somebody wanted to be certain, and paid for certainty." },
  { heat: 0.6, text: "That is the kind of bid you make and then do not mention in the group chat." },
  { heat: 0.7, text: "Nobody was bidding against them. Probably." },
  { heat: 0.8, text: "Somewhere, an accountant felt a disturbance." },
  { heat: 0.9, text: "That budget is gone and November is a long way off." },
];

/** Lines about a bid of nothing that won anyway. */
const FREEBIE_LINES: Line[] = [
  { heat: 0.2, text: "Free, which is exactly the right price if this does not work out." },
  { heat: 0.2, text: "No budget spent, so the downside here is a roster spot." },
  { heat: 0.4, text: "Costless, and therefore hard to criticize, which is annoying." },
  { heat: 0, text: "No budget spent." },
  { heat: 0.5, text: "Nobody else bid, which is either an edge or a warning." },
  { heat: 0.6, text: "Unclaimed by every other manager in the league, which is data of a sort." },
  { heat: 0.7, text: "The price was nothing, which happens to be the going rate." },
];

/* -------------------------------------------------------------------------- */
/* Shared bits                                                                */
/* -------------------------------------------------------------------------- */

function playerLabel(p: WaiverPlayer): string {
  const bits = [p.position, p.nflTeam].filter((b): b is string => Boolean(b));
  const tail = bits.length > 0 ? ` (${bits.join(", ")})` : "";
  const injury = p.injuryStatus ? ` [${p.injuryStatus}]` : "";
  return `${p.name}${tail}${injury}`;
}

/**
 * How large a share of the budget is worth saying out loud.
 *
 * Below this the share is not information, it is arithmetic. A twelve-line
 * digest where half the lines carry "1% of a season's budget" and half do not
 * looks broken, and neither half tells a reader anything they could act on.
 */
const NOTABLE_BUDGET_SHARE_PCT = 5;

/** The bid, as a phrase that can sit inside a longer sentence. */
function bidPhrase(faabSpent: number | null, faabBudget: number | null): string | null {
  if (faabSpent === null) return null;
  if (faabSpent === 0) return "for nothing";
  // A share that rounds to nothing is noise dressed as information: "for 2
  // FAAB, 0% of a season's budget" says the same thing twice, the second time
  // wrongly. Only quoted once it is worth quoting.
  const pctOfBudget = faabBudget && faabBudget > 0 ? (faabSpent / faabBudget) * 100 : null;
  const share =
    pctOfBudget !== null && pctOfBudget >= NOTABLE_BUDGET_SHARE_PCT
      ? `, ${pctOfBudget.toFixed(0)}% of a season's budget`
      : "";
  return `for ${faabSpent} FAAB${share}`;
}

/** The best player in a list, by market value. Null when nobody is priced. */
function bestByValue(players: WaiverPlayer[]): WaiverPlayer | null {
  return players.reduce<WaiverPlayer | null>(
    (best, p) => (p.value !== null && (!best || (best.value ?? -1) < p.value) ? p : best),
    null,
  );
}

/* -------------------------------------------------------------------------- */
/* The single review                                                          */
/* -------------------------------------------------------------------------- */

/**
 * What the arriving player is actually worth, as one flowing sentence.
 *
 * The projection and the market read used to be two sentences on two lines,
 * which made a two-fact paragraph look like a bullet list with the bullets
 * taken off. They belong in one breath: the projection is what he does on
 * Sunday, the market is what everybody else thinks of him, and the interesting
 * claims are the ones where those two disagree.
 */
function playerVerdict(
  voice: Voice,
  p: WaiverPlayer,
  /**
   * False when ./waiver-fit.ts has already said what the player does for THIS
   * roster. The judgments below are about the player in general ("startable in
   * most weeks"), and printed beside a roster verdict they can contradict it: a
   * 12-point back is startable for most teams and still a bench piece on one
   * with three better backs. With a fit in hand only the facts are kept.
   */
  judge = true,
): string {
  const market = (() => {
    if (p.value === null) return null;
    const rank = p.positionRank ? ` (the ${ordinal(p.positionRank)} ${p.position} by value)` : "";
    if (p.change30dPct === null || Math.abs(p.change30dPct) < 3) {
      return `a market value of ${Math.round(p.value)}${rank} that has not moved in a month`;
    }
    return `a market value of ${Math.round(p.value)}${rank}, ${
      p.change30dPct > 0 ? "up" : "down"
    } ${Math.abs(p.change30dPct).toFixed(0)}% over thirty days`;
  })();

  // A missing projection is never a judgment (plan IDP-129). For a defender it
  // is the product's gap, not the player's: no value source prices defenders and
  // League Pulse does not project them yet. For anyone else it is a plain fact
  // about this week, not a verdict on the claim.
  if (p.projectedPoints === null) {
    if (isDefender(p.position)) {
      return `${p.name} plays a position no value source prices, so there is no number to hold this claim against.`;
    }
    const base = `${p.name} has no projection this week`;
    return market ? `${base}, though still carries ${market}.` : `${base}.`;
  }

  const pts = p.projectedPoints;
  const proj = `${p.name} projects at ${pts.toFixed(1)} points a week under this league's scoring`;
  const tail = market ? `, with ${market}` : "";
  if (!judge) return `${proj}${tail}.`;

  if (pts < 4) {
    const jab =
      voice.pick([
        { heat: 0.3, text: "That is a stash rather than a starter." },
        { heat: 0.4, text: "That is a roster spot with a name attached." },
        { heat: 0.5, text: "There is an idea behind this. It has not been shared." },
        { heat: 0.6, text: "Somebody is betting on a role change nobody has announced." },
        { heat: 0.7, text: "You could start a traffic cone and lose by less." },
        { heat: 0.8, text: "The projection is a rounding error with a jersey." },
        { heat: 0.9, text: "This is not a fantasy football decision, it is a cry for help." },
      ]) ?? "";
    return `${proj}${tail}.${jab ? ` ${jab}` : ""}`;
  }
  if (pts < 9) {
    return `${proj}${voice.pickPlain([
      ", which is bye-week cover and not much more",
      ", which is insurance rather than an answer",
      ", which fills a hole for a week or two",
      ", a depth add more than a difference maker",
    ])}${tail}.`;
  }
  if (pts < 14) {
    return `${proj}${voice.pickPlain([
      ", which is a real flex play rather than a lottery ticket",
      ", which is startable right away",
      ", which is a genuine lineup upgrade for a lot of teams",
      ", startable in most weeks",
    ])}${tail}.`;
  }
  const praise =
    voice.pick([
      { heat: 0, text: "That is a starter, and a good pickup." },
      { heat: 0.3, text: "Good pickup. Very good pickup." },
      { heat: 0.4, text: "Whoever let that reach the wire should be asked about it publicly." },
      { heat: 0.5, text: "The rest of the league is going to pretend they were about to make that claim." },
      { heat: 0.7, text: "Somebody in this league was asleep at the wheel, and it was not this manager." },
    ]) ?? "";
  return `${proj}${tail}.${praise ? ` ${praise}` : ""}`;
}

/**
 * The market's view of a drop, when it disagrees with the move.
 *
 * The headline already names who left, so this only speaks when the player cut
 * is priced above the player added, which is the one drop fact the roster
 * comparison cannot see: it measures the next few weeks, and the market prices
 * the rest of the career.
 */
function dropClause(voice: Voice, input: WaiverWriteupInput): string | null {
  const worstOut = bestByValue(input.dropped);
  const bestIn = bestByValue(input.added);
  if (worstOut?.value == null || bestIn?.value == null || worstOut.value <= bestIn.value) {
    return null;
  }
  const jab =
    voice.pick([
      { heat: 0.3, text: "The market disagrees with this one." },
      { heat: 0.4, text: "That is a downgrade on paper." },
      { heat: 0.5, text: "There may be a reason for this. It is not a price reason." },
      { heat: 0.6, text: "Somebody has information the market does not, or somebody has a hunch." },
      { heat: 0.7, text: "Cutting the better player to make room for the worse one is a bold genre of move." },
      { heat: 0.8, text: "The rest of the league is now refreshing the wire." },
      { heat: 0.9, text: "This is the fantasy equivalent of selling the car to buy a bus ticket." },
    ]) ?? "";
  const priced = `The awkward part: ${worstOut.name} is priced at ${Math.round(
    worstOut.value,
  )} against ${bestIn.name}'s ${Math.round(bestIn.value)}.`;
  return jab ? `${priced} ${jab}` : priced;
}

/**
 * Where this leaves them, and whether it addressed the actual problem.
 *
 * BOTH RANKS, BOTH NAMED. "sit 11th of 12" beside a claim about a 1-0 team read
 * as the standings and was the Power Pulse projection, so a manager who checked
 * Sleeper found a different number and stopped trusting the paragraph. See the
 * rank rule at the top of ./voice.ts.
 */
function teamStandingClause(voice: Voice, input: WaiverWriteupInput): string | null {
  if (input.pulseRank === null) return null;
  const phrase = describeBand(voice, bandFromRank(input.pulseRank, pulseFieldSize(input.league)));
  const where = standingClause(input.team.standingsRank, input.pulseRank, input.league);
  const standing = `${input.team.name} are ${where}, which is to say ${phrase}`;

  if (!input.weakestPosition) return `${standing}.`;
  const addedPositions = new Set(input.added.map((p) => p.position.toUpperCase()));
  if (addedPositions.has(input.weakestPosition.toUpperCase())) {
    return `${standing}, and their thinnest starting spot was ${input.weakestPosition}, so at least this was aimed at the right hole.`;
  }
  return `${standing}, and their thinnest starting spot is still ${input.weakestPosition}, which this does nothing about.`;
}

function buildFields(input: WaiverWriteupInput): WriteupField[] {
  if (!input.showNumbers) return [];
  const fields: WriteupField[] = [];

  const addedRows = input.added
    .map((p) => {
      const bits = [playerLabel(p)];
      if (p.projectedPoints !== null) bits.push(`${p.projectedPoints.toFixed(1)} proj/wk`);
      if (p.value !== null) bits.push(`${Math.round(p.value)} value`);
      return bits.join(" | ");
    })
    .join("\n");
  if (addedRows) fields.push({ name: "In", value: addedRows, inline: true, priority: 0 });

  const droppedRows = input.dropped
    .map((p) => {
      const bits = [playerLabel(p)];
      if (p.value !== null) bits.push(`${Math.round(p.value)} value`);
      return bits.join(" | ");
    })
    .join("\n");
  if (droppedRows) fields.push({ name: "Out", value: droppedRows, inline: true, priority: 1 });

  if (input.faabSpent !== null) {
    // Same gate as the prose: a share that rounds to nothing is not worth the
    // parentheses, and "1 (0% of budget)" reads as a bug.
    const pctOfBudget =
      input.faabBudget && input.faabBudget > 0
        ? (input.faabSpent / input.faabBudget) * 100
        : null;
    const share =
      pctOfBudget !== null && pctOfBudget >= NOTABLE_BUDGET_SHARE_PCT
        ? ` (${pctOfBudget.toFixed(0)}% of budget)`
        : "";
    fields.push({ name: "FAAB", value: `${input.faabSpent}${share}`, inline: true, priority: 2 });
  }

  return fields;
}

/** Build the single-move review. Null when nothing actually moved. */
export function buildWaiverWriteup(input: WaiverWriteupInput): Writeup | null {
  if (input.added.length === 0 && input.dropped.length === 0) return null;
  const voice = new Voice(input.seedKey, input.snark);
  const isCut = input.added.length === 0;

  const name = input.team.name;
  const fit = input.fit ?? null;
  const parked = input.parked ?? [];
  const kind = fitKind(fit, parked);
  // "Helped" and "bench" are kept narrow on purpose. A move that made the
  // lineup worse may still bring in a starter, so it never gets the "not
  // starting" roast; it gets the general overpay line instead.
  const helped = kind === "starter" || kind === "cover";
  const benchBuy = kind === "bench" || kind === "parked";

  /* ------------------------------------------------------------- the move */
  // The facts, once, up front: who, what, for how much, and who left. Every
  // sentence after this one is the take.
  const opener = voice.next() < 0.5 ? voice.pick(isCut ? CUT_OPENERS : ADD_OPENERS) : null;
  const bid = bidPhrase(input.faabSpent, input.faabBudget);
  const dropping =
    !isCut && input.dropped.length > 0
      ? `, dropping ${listOf(input.dropped.map((p) => p.name))}`
      : "";

  const fact = endSentence(
    isCut
      ? `**${name}** have released ${listOf(input.dropped.map(playerLabel))}`
      : `**${name}** have ${input.kind === "waiver" ? "won" : "picked up"} ${listOf(
          input.added.map(playerLabel),
        )}${bid ? ` ${bid}` : ""}${dropping}`,
  );
  const headline = [opener, fact].filter((s): s is string => Boolean(s)).join(" ");

  /* -------------------------------------------------------- what they got */
  // With a roster verdict in hand the player line keeps only its facts, so the
  // general "startable in most weeks" never sits beside a specific "does not
  // start for this team". See playerVerdict.
  const lines = wireFitLines(voice, {
    name,
    fit,
    parked,
    isDynasty: input.isDynasty ?? false,
  });
  const verdicts = [
    ...input.added.map((p) => playerVerdict(voice, p, !fit?.lead)),
    ...lines.arrival,
  ].join(" ");

  /* ------------------------------------------------------------- the cost */
  const cost = (() => {
    if (isCut) return null;
    const amount = input.faabSpent;
    if (amount === null || amount === 0) {
      const price = amount === null ? "for free" : "for nothing";
      if (helped) return say(voice, kind === "cover" ? CHEAP_COVER : STEAL, { name, bid: price });
      if (amount === 0) {
        const jab = voice.pick(FREEBIE_LINES);
        return `Won for nothing.${jab ? ` ${jab}` : ""}`;
      }
      // Only a free agent pickup is "no waiver". A claim in a league without
      // FAAB also has no bid, and was still a waiver.
      return kind === "unknown" && input.kind === "free_agent"
        ? "No bid, no waiver, no cost: straight off the wire before anybody else looked."
        : null;
    }

    const sentences: string[] = [];
    const ratio =
      input.faabMedian !== null && input.faabMedian > 0 ? amount / input.faabMedian : null;
    if (ratio !== null && ratio >= 3) {
      sentences.push(
        `The median winning bid in this league is ${input.faabMedian}, so that is more than three times the going rate.`,
      );
    } else if (ratio !== null && ratio <= 0.34) {
      sentences.push(`The median winning bid here is ${input.faabMedian}, so this was a bargain hunt.`);
    }
    const heavy = input.faabBudget ? amount / input.faabBudget >= 0.25 : amount >= 25;
    const vars = { name, bid: `${amount} FAAB` };
    if (heavy || (ratio !== null && ratio >= 3)) {
      const jab =
        kind === "starter"
          ? say(voice, BIG_BID_STARTER, vars)
          : kind === "cover"
            ? say(voice, BIG_BID_COVER, vars)
            : benchBuy
              ? say(voice, BIG_BID_BENCH, vars)
              : voice.pick(OVERPAY_LINES);
      if (jab) sentences.push(jab);
    } else if (helped && ratio !== null && ratio <= 0.34) {
      const jab = say(voice, kind === "cover" ? CHEAP_COVER : STEAL, { name, bid: `for ${amount} FAAB` });
      if (jab) sentences.push(jab);
    }
    return sentences.length > 0 ? sentences.join(" ") : null;
  })();

  /* -------------------------------------------------- the drop, the stakes */
  // The roster verdict on the drop when there is one: a starter cut is the
  // story, and a bench cut gets one line. A player with no projection at all is
  // not described as "not starting", because nothing was checked.
  const departure = (() => {
    if (lines.departure) return lines.departure;
    const benchCut = fit?.droppedBench[0];
    if (fit && benchCut) return benchDropLine(voice, name, benchCut, fit.weeksConsidered);
    return null;
  })();
  const closing = [departure, dropClause(voice, input), teamStandingClause(voice, input)]
    .filter((s): s is string => Boolean(s))
    .join(" ");

  const weekLabel = input.week ? `Week ${input.week}` : `${input.league.season}`;
  // Player first, then the team. A verb here would have to agree with a name
  // that might be a handle ("StanPurdy13"), a plural ("The Mongooses") or a
  // whole sentence, and no single conjugation is right for all three.
  const kindLabel = isCut ? "Cut" : input.kind === "waiver" ? "Waiver" : "Free agent";
  const title = (
    isCut
      ? `${kindLabel}: ${input.team.name} release ${input.dropped[0]?.name ?? "a player"} (${weekLabel})`
      : `${kindLabel}: ${input.added[0].name} to ${input.team.name} (${weekLabel})`
  ).slice(0, 256);

  return {
    header: input.league.header,
    type: "waiver",
    title,
    sections: [
      { key: "headline", text: headline, priority: 0 },
      { key: "verdict", text: verdicts, priority: 1 },
      { key: "cost", text: cost ?? "", priority: 2 },
      { key: "closing", text: closing, priority: 2 },
    ],
    fields: buildFields(input),
    // The league name lives in the header. Repeating it here said it twice on
    // a message with only four sentences in it.
    footer: null,
    // No poll. There is nothing to vote on: one manager acted alone, and asking
    // a channel to rate a bench add invites exactly one kind of reply.
    poll: null,
    url: input.url,
  };
}

/* -------------------------------------------------------------------------- */
/* The run digest                                                             */
/* -------------------------------------------------------------------------- */

export interface WaiverDigestInput {
  league: RelayLeague;
  /** Every move in the run, oldest first. NONE of them are dropped from the list. */
  moves: WaiverMove[];
  kind: "waiver" | "free_agent";
  week: number | null;
  faabBudget: number | null;
  faabMedian: number | null;
  snark: number;
  showNumbers: boolean;
  url: string | null;
  seedKey: string;
  /**
   * Set when the list is too long for one message. `moves` is still the whole
   * run; this part lists only its own. Standouts and FAAB figures describe the
   * whole run and go on the last part.
   */
  part?: { number: number; total: number; moves: WaiverMove[] };
  /**
   * True when an earlier digest already listed other moves of this run. The
   * message then does not claim to be the whole board, and leaves out the
   * standouts and FAAB figures, which would describe only what is left.
   */
  leftover?: boolean;
}

const BUSY_OPENERS: Line[] = [
  { heat: 0, text: "Busy morning on the wire." },
  { heat: 0, text: "Waivers processed, and there was plenty to process." },
  { heat: 0.2, text: "A full morning's worth of claims." },
  { heat: 0.3, text: "Everybody woke up at once." },
  { heat: 0.4, text: "This league set an alarm." },
  { heat: 0.5, text: "The wire has been picked clean, and then picked over again." },
  { heat: 0.6, text: "Somebody's injury news turned into everybody's Wednesday." },
  { heat: 0.7, text: "Somewhere between ambition and panic, this league went shopping." },
  { heat: 0.8, text: "Eleven managers read the same article and acted on it." },
];

const BUSY_FA_OPENERS: Line[] = [
  { heat: 0, text: "A flurry of moves on the free agent list." },
  { heat: 0.2, text: "The free agent pool saw some traffic." },
  { heat: 0.3, text: "A run of pickups, none of them costing anything." },
  { heat: 0.4, text: "Several managers had the same idea within about ten minutes of each other." },
  { heat: 0.5, text: "Somebody hit refresh at the right moment, repeatedly." },
  { heat: 0.7, text: "The free agent pool is now noticeably shallower, and no better." },
  { heat: 0.8, text: "A morning of speculative adds, most of which will be cut by Friday." },
];

/** The names on one side of a move, with any player we cannot name counted. */
function withUnknown(names: string[], unknown = 0): string[] {
  if (unknown === 0) return names;
  return [
    ...names,
    unknown === 1 ? "a player we do not have on file" : `${unknown} players we do not have on file`,
  ];
}

/**
 * One line per move. The list a reader actually scans.
 *
 * A move with nobody coming in reads as a plain drop rather than as an arrival
 * with an empty subject: "cut loose, dropping Sam Hartman" was the sentence
 * before, and it named the same event twice while saying neither half properly.
 */
function digestLine(
  voice: Voice,
  move: WaiverMove,
  faabBudget: number | null,
  /** False when the intro has already said every move came from one manager. */
  nameTeam: boolean,
): string {
  const who = nameTeam ? `**${move.team.name}** ` : "";
  const added = withUnknown(move.added.map(playerLabel), move.unknownAdded);
  if (added.length === 0) {
    const gone = withUnknown(move.dropped.map(playerLabel), move.unknownDropped);
    return endSentence(`- ${who}${nameTeam ? "drop" : "Dropped"} ${listOf(gone)}`);
  }
  const bid = bidPhrase(move.faabSpent, faabBudget);
  const inPart = `${who}${nameTeam ? "get" : "Got"} ${listOf(added)}${
    bid ? ` ${bid}` : ""
  }`;
  const out = withUnknown(move.dropped.map((p) => p.name), move.unknownDropped);
  const outPart = out.length > 0 ? `, dropping ${listOf(out)}` : "";
  // A few words of verdict on the end of each line, from the same roster
  // comparison the single review uses, so a long list still reads as a take
  // rather than a ledger.
  const tag = digestTag(voice, move.fit, move.parked);
  return `${endSentence(`- ${inPart}${outPart}`)}${tag ? ` ${tag}` : ""}`;
}

/**
 * Build the digest for a busy run.
 *
 * NOTHING IS EVER DROPPED FROM THE LIST. The digest exists because eleven
 * separate messages is a wall; a digest that then said "and three more" would
 * have all of the wall's uselessness and none of its completeness. A list too
 * long for one message is sent as numbered parts (see relay.ts digestParts).
 */
export function buildWaiverDigest(input: WaiverDigestInput): Writeup | null {
  if (input.moves.length === 0) return null;
  const voice = new Voice(input.seedKey, input.snark);
  const isWaiver = input.kind === "waiver";

  const count = input.moves.length;
  const teams = new Set(input.moves.map((m) => m.team.sleeperRosterId)).size;

  /* --------------------------------------------------------------- intro */
  const opener =
    voice.pick(isWaiver ? BUSY_OPENERS : BUSY_FA_OPENERS) ?? "Busy morning on the wire.";
  const week = input.week ? ` in week ${input.week}` : "";
  const noun = isWaiver ? "claims" : "moves";
  // One manager doing all of it is the funniest fact available and it was being
  // reported as "across 1 team", which reads like a rounding error.
  const spread =
    teams === 1
      ? `every one of them from ${input.moves[0].team.name}`
      : `across ${teams} teams`;
  const part = input.part;
  const board = part ? `the whole board in ${part.total} parts` : "the whole board";
  const more = `more ${noun} from the same run${week}${teams === 1 ? `, ${spread}` : ""}.`;
  const partOf = part && part.number > 1 ? `Part ${part.number} of ${part.total}` : null;
  const intro = input.leftover
    ? partOf
      ? `${partOf}: ${more}`
      : `More ${more.slice("more ".length)}`
    : partOf
      ? `${partOf} of the board: ${more}`
      : `${opener} ${count} ${noun} went through${week}, ${spread}. Too many to write up one at a time, so here is ${board}.`;
  const summed = (!part || part.number === part.total) && !input.leftover;

  /* ---------------------------------------------------------------- list */
  const list = (part?.moves ?? input.moves)
    .map((m) => digestLine(voice, m, input.faabBudget, teams > 1))
    .join("\n");

  /* ------------------------------------------------------- the standouts */
  const notes: string[] = [];

  const bids = input.moves
    .filter((m) => m.faabSpent !== null && m.faabSpent > 0)
    .sort((a, b) => (b.faabSpent ?? 0) - (a.faabSpent ?? 0));
  const topBid = bids[0];
  if (topBid && topBid.faabSpent !== null) {
    const share =
      input.faabBudget && input.faabBudget > 0
        ? `, ${((topBid.faabSpent / input.faabBudget) * 100).toFixed(0)}% of a season's budget`
        : "";
    const runnerUp = bids[1]?.faabSpent ?? 0;
    const gap = runnerUp > 0 ? topBid.faabSpent / runnerUp : Number.POSITIVE_INFINITY;
    const jab =
      gap >= 3
        ? voice.pick([
            { heat: 0.3, text: "The rest of the league was nowhere near that." },
            { heat: 0.4, text: "Nobody else came close, which tells you something." },
            { heat: 0.5, text: "That bid was not competing with anything." },
            {
              heat: 0.7,
              text: "Nobody else got within a third of it, so either somebody knows something or somebody panicked.",
            },
            { heat: 0.8, text: "Bidding against yourself is a strategy, apparently." },
          ])
        : null;
    const biggest = endSentence(
      `The biggest bid of the run was ${topBid.faabSpent}${share}, from ${
        topBid.team.name
      } for ${topBid.added[0]?.name ?? "a player"}`,
    );
    notes.push(`${biggest}${jab ? ` ${jab}` : ""}`);
  }

  // The best move, by what it did to the claiming team's lineup, when the
  // rosters could be projected. Otherwise the best player added by projection,
  // which is the next best guess at the move that changes a Sunday.
  const bestFit = input.moves
    .filter((m) => m.fit?.lead && m.fit.lineupDelta >= REAL_GAIN)
    .sort((a, b) => (b.fit?.lineupDelta ?? 0) - (a.fit?.lineupDelta ?? 0))[0];
  if (bestFit?.fit?.lead) {
    const line = say(voice, BEST_MOVE, {
      name: bestFit.team.name,
      player: bestFit.fit.lead.name,
      gain: bestFit.fit.lineupDelta.toFixed(1),
    });
    if (line) notes.push(line);
  } else {
    const bestAdd = input.moves
      .flatMap((m) => m.added.map((p) => ({ move: m, player: p })))
      .filter((x) => x.player.projectedPoints !== null)
      .sort((a, b) => (b.player.projectedPoints ?? 0) - (a.player.projectedPoints ?? 0))[0];
    if (bestAdd && (bestAdd.player.projectedPoints ?? 0) >= 9) {
      notes.push(
        `The one that might actually matter is ${bestAdd.player.name} to ${
          bestAdd.move.team.name
        }, at ${(bestAdd.player.projectedPoints ?? 0).toFixed(1)} points a week.`,
      );
    }
  }

  // The worst move: a move that left a lineup weaker beats money spent on a
  // player who will not start, because losing points is worse than wasting
  // budget. Only ever claimed from the roster comparison, never guessed.
  const worstLoss = input.moves
    .filter((m) => m.fit && m.fit.lineupDelta <= -REAL_LOSS)
    .sort((a, b) => (a.fit?.lineupDelta ?? 0) - (b.fit?.lineupDelta ?? 0))[0];
  const worstBid = input.moves
    .filter((m) => fitKind(m.fit, m.parked) === "bench" && (m.faabSpent ?? 0) > 0)
    .sort((a, b) => (b.faabSpent ?? 0) - (a.faabSpent ?? 0))[0];
  if (worstLoss?.fit) {
    const line = say(voice, WORST_LOSS, {
      name: worstLoss.team.name,
      loss: Math.abs(worstLoss.fit.lineupDelta).toFixed(1),
    });
    if (line) notes.push(line);
  } else if (worstBid?.fit?.lead) {
    const line = say(voice, WORST_BID, {
      name: worstBid.team.name,
      player: worstBid.fit.lead.name,
      bid: `${worstBid.faabSpent} FAAB`,
      weeks: String(worstBid.fit.weeksConsidered),
    });
    if (line) notes.push(line);
  }

  // The best player DROPPED. Where somebody cuts a real asset that is the story
  // of the morning, and it is the easiest thing to miss in a long list.
  const bestDrop = input.moves
    .flatMap((m) => m.dropped.map((p) => ({ move: m, player: p })))
    .filter((x) => x.player.value !== null)
    .sort((a, b) => (b.player.value ?? 0) - (a.player.value ?? 0))[0];
  const bestAddValue = input.moves
    .flatMap((m) => m.added)
    .reduce((max, p) => Math.max(max, p.value ?? 0), 0);
  if (bestDrop && (bestDrop.player.value ?? 0) > bestAddValue) {
    const jab = voice.pick([
      { heat: 0.3, text: "Available now, for anyone who reads this far." },
      { heat: 0.4, text: "Somebody should probably have claimed him." },
      { heat: 0.5, text: "Eleven managers had the chance and eleven managers passed." },
      {
        heat: 0.7,
        text: "The most valuable thing that moved today, and it moved to nowhere.",
      },
      { heat: 0.8, text: "The wire is now holding the best asset of the morning." },
    ]);
    notes.push(
      `The most valuable player involved was let go rather than won: ${
        bestDrop.player.name
      }, priced at ${Math.round(bestDrop.player.value ?? 0)}, cut by ${bestDrop.move.team.name}.${
        jab ? ` ${jab}` : ""
      }`,
    );
  }

  const standouts = summed ? notes.join(" ") : "";

  /* -------------------------------------------------------------- fields */
  const fields: WriteupField[] = [];
  if (summed && input.showNumbers && bids.length > 0) {
    const total = bids.reduce((sum, m) => sum + (m.faabSpent ?? 0), 0);
    const rows = [`Spent this run: ${total} across ${bids.length} winning bids`];
    if (input.faabMedian !== null) rows.push(`League median bid: ${input.faabMedian}`);
    fields.push({ name: "FAAB", value: rows.join("\n"), priority: 0 });
  }

  const weekLabel = input.week ? `Week ${input.week}` : `${input.league.season}`;
  const partLabel = part ? `, part ${part.number} of ${part.total}` : "";
  const title = `${isWaiver ? "Waivers" : "Free agents"}: ${count} ${input.leftover ? "more moves" : "moves"} (${weekLabel})${partLabel}`.slice(
    0,
    256,
  );

  return {
    header: input.league.header,
    type: "waiver",
    title,
    sections: [
      { key: "intro", text: intro, priority: 0 },
      // The list is ESSENTIAL (priority 0). It is the message; a digest that
      // dropped it to fit would be an intro and a punchline about nothing.
      { key: "list", text: list, priority: 0 },
      { key: "standouts", text: standouts, priority: 2 },
    ],
    fields,
    footer: null,
    poll: null,
    url: input.url,
  };
}
