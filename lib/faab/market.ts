/**
 * The competition.
 *
 * A bid is not a valuation, it is an auction. The old calculator priced the
 * player and stopped, which is why it would confidently recommend 30% of your
 * budget for a player nobody else in your league wanted, and the same 30% for
 * one that four teams with full wallets were about to chase.
 *
 * Three things here that the model could not see before:
 *
 *   1. What your rivals can actually spend. Sleeper reports every team's FAAB
 *      already spent, so we know what everyone has left. If they are broke, you
 *      win cheap, and no amount of player quality changes that.
 *   2. How many of them want him. We run the same swap test against their
 *      rosters. One interested team is a bargain; five is a bidding war.
 *   3. What this league actually pays. Every winning bid is preserved in the
 *      stored transaction record, so the going rate is a measurement rather
 *      than a guess. Some rooms never clear 8%; some spend 40% on a backup.
 *
 * Plus the one thing everyone forgets: FAAB left over in January bought nothing.
 * Twelve dollars in week 2 and twelve dollars in week 14 are not the same money.
 *
 * Pure.
 */

import { playoffWords, teamWords } from "./team-words";
import type {
  ComparableBids,
  FaabSettings,
  FaabSignal,
  MarketRead,
  MarketSettings,
} from "./types";

export type MarketInput = {
  /** False when the team belongs to an account the reader looked up. Wording only. */
  ownTeam?: boolean;
  yourBudget: number;
  /** Every other team's remaining budget. */
  rivalBudgets: number[];
  /**
   * How many rival teams this player would meaningfully improve, from running
   * the swap against their rosters. Null when we could not check.
   */
  interestedRivals: number | null;
  rivalsChecked: number | null;
  /** Teams out of a redraft league's playoffs, left out of the two counts above. 0 otherwise. */
  rivalsOut: number;
  /** True when one of the teams still counted may be out too. */
  rivalsUnsure: boolean;
  comparable: ComparableBids | null;
  currentWeek: number;
  /** Last week of the regular season for this league. */
  lastRegularWeek: number;
  /**
   * The league's full per-team FAAB allowance. Null when Sleeper publishes
   * none. Without it there is no way to tell a rival sitting on the maximum
   * from one sitting on the scraps, which is how a league where everybody had
   * their whole budget got described as a league full of broke teams.
   */
  leagueTotalBudget: number | null;
  /** Chopped leagues: teams still in the league. Null everywhere else. */
  aliveCount?: number | null;
  settings: MarketSettings;
};

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function median(sorted: number[]): number {
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/** Nearest-rank percentile. Small samples make interpolation false precision. */
export function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const rank = Math.ceil(clamp(p, 0, 1) * sorted.length);
  return sorted[Math.max(0, Math.min(sorted.length - 1, rank - 1))];
}

/**
 * Turn this league's winning waiver bids into a distribution.
 *
 * Zero-dollar claims are dropped: in most leagues they are the free-agent
 * pickups that happen after waivers clear, and counting them would drag the
 * median of "what things cost" down to nothing.
 */
export function summarizeComparableBids(
  bids: Array<{ amount: number; season: number }>,
  minSamples: number,
): ComparableBids | null {
  const priced = bids.filter((b) => Number.isFinite(b.amount) && b.amount > 0);
  if (priced.length < minSamples) return null;

  const amounts = priced.map((b) => b.amount).sort((a, b) => a - b);
  return {
    sampleSize: amounts.length,
    median: median(amounts),
    p25: percentile(amounts, 0.25),
    p75: percentile(amounts, 0.75),
    seasonsCovered: Array.from(new Set(priced.map((b) => b.season))).sort(),
  };
}

function toMultiplier(strength: number, maxAdjustPct: number): number {
  return 1 + clamp(strength, -1, 1) * (maxAdjustPct / 100);
}

/**
 * How much money is pointed at you.
 *
 * The measure is symmetric on purpose: every term is zero when a rival holds
 * exactly what you hold, so a league where nobody has spent a dollar reads as
 * level rather than as an advantage to anybody. The old version counted only
 * the STRICTLY richer rivals, so ten teams tied at the maximum came out as ten
 * teams poorer than you, and the calculator told a reader with 100 FAAB that
 * the richest rival had "only 100" and could not compete with him.
 *
 * Two halves, both relative to your own budget: the richest wallet, which
 * decides how far you can be outbid, and the median wallet, which decides how
 * many times.
 */
function rivalBudgetSignal(input: MarketInput, read: MarketRead): FaabSignal | null {
  const cfg = input.settings.rivalBudget;
  if (!cfg.enabled || input.rivalBudgets.length === 0) return null;

  const w = teamWords(input.ownTeam);
  const own = input.ownTeam !== false;
  const yours = Math.max(1, input.yourBudget);
  const richest = read.richestRivalBudget ?? 0;
  const medianRival = read.medianRivalBudget ?? 0;

  const richestTerm = clamp(richest / yours - 1, -1, 1);
  const medianTerm = clamp(medianRival / yours - 1, -1, 1);
  const strength = 0.6 * richestTerm + 0.4 * medianTerm;

  if (Math.abs(strength) < 0.1) {
    // Level budgets are a real answer, not the absence of one, and staying
    // silent here is what let the wrong sentence fill the gap. It moves the bid
    // by nothing because it should move the bid by nothing.
    if (read.everyoneAtFullBudget) {
      return {
        id: "rival-budget",
        label: "Nobody has spent anything yet",
        detail: `Every team still holds the full ${read.leagueTotalBudget ?? yours}. No one can be priced out, so this comes down to who wants him most.`,
        tone: "neutral",
        multiplier: 1,
        spread: 0,
      };
    }
    return {
      id: "rival-budget",
      label: "Budgets are level",
      detail: `${w.You} ${w.have} ${input.yourBudget} and the richest rival has ${richest}. Nobody at this table can outspend anybody.`,
      tone: "neutral",
      multiplier: 1,
      spread: 0,
    };
  }

  const pressured = strength > 0;
  if (pressured) {
    const canOutbid = read.rivalsAtLeastAsRich;
    return {
      id: "rival-budget",
      label: own ? "Your rivals have money" : "The rivals have money",
      detail: `${canOutbid} of ${input.rivalBudgets.length} rivals can match or beat anything ${own ? "you bid" : "this team bids"}, and the richest holds ${richest} against ${w.your} ${input.yourBudget}. ${own ? "You are" : "This team is"} the one stretching.`,
      tone: "bad",
      multiplier: toMultiplier(strength, cfg.maxAdjustPct),
      spread: 0,
    };
  }

  // Only reachable when the richest rival is genuinely behind you, so the
  // sentence can say the one thing that actually helps: the ceiling on what
  // anybody else is able to pay.
  return {
    id: "rival-budget",
    label: own ? "Your rivals are short of money" : "The rivals are short of money",
    detail: `The richest rival holds ${richest} against ${w.your} ${input.yourBudget}, so nobody can take him past ${richest}. ${own ? "You do" : "This team does"} not need to pay full price to win this.`,
    tone: "good",
    multiplier: toMultiplier(strength, cfg.maxAdjustPct),
    spread: 0,
  };
}

/** Who would start him, when knocked-out teams are left out of the count. */
export function playoffRivalSentence(interested: number, checked: number, unsure: boolean): string {
  const { that } = playoffWords(unsure);
  if (checked === 1) {
    return `The one other team ${that} would ${interested === 1 ? "" : "not "}start him.`;
  }
  return `${interested === 0 ? "None" : interested} of the ${checked} other teams ${that} would start him.`;
}

/** How many of them actually want him. */
function rivalNeedSignal(input: MarketInput): FaabSignal | null {
  const cfg = input.settings.rivalNeed;
  if (!cfg.enabled) return null;
  const { interestedRivals: interested, rivalsChecked: checked } = input;
  if (interested === null || checked === null || checked === 0) return null;

  let strength: number;
  if (interested === 0) strength = -1;
  else if (interested === 1) strength = -0.3;
  else strength = clamp((interested - 1) / 3, 0, 1);

  const contested = interested >= 2;
  const company = contested ? "Expect company." : "Light competition.";
  const amongPlayoffTeams = playoffRivalSentence(interested, checked, input.rivalsUnsure);
  const { team } = playoffWords(input.rivalsUnsure);
  return {
    id: "rival-need",
    label: contested
      ? "Other teams want him too"
      : interested === 1
        ? input.rivalsOut > 0
          ? `One ${team} might want him`
          : "One other team might want him"
        : input.rivalsOut > 0
          ? `No ${team} needs him`
          : "Nobody else needs him",
    detail:
      input.rivalsOut > 0
        ? interested === 0 || checked === 1
          ? amongPlayoffTeams
          : `${amongPlayoffTeams} ${company}`
        : interested === 0
          ? `He would not start on any of the other ${checked} rosters. You are probably bidding against nobody.`
          : `${interested} of ${checked} rosters would start him. ${company}`,
    tone: contested ? "bad" : "good",
    multiplier: toMultiplier(strength, cfg.maxAdjustPct),
    spread: 0,
  };
}

/**
 * What time of season actually does to a price.
 *
 * This replaces the old urgency ramp, which discounted the first three weeks
 * on the theory that early budget has option value. Our own 8,257 priced
 * winning bids say the opposite about what the market DOES: weeks 2 to 6 are
 * the dearest in-season stretch (p75 15% of budget), weeks 7 to 10 the
 * cheapest (p75 10%), and week 14 on the dearest of all (p75 18%, p90 42%),
 * because leftover budget is about to be worth nothing.
 *
 * Option value is still real, but it belongs to the reader's own judgment
 * about holding money, not to an estimate of what a rival will bid. This
 * multiplier moves rival bid centers only.
 */
export function calendarMultiplier(
  week: number,
  settings: FaabSettings["market"]["calendar"],
): number {
  if (!settings.enabled) return 1;
  for (const band of settings.bands) {
    const withinStart = week >= band.fromWeek;
    const withinEnd = band.toWeek === null || week <= band.toWeek;
    if (withinStart && withinEnd) return band.multiplier;
  }
  return 1;
}

/**
 * The old calendar ramp. Superseded by calendarMultiplier and kept only until
 * the admin screen stops offering its fields.
 */
export function urgencyMultiplier(input: MarketInput): number {
  const cfg = input.settings.urgency;
  if (!cfg.enabled) return 1;

  const early = 1 - cfg.maxEarlyDiscountPct / 100;
  const late = 1 + cfg.maxLateBoostPct / 100;

  if (input.currentWeek <= cfg.earlySeasonWeek) return early;
  if (input.currentWeek >= cfg.lateSeasonWeek) return late;

  const span = cfg.lateSeasonWeek - cfg.earlySeasonWeek;
  const t = span > 0 ? (input.currentWeek - cfg.earlySeasonWeek) / span : 1;
  return early + (late - early) * t;
}

/**
 * Time of season, said out loud.
 *
 * Read off the MEASURED calendar bands, not the old urgency ramp: the ramp
 * discounted the first weeks as though early budget were cheap, and the
 * winning bids in our own leagues say those weeks are among the dearest.
 *
 * It explains; it never moves the reader's number. The calendar already moves
 * what we expect RIVALS to bid (see calendarMultiplier), and a second
 * multiplier on the reader's own valuation would count the season twice, so
 * the signal carries a multiplier of exactly 1 and the list prints no
 * percentage beside it. The size it quotes is the current band against the
 * cheapest band, which is how the bands were measured.
 *
 * Chopped leagues price on how much of the field is left, not on the week, so
 * they get no calendar sentence.
 */
export function urgencySignal(input: MarketInput): FaabSignal | null {
  const cfg = input.settings.calendar;
  if (!cfg.enabled || cfg.bands.length === 0) return null;
  if (input.aliveCount != null) return null;
  // Week 1 is not a measured in-season market (most of its claims are
  // offseason and preseason rookie claims; see default-settings.ts), so it
  // says nothing whatever an admin sets its band to.
  if (input.currentWeek <= 1) return null;
  // Past the regular season there is no "weeks left" to speak of.
  if (input.currentWeek > input.lastRegularWeek) return null;

  const bandIndex = cfg.bands.findIndex(
    (b) => input.currentWeek >= b.fromWeek && (b.toWeek === null || input.currentWeek <= b.toWeek),
  );
  if (bandIndex < 0) return null;
  const current = cfg.bands[bandIndex].multiplier;
  const cheapest = Math.min(...cfg.bands.map((b) => b.multiplier));
  if (!(cheapest > 0)) return null;
  const cheapestIndex = cfg.bands.findIndex((b) => b.multiplier === cheapest);
  const cheapBand = cfg.bands[cheapestIndex];
  // Named by its own weeks, because the bands are admin-editable and "mid
  // season" is only true of the defaults.
  const cheapWeeks =
    cheapBand.toWeek === null
      ? `weeks ${cheapBand.fromWeek} on`
      : cheapBand.fromWeek === cheapBand.toWeek
        ? `week ${cheapBand.fromWeek}`
        : `weeks ${cheapBand.fromWeek} to ${cheapBand.toWeek}`;
  const ratio = current / cheapest;
  const times = (Math.round(ratio * 10) / 10).toFixed(1);
  const weeksLeft = Math.max(0, input.lastRegularWeek - input.currentWeek + 1);
  const w = teamWords(input.ownTeam);
  const shared = `Already counted in what we expect rivals to bid, so it does not move ${input.ownTeam === false ? "the bid" : "your number"} twice.`;

  if (current === cheapest) {
    return {
      id: "urgency",
      label: "The cheapest stretch of the season",
      detail: `Week ${input.currentWeek}. Winning bids in our synced leagues run at their lowest level of the year right now. ${shared}`,
      tone: "neutral",
      multiplier: 1,
      spread: 0,
    };
  }
  if (ratio < 1.1) return null;

  // Hot bands before the cheapest stretch are the early rush; the open-ended
  // final band is the run-in. A hot band in between (weeks 11 to 13 by
  // default sit at about 1.1) is neither, and says nothing.
  const isRunIn = cfg.bands[bandIndex].toWeek === null;
  const isEarly = bandIndex < cheapestIndex;
  if (!isRunIn && !isEarly) return null;
  const late = isRunIn;
  return late
    ? {
        id: "urgency",
        label: "Money you do not spend is wasted",
        detail: `${weeksLeft} regular season week${weeksLeft === 1 ? "" : "s"} left. Leftover FAAB buys nothing, and winning bids from here run about ${times} times the ${cheapWeeks} level. ${shared}`,
        tone: "neutral",
        multiplier: 1,
        spread: 0,
      }
    : {
        id: "urgency",
        label: "Early-season bidding runs hot",
        detail: `Week ${input.currentWeek}. Winning bids now run about ${times} times the ${cheapWeeks} level, and budget ${w.you} ${w.hold} can still buy whoever breaks out later. ${shared}`,
        tone: "neutral",
        multiplier: 1,
        spread: 0,
      };
}

export function buildMarket(input: MarketInput): {
  read: MarketRead;
  signals: FaabSignal[];
} {
  const rivals = [...input.rivalBudgets].sort((a, b) => a - b);
  const total = input.leagueTotalBudget;
  const read: MarketRead = {
    yourBudget: input.yourBudget,
    rivalsRicher: rivals.filter((b) => b > input.yourBudget).length,
    rivalsAtLeastAsRich: rivals.filter((b) => b >= input.yourBudget).length,
    richestRivalBudget: rivals.length > 0 ? rivals[rivals.length - 1] : null,
    medianRivalBudget: rivals.length > 0 ? median(rivals) : null,
    leagueTotalBudget: total,
    everyoneAtFullBudget:
      total !== null &&
      total > 0 &&
      input.yourBudget >= total &&
      rivals.length > 0 &&
      rivals.every((b) => b >= total),
    interestedRivals: input.interestedRivals,
    rivalsChecked: input.rivalsChecked,
    rivalsOut: input.rivalsOut,
    rivalsUnsure: input.rivalsUnsure,
    comparable: input.comparable,
    weeksLeft: Math.max(0, input.lastRegularWeek - input.currentWeek + 1),
    urgencyMultiplier: urgencyMultiplier(input),
    calendarMultiplier: calendarMultiplier(input.currentWeek, input.settings.calendar),
    aliveCount: input.aliveCount ?? null,
  };

  // The calendar moves what we expect RIVALS to bid, inside the auction model,
  // never the reader's own number: a multiplier there too would apply the same
  // seasonal effect twice. urgencySignal only says it out loud (multiplier 1).
  const signals = [
    rivalNeedSignal(input),
    rivalBudgetSignal(input, read),
    urgencySignal(input),
  ].filter((s): s is FaabSignal => s !== null);

  return { read, signals };
}
