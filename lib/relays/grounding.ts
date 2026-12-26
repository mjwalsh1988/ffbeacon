/**
 * The grounding check: is every number and name in a Relay actually in the post?
 *
 * The prompt in lib/relays/extract.ts asks the model to build the relay from
 * the post and nothing else. This is what makes that a guarantee rather than a
 * request. It runs before every Relay write, on the live path, the force-push
 * path, the backfill and an admin edit, and a Relay that fails it is written
 * hidden and never posted.
 *
 * Three checks, all one-directional:
 *
 *   numbers   Every number in the headline, the facts and the timeline must
 *             appear in the post after normalizing separators. "$54M" matches
 *             "54 million" and "$54,000,000"; "4-6 weeks" matches "4 to 6 weeks"
 *             and "four to six". Ordinals count as numbers in both spellings,
 *             so "2nd round" and "second round" are both checked against the
 *             post's own figure.
 *   names     Every capitalized token of two or more characters in the headline
 *             and in the fact labels and values must appear in the post, in its
 *             quoted or retweeted text, or in the player and team names the
 *             matcher resolved for this post (so "Eagles" may appear when the
 *             post said "PHI" and the team matched). A resolved player name is
 *             only as safe as the link behind it, so the matcher links a player
 *             the post itself names (lib/beacon-brief/player-grounding.ts) and
 *             nobody else. Without that rule a name the model invented was
 *             resolved to a real player and then passed this check on the
 *             strength of its own link. Teams are held to the same rule
 *             (lib/beacon-brief/team-grounding.ts): the post names the team, or
 *             it is the current team of a player the post names. A link the
 *             owner made by hand in Moderation licenses the name whatever the
 *             post says.
 *             A fact label and the timeline are checked for two kinds of name
 *             only, because their other capitalized words are framing
 *             ("Practice Status"): an NFL team, and any player or team the model
 *             named for this post (modelNames), whom the caller adds the players it finds in
 *             the card itself to (./card-names.ts).
 *   facts     Every fact value must share at least one content word, or one
 *             matched number, with the post.
 *   teams     A city followed directly by a nickname must be a real NFL team,
 *             or a pair the post wrote itself. Both words passing the name
 *             check on their own is not enough: "Buffalo Chargers" was built
 *             from a post that said "Chargers" and "in Buffalo".
 *
 * It is deliberately strict in one direction only. It cannot catch a fact the
 * model left out, and it does not try; a missing fact is a shorter card, which
 * is the safe failure. What it catches is the failure the owner named: a team,
 * a timeline or a number that came from memory rather than from the post.
 *
 * Pure. No I/O, no dependency beyond the shared types.
 */

import type { RelayFact } from "./types";

export interface GroundingPost {
  text: string;
  quotedText?: string | null;
  retweetedText?: string | null;
  /**
   * Full names of the players linked to this post: by the matcher, which links
   * only a player the post names, or by the owner in Moderation.
   */
  playerNames: string[];
  /** Names and abbreviations of the teams linked to this post, on the same terms. */
  teamNames: string[];
  /**
   * Every player and team the model named for this post, linked or not, and
   * every player found in the card's own text (./card-names.ts). Those the post
   * and the links do not license are the names it may have invented.
   */
  modelNames?: readonly string[];
}

export interface GroundingRelay {
  headline: string;
  facts: RelayFact[];
  timeline: string | null;
}

export interface GroundingFailure {
  /** "lookup": the player names in the card could not be checked. */
  check: "number" | "name" | "fact" | "lookup";
  /** The token that the post does not contain. */
  token: string;
  where: "headline" | "fact" | "timeline";
}

export interface GroundingResult {
  ok: boolean;
  failures: GroundingFailure[];
}

/**
 * Capitalized words that start sentences or name generic things and are not
 * evidence of an invented name. Kept short on purpose: a token that is not
 * here is checked, and an unnecessary check is a false failure the admin can
 * clear in a click, which is the safe direction.
 */
export const SKIP_CAPITALISED = new Set([
  "a", "an", "the", "and", "or", "but", "of", "to", "in", "on", "at", "by", "for",
  "with", "from", "as", "is", "are", "was", "were", "be", "been", "has", "have",
  "had", "will", "would", "can", "could", "should", "may", "might", "not", "no",
  "he", "she", "it", "they", "his", "her", "its", "their", "him", "them", "this",
  "that", "these", "those", "after", "before", "during", "until", "since",
  "per", "also", "both", "each", "new", "now", "out", "up", "down", "off",
  "team", "teams", "player", "players", "league", "game", "games", "week",
  "weeks", "season", "seasons", "year", "years", "day", "days", "month",
  "months", "practice", "injury", "injured", "reserve", "status", "contract",
  "deal", "extension", "trade", "signing", "signed", "release", "released",
  "waived", "waiver", "waivers", "rookie", "rookies", "suspended", "suspension", "coach", "coaching", "starting",
  "starter", "backup", "return", "returns", "expected", "questionable",
  "doubtful", "active", "inactive", "list", "roster", "sunday", "monday",
  "tuesday", "wednesday", "thursday", "friday", "saturday", "yes", "none",
  "nfl", "mri", "tbd", "n/a",
]);

/**
 * One of the two kinds of word a fact LABEL is checked for: an NFL team's city
 * or nickname. The other is a name the model gave for this post. A label is
 * the model's own framing of a value ("Timeline", "Practice status",
 * "Outcome"), written in title case, so every capitalized word in it looks
 * like a name to the general check and none of them is a claim about the world. Checking labels the way values are checked hid twelve
 * of eighteen Relays in one backfill run over words like "Event" and
 * "Assessment". What a label CAN smuggle in is a team ("Chiefs sent" on a post
 * that never says Chiefs) or a second player, whose name the prompt asks for as
 * the label, so those are what is looked for.
 */
export const NFL_TEAM_WORDS = new Set([
  "cardinals", "falcons", "ravens", "bills", "panthers", "bears", "bengals", "browns",
  "cowboys", "broncos", "lions", "packers", "texans", "colts", "jaguars", "jags",
  "chiefs", "raiders", "chargers", "rams", "dolphins", "vikings", "patriots", "pats",
  "saints", "giants", "jets", "eagles", "steelers", "49ers", "niners", "seahawks",
  "buccaneers", "bucs", "titans", "commanders",
  "arizona", "atlanta", "baltimore", "buffalo", "carolina", "chicago", "cincinnati",
  "cleveland", "dallas", "denver", "detroit", "houston", "indianapolis", "jacksonville",
  "kansas", "vegas", "angeles", "miami", "minnesota", "england", "orleans", "york",
  "philadelphia", "philly", "pittsburgh", "francisco", "seattle", "tampa", "tennessee",
  "washington",
]);

/**
 * The nicknames a city word may sit directly in front of. The name check reads
 * one word at a time, so a relay that joins two real words from the post into a
 * team that does not exist passes it: "in Buffalo" and "Chargers" in the post
 * licensed "Buffalo Chargers" in a fact, and it reached Discord. A city word
 * followed straight by a nickname is therefore checked as a PAIR, and the pair
 * must be a real NFL team or appear, joined, in the post itself.
 *
 * Keyed by the word nearest the nickname, since that is the one adjacent to it:
 * "angeles" for Los Angeles, "bay" for Green Bay and Tampa Bay, "city" for
 * Kansas City. A city word with no entry is not checked, so a former home
 * ("Oakland Raiders") is left to the other checks.
 */
export const CITY_NICKNAMES: Record<string, readonly string[]> = {
  arizona: ["cardinals"],
  atlanta: ["falcons"],
  baltimore: ["ravens"],
  buffalo: ["bills"],
  carolina: ["panthers"],
  chicago: ["bears"],
  cincinnati: ["bengals"],
  cleveland: ["browns"],
  dallas: ["cowboys"],
  denver: ["broncos"],
  detroit: ["lions"],
  bay: ["packers", "buccaneers", "bucs"],
  houston: ["texans"],
  indianapolis: ["colts"],
  jacksonville: ["jaguars", "jags"],
  city: ["chiefs"],
  vegas: ["raiders"],
  angeles: ["chargers", "rams"],
  la: ["chargers", "rams"],
  miami: ["dolphins"],
  minnesota: ["vikings"],
  england: ["patriots", "pats"],
  orleans: ["saints"],
  york: ["giants", "jets"],
  ny: ["giants", "jets"],
  philadelphia: ["eagles"],
  philly: ["eagles"],
  pittsburgh: ["steelers"],
  francisco: ["49ers", "niners"],
  seattle: ["seahawks"],
  tampa: ["buccaneers", "bucs"],
  tennessee: ["titans"],
  washington: ["commanders"],
};

/** Every nickname, for spotting the second word of a pair. */
const NFL_NICKNAMES = new Set(Object.values(CITY_NICKNAMES).flat());

/** Words too common to count as content when checking a fact value. */
const STOPWORDS = new Set([
  ...SKIP_CAPITALISED,
  "about", "against", "into", "over", "under", "than", "then", "there", "here",
  "who", "what", "when", "where", "which", "while", "how", "all", "any", "some",
  "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "more", "most", "less", "least", "very", "just", "only", "still", "yet",
  "did", "does", "do", "done", "get", "got", "gets", "per", "via",
]);

const WORD_NUMBERS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
  fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
  seventy: 70, eighty: 80, ninety: 90, hundred: 100, thousand: 1000,
  million: 1_000_000, billion: 1_000_000_000,
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7,
  eighth: 8, ninth: 9, tenth: 10,
};

const SUFFIX_MULTIPLIER: Record<string, number> = {
  k: 1000,
  thousand: 1000,
  m: 1_000_000,
  mil: 1_000_000,
  mm: 1_000_000,
  million: 1_000_000,
  b: 1_000_000_000,
  bil: 1_000_000_000,
  billion: 1_000_000_000,
};

/**
 * Every numeric token in a string, each with the values it could stand for.
 *
 * The suffix alternation carries the ordinal endings as well as the magnitude
 * ones, because a round, a quarter and a down are the commonest figures in
 * football reporting and "2nd round pick" rewritten as "1st round pick" is the
 * exact failure this module exists to catch. Ordinal endings are absent from
 * `SUFFIX_MULTIPLIER`, so they contribute no extra value: "2nd" stands for 2.
 *
 * The trailing lookahead refuses a following digit as well as a following
 * letter, so the reader cannot chop "49ers" down to a bare "4" by giving back
 * the second digit. A token it cannot read whole is left for the name check.
 */
const NUMBER_RE =
  /\$?(\d[\d,]*(?:\.\d+)?)\s*(million|billion|thousand|mil|bil|mm|st|nd|rd|th|[mbk])?(?![a-z\d])/gi;

/** Spelled ordinals, which stand for the same figure a digit ordinal does. */
const ORDINAL_WORDS: Record<string, number> = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7,
  eighth: 8, ninth: 9, tenth: 10,
};

export function numberCandidates(text: string): Array<{ token: string; values: number[] }> {
  const out: Array<{ token: string; values: number[] }> = [];
  for (const m of text.matchAll(NUMBER_RE)) {
    const digits = m[1].replace(/,/g, "");
    const value = Number(digits);
    if (!Number.isFinite(value)) continue;
    const suffix = (m[2] ?? "").toLowerCase();
    const values = [value];
    const mult = SUFFIX_MULTIPLIER[suffix];
    if (mult) values.push(value * mult);
    out.push({ token: m[0].trim(), values });
  }
  return out;
}

/** Spelled ordinals in a relay string, read as the figures they are. */
function ordinalWordCandidates(text: string): Array<{ token: string; values: number[] }> {
  const out: Array<{ token: string; values: number[] }> = [];
  for (const word of text.toLowerCase().match(/[a-z]+/g) ?? []) {
    const value = ORDINAL_WORDS[word];
    if (value !== undefined) out.push({ token: word, values: [value] });
  }
  return out;
}

/** The set of numeric values a post could be read as containing. */
function postNumberSet(haystack: string): Set<number> {
  const set = new Set<number>();
  for (const { values } of numberCandidates(haystack)) for (const v of values) set.add(v);
  for (const word of haystack.toLowerCase().match(/[a-z]+/g) ?? []) {
    const n = WORD_NUMBERS[word];
    if (n !== undefined) set.add(n);
  }
  return set;
}

/** Lowercase word tokens, apostrophes and hyphens kept inside a word. */
function wordTokens(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9][a-z0-9'.-]*[a-z0-9]|[a-z0-9]/g) ?? []).map(
    stripPossessive,
  );
}

/**
 * Position words to the abbreviation a relay may use for them. "Quarterback"
 * in the post licenses "QB" in the headline: that is the same fact written the
 * way a card writes it, not an addition.
 */
const POSITION_WORDS: Record<string, string> = {
  quarterback: "qb",
  quarterbacks: "qb",
  "running back": "rb",
  "running backs": "rb",
  "wide receiver": "wr",
  "wide receivers": "wr",
  receiver: "wr",
  receivers: "wr",
  "tight end": "te",
  "tight ends": "te",
  kicker: "k",
  defense: "def",
  linebacker: "lb",
  cornerback: "cb",
  safety: "s",
  "offensive tackle": "ot",
  "offensive lineman": "ol",
  "defensive end": "de",
  "defensive tackle": "dt",
  "injured reserve": "ir",
  "head coach": "hc",
  "offensive coordinator": "oc",
  "defensive coordinator": "dc",
  "general manager": "gm",
  "defensive back": "db",
  touchdown: "td",
  touchdowns: "tds",
};

/**
 * Broadcast and roster shorthand that means one thing in football copy, keyed
 * by the short form. Read in BOTH directions: "TNF" in the post licenses
 * "Thursday Night Football" in the relay, and the spelled-out name licenses
 * the short form. A relay that expands the post's "TNF" is the same fact
 * written out, not an addition; the owner published one such relay over the
 * check on 2026-09-26.
 */
const SHORTHAND: Record<string, string> = {
  tnf: "thursday night football",
  snf: "sunday night football",
  mnf: "monday night football",
  pup: "physically unable to perform",
  nfi: "non-football injury",
};

/**
 * The city and nickname words of each team the post named by its abbreviation in
 * a matchup: "at TB", "vs. MIN", "#BUFvsMIN", and the first team of "GB vs. NE"
 * when both sides are teams. Only there. The same letters
 * elsewhere are carries (CAR), touchbacks (TB), superflex (SF), a Super Bowl
 * (LV), a shouted word (WAS, TEN) or a state (NE), and reading those as teams
 * would let a relay name a team the post never did.
 */
export function matchupTeamWords(text: string): Set<string> {
  const set = new Set<string>();
  for (const m of text.matchAll(/(?<![A-Za-z0-9])(?:[Aa]t|[Vv]s\.?|VS\.?|[Vv]ersus|[Aa]gainst|@)\s+([A-Z]{2,3})(?![A-Za-z0-9_-])/g)) {
    for (const w of TEAM_ABBREVIATIONS[m[1]] ?? []) set.add(w);
  }
  for (const m of text.matchAll(/(?<![A-Za-z0-9])([A-Z]{2,3})\s+(?:at|vs\.?|@)\s+([A-Z]{2,3})(?![A-Za-z0-9_-])/g)) {
    if (TEAM_ABBREVIATIONS[m[2]]) for (const w of TEAM_ABBREVIATIONS[m[1]] ?? []) set.add(w);
  }
  for (const m of text.matchAll(/#([A-Z]{2,3})vs([A-Z]{2,3})(?![A-Za-z0-9])/g)) {
    for (const abbr of [m[1], m[2]]) for (const w of TEAM_ABBREVIATIONS[abbr] ?? []) set.add(w);
  }
  return set;
}

/**
 * The haystack: every word of the post, plus each hyphenated word's parts
 * ("Pro-Bowl" licenses "Pro Bowl"), plus the position abbreviations the post's
 * position words license.
 */
function buildHaystack(text: string): Set<string> {
  const set = new Set<string>();
  for (const t of wordTokens(text)) {
    set.add(t);
    if (t.includes("-")) for (const part of t.split("-")) if (part) set.add(part);
  }
  const lower = text.toLowerCase();
  for (const [word, abbr] of Object.entries(POSITION_WORDS)) {
    if (lower.includes(word)) set.add(abbr);
  }
  for (const w of matchupTeamWords(text)) set.add(w);
  addTeamShortNames(set, text);
  for (const [short, long] of Object.entries(SHORTHAND)) {
    if (set.has(short)) for (const w of long.split(/[\s-]+/)) set.add(w);
    if (lower.includes(long)) set.add(short);
  }
  // A football abbreviation and its plural are the same word: "TD" licenses
  // "TDs". A fixed list, never every short word: pluralising any two-letter
  // word let "jet sweep" license "Jets" and "PAT" license "Pats".
  for (const abbr of PLURAL_ABBREVIATIONS) {
    if (set.has(abbr)) set.add(`${abbr}s`);
    if (set.has(`${abbr}s`)) set.add(abbr);
  }
  return set;
}

const PLURAL_ABBREVIATIONS = ["td", "int", "qb", "rb", "wr", "te", "lb", "cb", "dt", "de", "ol", "dl"];

/** True when `token` is in the text as written, with no letter or digit against it. */
function standsAlone(text: string, token: string): boolean {
  let from = 0;
  for (;;) {
    const at = text.indexOf(token, from);
    if (at < 0) return false;
    const before = at > 0 ? text[at - 1] : " ";
    const after = at + token.length < text.length ? text[at + token.length] : " ";
    if (!/[A-Za-z0-9]/.test(before) && !/[A-Za-z0-9]/.test(after)) return true;
    from = at + 1;
  }
}

/**
 * Position and role abbreviations to the words a relay may spell them out as.
 * The reverse of POSITION_WORDS. Every word here is a common noun: none of
 * them can smuggle in a player or a team.
 */
export const ABBREVIATION_WORDS: Record<string, readonly string[]> = {
  QB: ["quarterback"],
  RB: ["running", "back"],
  WR: ["wide", "receiver"],
  TE: ["tight", "end"],
  K: ["kicker"],
  LB: ["linebacker"],
  CB: ["cornerback"],
  S: ["safety"],
  DB: ["defensive", "back"],
  OT: ["offensive", "tackle"],
  OL: ["offensive", "lineman", "line"],
  DL: ["defensive", "lineman", "line"],
  DE: ["defensive", "end"],
  DT: ["defensive", "tackle"],
  HC: ["head", "coach"],
  OC: ["offensive", "coordinator"],
  DC: ["defensive", "coordinator"],
  GM: ["general", "manager"],
  IR: ["injured", "reserve"],
  TD: ["touchdown"],
};

/**
 * Team abbreviations as reporters write them, to the city and nickname they
 * stand for. Read in capitals only, and only in a matchup (see buildHaystack).
 * "NO" is left out because "vs. NO" is too easy to shout. An abbreviation
 * licenses the city as well as the nickname because "at TB" is the place and
 * the club at once; the pair check still refuses a city joined to the wrong
 * nickname, and reads the word before "Bay" to tell Green Bay from Tampa Bay.
 */
export const TEAM_ABBREVIATIONS: Record<string, readonly string[]> = {
  ARI: ["arizona", "cardinals"],
  ATL: ["atlanta", "falcons"],
  BAL: ["baltimore", "ravens"],
  BUF: ["buffalo", "bills"],
  CAR: ["carolina", "panthers"],
  CHI: ["chicago", "bears"],
  CIN: ["cincinnati", "bengals"],
  CLE: ["cleveland", "browns"],
  DAL: ["dallas", "cowboys"],
  DEN: ["denver", "broncos"],
  DET: ["detroit", "lions"],
  GB: ["green", "bay", "packers"],
  HOU: ["houston", "texans"],
  IND: ["indianapolis", "colts"],
  JAX: ["jacksonville", "jaguars", "jags"],
  JAC: ["jacksonville", "jaguars", "jags"],
  KC: ["kansas", "city", "chiefs"],
  LV: ["las", "vegas", "raiders"],
  LAC: ["los", "angeles", "chargers"],
  LAR: ["los", "angeles", "rams"],
  MIA: ["miami", "dolphins"],
  MIN: ["minnesota", "vikings"],
  NE: ["new", "england", "patriots", "pats"],
  NYG: ["new", "york", "giants"],
  NYJ: ["new", "york", "jets"],
  PHI: ["philadelphia", "eagles"],
  PIT: ["pittsburgh", "steelers"],
  SF: ["san", "francisco", "49ers", "niners"],
  SEA: ["seattle", "seahawks"],
  TB: ["tampa", "bay", "buccaneers", "bucs"],
  TEN: ["tennessee", "titans"],
  WAS: ["washington", "commanders"],
  WSH: ["washington", "commanders"],
};

/**
 * A nickname's short form and the nickname, the same team either way. A
 * nickname never licenses a city: "Chargers" in a post is not "Los Angeles".
 */
export const TEAM_SHORT_NAMES: ReadonlyArray<readonly [string, string]> = [
  ["Bucs", "buccaneers"],
  ["Jags", "jaguars"],
  ["Pats", "patriots"],
  ["Niners", "49ers"],
];

/**
 * The words a post's position and round shorthand may be spelled out as: "S
 * Jessie Bates" licenses "Safety", "HC" licenses "Head Coach", "R4" licenses
 * "Round 4". Read from the text as written, in capitals, so the word "de" or
 * "te" inside a sentence licenses nothing. For the NAME check only: these are
 * common words ("back", "end", "line"), and counting them as the post's
 * content would let a fact value pass on a word the post never used.
 */
function spelledOutShorthand(text: string): string[] {
  const out: string[] = [];
  for (const [abbr, words] of Object.entries(ABBREVIATION_WORDS)) {
    // Only directly in front of a capitalized word, the way a position is
    // written before a name ("S Jessie Bates"). "In OT.", "U.S. troops",
    // "Washington, DC." and "GM everyone" are not positions.
    if (new RegExp(`(?<![A-Za-z0-9.'_-])${abbr} (?=[A-Z])`).test(text)) out.push(...words);
  }
  // The figure is the number check's business.
  if (/(?<![A-Za-z0-9])R[1-7](?![A-Za-z0-9])/.test(text) || /(?<![A-Za-z0-9])Rd\.? ?[1-7](?![A-Za-z0-9])/.test(text)) {
    out.push("round");
  }
  return out;
}

/** Verbs whose past does not end in "ed", each with the form it is compared as. */
const IRREGULAR_STEMS: Record<string, string> = {
  held: "hold", sat: "sit", ran: "run", tore: "tear", torn: "tear", broke: "break",
  broken: "break", left: "leave", went: "go", gone: "go", made: "make", took: "take",
  taken: "take", gave: "give", given: "give", told: "tell", lost: "lose", won: "win",
  threw: "throw", thrown: "throw", caught: "catch", kept: "keep", sent: "send",
  paid: "pay", chose: "choose", chosen: "choose", underwent: "undergo", began: "begin",
  begun: "begin", fell: "fall", fallen: "fall", came: "come", met: "meet", led: "lead",
  felt: "feel", brought: "bring", dealt: "deal", sought: "seek", spoke: "speak",
};

/** Adds each nickname's short form where the set has the nickname, and the nickname where the text has the short form. */
function addTeamShortNames(set: Set<string>, text: string): void {
  for (const [short, full] of TEAM_SHORT_NAMES) {
    // The short name is read capitalized, so "he pats the ball" is not a team.
    if (standsAlone(text, short)) set.add(full);
    if (set.has(full)) set.add(short.toLowerCase());
  }
}

/**
 * A crude stem so "Activated" at the start of a headline matches "activate"
 * or "activating" in the post. This is the form a CAPITALIZED word is compared
 * by, so it stays narrow: every extra rule here is a surname that passes on an
 * unrelated word ("Manning" on "53-man").
 */
function stems(token: string): string[] {
  const out = new Set<string>([token]);
  for (const suffix of ["ed", "ing", "es", "s", "d"]) {
    if (token.length > suffix.length + 2 && token.endsWith(suffix)) {
      out.add(token.slice(0, -suffix.length));
      if (suffix === "ing" || suffix === "ed") out.add(`${token.slice(0, -suffix.length)}e`);
    }
  }
  return [...out];
}

/**
 * The wider stem a fact value's content words are compared by, on both sides:
 * "held out" matches "hold out", "shut down" matches "shutting" and
 * "placement" matches "placed". A fact value has already had every
 * capitalized word in it through the name check, so the looser match here can
 * reword the post but cannot name anyone.
 */
function looseStems(token: string): string[] {
  const out = new Set<string>(stems(token));
  const irregular = IRREGULAR_STEMS[token];
  if (irregular) out.add(irregular);
  for (const suffix of ["ed", "ing"]) {
    if (token.length > suffix.length + 2 && token.endsWith(suffix)) {
      const base = token.slice(0, -suffix.length);
      // "shutting" and "stopped" double the last letter of "shut" and "stop".
      if (base.length > 2 && base[base.length - 1] === base[base.length - 2]) out.add(base.slice(0, -1));
    }
  }
  for (const suffix of ["ments", "ment"]) {
    if (token.length > suffix.length + 3 && token.endsWith(suffix)) {
      const base = token.slice(0, -suffix.length);
      out.add(base);
      // "placement" is "place" and "placed".
      if (base.endsWith("e")) out.add(base.slice(0, -1));
    }
  }
  return [...out];
}

/** Verbs whose past is the verb itself. */
const UNCHANGED_PAST = new Set(["shut", "cut", "put", "set", "hit", "quit"]);

/**
 * The verbs of a post, stemmed, from the words it wrote in lowercase. A word
 * the post capitalized is a name or a team, and a name must never stem down to
 * license another one: "Browns" is not "Brown" and "Daniels" is not "Daniel".
 */
function postVerbStems(text: string): Set<string> {
  const set = new Set<string>();
  for (const raw of text.split(/\s+/)) {
    const word = raw.replace(/^[^A-Za-z0-9@#]+/, "");
    if (!/^[a-z]/.test(word) || word.includes("://")) continue;
    for (const t of wordTokens(word)) for (const st of looseStems(t)) set.add(st);
  }
  return set;
}

/**
 * True when a capitalized word that opens a sentence is a past-tense verb the
 * post used in another form: "Benched" on "benching", "Missed" on "missing",
 * "Shut" on "shutting". Only a word ending in "ed", or a verb whose past is
 * itself, so a surname that is also a verb ("Rush", "Chase", "Love", "Cook")
 * gets nothing from the post's "rushing" or "loved".
 */
function isRewordedVerb(key: string, verbStems: ReadonlySet<string>): boolean {
  if (UNCHANGED_PAST.has(key)) return verbStems.has(key);
  if (key.length < 5 || !key.endsWith("ed")) return false;
  const base = key.slice(0, -2);
  const forms = [base, `${base}e`];
  if (base.length > 2 && base[base.length - 1] === base[base.length - 2]) forms.push(base.slice(0, -1));
  return forms.some((f) => f.length >= 3 && verbStems.has(f));
}

/**
 * Curly apostrophes and quotes as their plain forms. X posts are typed on
 * phones, which write "won't" with a curly apostrophe; the relay is written
 * with a plain one, and the two are the same word. Built from character codes
 * so this file stays plain ASCII.
 */
const CURLY_SINGLE = new RegExp(`[${String.fromCharCode(0x2018, 0x2019, 0x201b, 0x02bc)}]`, "g");
const CURLY_DOUBLE = new RegExp(`[${String.fromCharCode(0x201c, 0x201d)}]`, "g");
export function straighten(text: string): string {
  return text.replace(CURLY_SINGLE, "'").replace(CURLY_DOUBLE, '"');
}

/** Letters and digits only, lowercased: how a name is compared with a handle. */
export function bareWord(word: string): string {
  return stripPossessive(word.toLowerCase()).replace(/[^a-z0-9]/g, "");
}

/**
 * The X handles a post mentions, bare. "@tyschmit" is how the post named Ty
 * Schmit, and "@EquitySports" is Equity Sports: two or three words in a row
 * that spell a handle exactly are that account's name, not an invention.
 */
export function postHandles(text: string): Set<string> {
  const set = new Set<string>();
  // Not an email address: nothing word-like may sit against the at sign.
  for (const m of text.matchAll(/(?<![A-Za-z0-9._])@([A-Za-z0-9_]{2,15})/g)) set.add(m[1].toLowerCase().replace(/_/g, ""));
  return set;
}

/**
 * The positions of the words that are part of a run of two or three spelling
 * a handle. A run never crosses punctuation: "Signed by Josh. Allen is out"
 * does not spell "@joshallen".
 */
export function wordsSpellingHandles(rawWords: string[], handles: ReadonlySet<string>): Set<number> {
  const out = new Set<number>();
  if (handles.size === 0) return out;
  const bare = rawWords.map(bareWord);
  const endsPhrase = rawWords.map((w) => /[.!?,;:)]["']*$/.test(w));
  for (const len of [2, 3]) {
    for (let start = 0; start + len <= rawWords.length; start++) {
      const run = bare.slice(start, start + len);
      if (!run.every(Boolean) || !handles.has(run.join(""))) continue;
      if (endsPhrase.slice(start, start + len - 1).some(Boolean)) continue;
      for (let i = start; i < start + len; i++) out.add(i);
    }
  }
  return out;
}

function stripPossessive(token: string): string {
  return token.replace(/'s$/, "").replace(/'$/, "").replace(/\.+$/, "");
}

/**
 * A name candidate starts with a capital or a digit and carries at least one
 * letter. The digit opening is there for the one NFL team whose name begins
 * with a number: rejecting every digit-leading token exempted "49ers" from the
 * check entirely. A token that is only digits is the number check's business.
 */
function isCapitalizedName(token: string): boolean {
  if (token.length < 2) return false;
  if (/^\d+$/.test(token)) return false;
  if (!/^[A-Z0-9]/.test(token)) return false;
  if (!/[A-Za-z]/.test(token)) return false;
  return /^[A-Z0-9][A-Za-z0-9'.-]*$/.test(token);
}

/** Every word a name in a relay may use: the post's own, and the linked names'. */
export function licensedWords(post: GroundingPost): { words: Set<string>; bare: Set<string> } {
  const text = postText(post);
  const words = buildHaystack(text);
  for (const word of spelledOutShorthand(text)) words.add(word);
  for (const name of [...post.playerNames, ...post.teamNames]) {
    for (const t of wordTokens(name)) {
      words.add(t);
      if (t.includes("-")) for (const part of t.split("-")) if (part) words.add(part);
    }
  }
  // "Bucs" for a team linked as the Buccaneers.
  addTeamShortNames(words, "");
  return { words, bare: new Set([...words].map((h) => h.replace(/[^a-z0-9]/g, ""))) };
}

function postText(post: GroundingPost): string {
  return straighten([post.text, post.quotedText ?? "", post.retweetedText ?? ""].join("\n"));
}

/**
 * The words of `text` that name an NFL team, or a player or team from
 * modelNames, which neither the post nor a link licenses. Used on fact labels,
 * the timeline, the web address and the tags: text whose other words cannot be
 * told from framing. `capitalized` skips lowercase words, for text written as
 * prose.
 */
export function ungroundedNames(
  post: GroundingPost,
  text: string,
  { capitalized = false }: { capitalized?: boolean } = {},
): string[] {
  const { words, bare } = licensedWords(post);
  const isLicensed = (word: string) => words.has(word) || bare.has(word);
  const suspect = new Set([...NFL_TEAM_WORDS].filter((w) => !isLicensed(w)));
  const runTogether: string[] = [];
  for (const name of post.modelNames ?? []) {
    const parts = straighten(name).split(/[\s-]+/).map(bareWord).filter(Boolean);
    const unlicensed = parts.filter(
      (w) => w.length >= 3 && w !== "iii" && !SKIP_CAPITALISED.has(w) && !isLicensed(w),
    );
    for (const w of unlicensed) suspect.add(w);
    if (unlicensed.length > 0 && parts.length > 1) runTogether.push(parts.join(""));
  }

  const raw = straighten(text).split(/\s+/).filter(Boolean);
  const spelled = wordsSpellingHandles(raw, postHandles(postText(post)));
  const out: string[] = [];
  for (const [i, word] of raw.entries()) {
    if (spelled.has(i)) continue;
    for (const part of word.split(/[-/_]+/)) {
      const token = part.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, "");
      if (!token || (capitalized && !/^[A-Z0-9]/.test(token))) continue;
      const key = bareWord(token);
      // "JalinHyatt", the way a tag is written.
      if (suspect.has(key) || runTogether.some((name) => key.includes(name))) out.push(token);
    }
  }
  return out;
}

export function checkRelayGrounding(post: GroundingPost, storedRelay: GroundingRelay): GroundingResult {
  const haystackText = postText(post);
  const relay: GroundingRelay = {
    headline: straighten(storedRelay.headline),
    facts: storedRelay.facts.map((f) => ({ label: straighten(f.label), value: straighten(f.value) })),
    timeline: storedRelay.timeline === null ? null : straighten(storedRelay.timeline),
  };
  const handles = postHandles(haystackText);
  // Two haystacks, deliberately. The name check may draw on the names the
  // matcher resolved ("Eagles" when the post said "PHI"); plan 4.6 grants that
  // allowance to the name check only, so the fact content-word check reads the
  // post's own words, and the team a matchup abbreviation or a short name in
  // the post stands for, and nothing else.
  const postHaystack = buildHaystack(haystackText);
  const { words: haystack, bare: haystackBare } = licensedWords(post);
  const postStems = new Set([...postHaystack].flatMap(looseStems));
  const verbStems = postVerbStems(haystackText);
  const resolvedTeamWords = new Set(post.teamNames.flatMap((name) => wordTokens(name)));
  const postNumbers = postNumberSet(haystackText);

  const failures: GroundingFailure[] = [];

  const checkNumbers = (text: string, where: GroundingFailure["where"]) => {
    for (const { token, values } of [...numberCandidates(text), ...ordinalWordCandidates(text)]) {
      if (!values.some((v) => postNumbers.has(v))) {
        failures.push({ check: "number", token, where });
      }
    }
  };

  const checkNames = (
    text: string,
    where: GroundingFailure["where"],
    alsoSkip?: ReadonlySet<string>,
  ) => {
    // Walk the raw whitespace-split words and trim each one here, so the token
    // and the word it came from can never fall out of step. Building the two
    // arrays separately dropped punctuation-only words from one and not the
    // other, which shifted the sentence-start flag onto the wrong token for the
    // rest of the string.
    const rawWords = text.split(/\s+/).filter(Boolean);
    const handleWords = wordsSpellingHandles(rawWords, handles);
    let sentenceStart = true;
    for (const [index, raw] of rawWords.entries()) {
      const startsSentence = sentenceStart;
      sentenceStart = /[.!?:]["')]*$/.test(raw);
      const token = raw.replace(/^[^A-Za-z0-9$]+|[^A-Za-z0-9]+$/g, "");
      if (!token) continue;
      if (!isCapitalizedName(token)) continue;
      const key = stripPossessive(token.toLowerCase());
      if (SKIP_CAPITALISED.has(key)) continue;
      if (alsoSkip?.has(key)) continue;
      // A token the number reader can read whole ("54M", "12th") is a figure,
      // and the number check has already decided it. Only one it cannot read at
      // all ("49ers") reaches the name check.
      if (/^\d/.test(token) && numberCandidates(token).length > 0) continue;
      if (haystack.has(key)) continue;
      // "Ja'Marr" and "JaMarr", "St." and "St": one more try without punctuation.
      const bare = key.replace(/[^a-z0-9]/g, "");
      if (bare && haystackBare.has(bare)) continue;
      // "Rams-Giants" is two teams the post named, joined the way a matchup is
      // written. Each part must pass on its own; the pair adds no claim.
      if (key.includes("-")) {
        const parts = key.split("-").filter(Boolean);
        if (parts.length > 1 && parts.every((p) => haystack.has(p) || haystackBare.has(p.replace(/[^a-z0-9]/g, "")))) continue;
      }
      // A number written as a word ("Four") is a number, and the number check
      // already decided it.
      if (WORD_NUMBERS[key] !== undefined && postNumbers.has(WORD_NUMBERS[key])) continue;
      // The first word of a sentence is capitalized whether or not it is a
      // name. Let it through when a stem of it is in the post ("Activated"
      // against "activate").
      // Never for a team word: "Pats" stems to "pat", which a post about a
      // missed PAT contains, and a team is exactly what must not be invented.
      if (
        startsSentence &&
        !NFL_TEAM_WORDS.has(key) &&
        stems(key).some((st) => haystack.has(st) || haystackBare.has(st))
      ) {
        continue;
      }
      // "Benched" when the post said "his benching": a verb, not a name.
      if (startsSentence && !NFL_TEAM_WORDS.has(key) && isRewordedVerb(key, verbStems)) continue;
      // "Ty Schmit" when the post said "@tyschmit".
      if (handleWords.has(index)) continue;
      failures.push({ check: "name", token, where });
    }
  };

  // The post's own words in order, so a pair the reporter wrote ("Pittsburgh
  // Panthers" about a college player) is recognized as theirs.
  const postWords = ` ${wordTokens(haystackText).join(" ")} `;

  // A city word directly followed by a nickname must be a real team, or a pair
  // the post itself wrote. See CITY_NICKNAMES for why the word checks miss it.
  const checkTeamPairs = (text: string, where: GroundingFailure["where"]) => {
    // Hyphens split too, so "Buffalo-Chargers" is read as the pair it is: the
    // name check lets a hyphenated token through when both halves pass alone.
    const rawWords = text.split(/[\s-]+/).filter(Boolean);
    for (let i = 1; i < rawWords.length; i++) {
      // Punctuation between the two words ("in Buffalo, Chargers") breaks the pair.
      if (/[^A-Za-z0-9]$/.test(rawWords[i - 1])) continue;
      const city = stripPossessive(rawWords[i - 1].replace(/^[^A-Za-z0-9]+/, "").toLowerCase());
      const nickname = stripPossessive(
        rawWords[i].replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, "").toLowerCase(),
      );
      if (!NFL_NICKNAMES.has(nickname)) continue;
      let allowed = CITY_NICKNAMES[city];
      // Two teams play in a Bay. The word before it says which: "Green Bay
      // Buccaneers" is not a team though "Bay Buccaneers" reads like one.
      if (city === "bay" && i >= 2) {
        const before = rawWords[i - 2].replace(/[^A-Za-z]/g, "").toLowerCase();
        if (before === "green") allowed = ["packers"];
        else if (before === "tampa") allowed = ["buccaneers", "bucs"];
      }
      if (!allowed || allowed.includes(nickname)) continue;
      if (postWords.includes(` ${city} ${nickname} `)) continue;
      const token = `${rawWords[i - 1]} ${rawWords[i]}`.replace(/[^A-Za-z0-9]+$/, "");
      failures.push({ check: "name", token, where });
    }
  };

  const checkInventedNames = (text: string, where: GroundingFailure["where"]) => {
    for (const token of ungroundedNames(post, text, { capitalized: true })) {
      failures.push({ check: "name", token, where });
    }
  };

  checkNumbers(relay.headline, "headline");
  checkNames(relay.headline, "headline");
  checkTeamPairs(relay.headline, "headline");
  if (relay.timeline) {
    checkNumbers(relay.timeline, "timeline");
    checkTeamPairs(relay.timeline, "timeline");
    checkInventedNames(relay.timeline, "timeline");
  }

  for (const fact of relay.facts) {
    checkNumbers(fact.value, "fact");
    checkNames(fact.value, "fact");
    checkTeamPairs(fact.value, "fact");
    checkTeamPairs(fact.label, "fact");
    // The label renders in the card's <dt> and in the Discord text as
    // "Label: value". Only names in it are checked (see NFL_TEAM_WORDS).
    checkInventedNames(fact.label, "fact");

    const contentWords = wordTokens(fact.value).filter(
      (w) => w.length >= 3 && !STOPWORDS.has(w) && !/^\d/.test(w),
    );
    if (contentWords.length === 0) continue; // a bare number or a yes/no: the number check decided
    // Plan 4.6 bullet 3 is unconditional: a fact value with content words must
    // share one with the post. There is no escape for a value whose numbers all
    // matched, because the words around a matched number are exactly where an
    // invented detail hides. The match reads stems on both sides, so "not
    // placed on injured reserve" shares "place" with "decided not to place".
    if (contentWords.some((w) => looseStems(w).some((st) => postHaystack.has(st) || postStems.has(st)))) continue;
    // A value that is nothing but an account the post mentioned by its handle
    // ("Ty Schmit" on "@tyschmit"). Any other word in it must still come from
    // the post, so a handle cannot carry an invented detail through.
    const valueWords = fact.value.split(/\s+/).filter(Boolean);
    const spelled = wordsSpellingHandles(valueWords, handles);
    if (spelled.size > 0) {
      const named = new Set([...spelled].map((i) => bareWord(valueWords[i])));
      if (contentWords.every((w) => named.has(bareWord(w)))) continue;
    }
    // A fact labeled plainly "Team" whose value is nothing but a team the
    // matcher resolved ("Team: Commanders" on a post that said "HC Dan Quinn"
    // about a Commanders linebacker) states the match, which the name check
    // already allows in the headline. Only that label: "Former team:
    // Commanders" on a post about a signing with the Chiefs is a claim about
    // the past that the post never made, and it still fails.
    if (
      fact.label.trim().toLowerCase() === "team" &&
      contentWords.every((w) => resolvedTeamWords.has(w))
    ) {
      continue;
    }
    failures.push({ check: "fact", token: fact.value, where: "fact" });
  }

  return { ok: failures.length === 0, failures };
}
