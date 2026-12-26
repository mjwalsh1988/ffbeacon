/**
 * Does this post name this player?
 *
 * The categorizer answers with player names, and a name it answers with may be
 * a guess: a post that said only "JSN" came back as "Jalin Hyatt", a real
 * player nobody had mentioned, and he was linked and published. An exact match
 * in the players table proves the player exists. This module proves the post
 * is about him, and the matcher (./match.ts) links nobody without it.
 *
 * A player is named when the post, its quoted text or its retweeted text has
 * any of these. Words are compared whole, never as substrings.
 *
 *   surname    Any part of it, capitalized: "Smith-Njigba" or "Njigba",
 *              "St. Brown" or "Brown". Not when it is the first name of somebody
 *              else: "Chase Young" does not name Ja'Marr Chase.
 *   first name Capitalized, and not the first name of somebody else: "Josh" in
 *              "Josh Allen" does not name Josh Jacobs.
 *   handle     An X handle that spells the whole name.
 *   initials   In capitals: JSN, CMC, ARSB, AJB. Never when the letters are a
 *              team, a position or other common shorthand (TD, SEA, MVP).
 *
 * A word that is also an NFL team's city or nickname names nobody by itself:
 * "Dallas" is not Dallas Goedert and "Washington" is not Parker Washington.
 *
 * It errs toward "no". A wrong "no" is one click in Moderation; a wrong "yes"
 * is a false report on the site and in Discord. A first name, a surname or
 * initials alone (partsOfName) can stand for several men, so the matcher asks
 * for a second sign when other players share them (postGivesPosition is one) and
 * refuses a man when the post spells out another (postNamesNamesake).
 *
 * Pure. No I/O.
 */

import {
  ABBREVIATION_WORDS,
  NFL_TEAM_WORDS,
  SKIP_CAPITALISED,
  TEAM_ABBREVIATIONS,
  postHandles,
  straighten,
  wordsSpellingHandles,
} from "@/lib/relays/grounding";

export interface PostText {
  text: string;
  quotedText?: string | null;
  retweetedText?: string | null;
}

function textField(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const text = (value as { text?: unknown }).text;
  return typeof text === "string" ? text : null;
}

/** The text of a post, from a source item or a stored ingestion row. */
export function postTextOf(post: { text: string | null; quoted?: unknown; retweeted?: unknown }): PostText {
  return {
    text: post.text ?? "",
    quotedText: textField(post.quoted),
    retweetedText: textField(post.retweeted),
  };
}

const SUFFIXES = new Set(["jr", "sr", "ii", "iii", "iv", "v"]);

/** Surname particles that name nobody alone: "Van" is not Kyle Van Noy. */
const PARTICLES = new Set(["van", "von", "der", "den", "del", "los", "las", "san", "saint"]);

/**
 * Names that are also ordinary words a sentence opens with ("Will he play?",
 * "Love this"). At the start of a sentence, or in capitals, they are not read
 * as names.
 */
const ORDINARY_WORDS = new Set([
  "will", "mark", "drew", "case", "grant", "chance", "rush", "love", "likely", "means", "little",
  "early", "long", "strong", "best", "may", "major", "price", "power", "key", "sure", "bright",
]);

/**
 * Capital-letter shorthand that is never read as a player's initials. Team
 * abbreviations and the grounding check's own list of ordinary words are
 * checked as well (isShorthand).
 */
const SHORTHAND = new Set(
  (
    // Positions and staff.
    "QB QBS RB RBS WR WRS TE TES FB HB LB LBS CB CBS DB DBS DE DT NT DL OL OT OG LT LG RG RT IOL IDL ILB OLB MLB " +
    "SS FS LS PK KR PR ST DST DEF HC OC DC GM AGM VP CEO COO CFO EDGE FLEX SFLEX " +
    // Statistics, scoring and fantasy terms.
    "TD TDS INT INTS FG FGS XP XPS PAT PATS YD YDS YAC YPC YPA YPG YPRR REC RECS ATT CMP COMP TGT TGTS FF FR FUM AVG PTS " +
    "PPR ADP DFS IDP ROS WAR EPA DVOA CPOE QBR RPO PA PI DPI OPI MPH TBA TBD DTD NGS SP " +
    // Injury, roster and contract terms.
    "IR PUP NFI DNP LP FP GTD OUT MRI ACL MCL PCL LCL UCL AC CT CTE PRP ER OR FA UFA RFA ERFA EFA NTC CBA PS PED DUI DWI " +
    // Awards and leagues.
    "MVP OPOY DPOY OROY DROY CPOY ROY COY POY HOF POTW POTY WC NFL NFLPA AFC NFC AFCE AFCN AFCS AFCW NFCE NFCN NFCS NFCW SB " +
    "TNF SNF MNF RZ OTA OTAS NCAA CFB CFP NIL SEC ACC MAC NBA WNBA MLB NHL MLS XFL UFL USFL CFL UFC WWE " +
    "USC LSU UCLA OSU TCU SMU BYU UNC UCF USF UGA UVA UAB UTSA FSU MSU PSU ND OU UT " +
    // Coaches, reporters' shorthand and media.
    "KOC BOB BB AP UPI ESPN CBS NBC FOX ABC NFLN SVP PFF PFT PFN SI NYT TV AM PM ET PT EST EDT CST PST " +
    // Internet shorthand and shouted words.
    "RT QT DM HT IG TY PSA NEWS READ LOT II III IV ICYMI BTW FYI IMO IMHO LOL LMAO OMG WTF GOAT AKA ASAP DIY FAQ AI OK YES NO VS WOW BIG WIN WON " +
    "ALL ONE TWO TOP GET GOT LET SEE WHO WHY HOW TOO YOU YOUR OUR ANY WAY MAN RUN BYE BOOM ZERO FIRE GO SO IF DO ME MY WE US USA UK EU NYC " +
    // Teams as some outlets write them, and state codes.
    "NO LA ARZ BLT CLV HST OAK SD STL GNB KAN NOR NWE SFO TAM LVR JAX " +
    "AL AK AZ AR CA CO FL GA HI ID IL IN IA KS KY MA MD ME MI MN MO MS MT NC NE NH NJ NM NV NY OH PA RI SC TN TX VA VT WA WI WV WY"
  ).split(" "),
);

interface Token {
  word: string;
  lower: string;
  /** What stands between the previous word and this one; null for the first. */
  gap: string | null;
}

/** Plain letters, "A.J." as "AJ", possessives and apostrophes gone. */
function plain(text: string): string {
  return straighten(text)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/(?<![A-Za-z])(?:[A-Za-z]\.)+[A-Za-z](?![A-Za-z])/g, (m) => m.replace(/\./g, ""))
    .replace(/'s(?![A-Za-z])/gi, "")
    .replace(/'/g, "");
}

function joined(post: PostText): string {
  return [post.text, post.quotedText ?? "", post.retweetedText ?? ""].join("\n");
}

/** Every word of the post. Links and handles are not words. */
function tokenize(post: PostText): Token[] {
  const text = plain(
    joined(post)
      .replace(/https?:\/\/\S+/gi, " ")
      .replace(/(?<![A-Za-z0-9._])@[A-Za-z0-9_]+/g, " "),
  );
  const out: Token[] = [];
  let end = 0;
  for (const m of text.matchAll(/[A-Za-z0-9]+/g)) {
    out.push({ word: m[0], lower: m[0].toLowerCase(), gap: out.length === 0 ? null : text.slice(end, m.index) });
    end = m.index + m[0].length;
  }
  return out;
}

const isCapitalized = (word: string) => /^[A-Z]/.test(word);
const isAllCaps = (word: string) => /^[A-Z]{2,}$/.test(word);

function isShorthand(word: string): boolean {
  return SHORTHAND.has(word) || TEAM_ABBREVIATIONS[word] !== undefined || SKIP_CAPITALISED.has(word.toLowerCase());
}

function startsSentence(tokens: Token[], i: number): boolean {
  const gap = tokens[i].gap;
  if (gap === null || gap.includes("\n")) return true;
  // "J. Love": the period belongs to the initial.
  if (/^[A-Z]{1,2}$/.test(tokens[i - 1].word) && /^\.\s*$/.test(gap)) return false;
  return /[^\s,"()&/-]/.test(gap);
}

/** True when the word at `i` is a capitalized name rather than an ordinary word. */
function readsAsName(tokens: Token[], i: number): boolean {
  const { word, lower } = tokens[i];
  if (!isCapitalized(word) || NFL_TEAM_WORDS.has(lower)) return false;
  return !(ORDINARY_WORDS.has(lower) && (isAllCaps(word) || startsSentence(tokens, i)));
}

/** Within one added, dropped or changed letter. */
function nearlySame(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < Math.min(a.length, b.length) - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  return Math.max(a.length, b.length) - start - end <= 1;
}

/**
 * The surname as reporters mistype it: "Ratler" for Rattler, "Tyon" for Tyson,
 * "Mayefractured" for "Maye fractured". Read only right after the first name.
 */
function isMistyped(word: string, ownWords: ReadonlySet<string>): boolean {
  return [...ownWords].some((own) => own.length >= 4 && (word.startsWith(own) || nearlySame(word, own)));
}

/**
 * True when the word after a first name (or two initials) is somebody else's
 * surname, so the name belongs to another person: "Josh Allen", "T.J. Watt".
 */
function belongsToAnother(tokens: Token[], i: number, ownWords: ReadonlySet<string>): boolean {
  const next = tokens[i + 1];
  if (!next || next.gap === null) return false;
  const caps = isAllCaps(tokens[i].word);
  if (!/^\s+$/.test(next.gap) && !(caps && /^\.\s*$/.test(next.gap))) return false;
  if (!isCapitalized(next.word) || ownWords.has(next.lower)) return false;
  if (SKIP_CAPITALISED.has(next.lower) || isMistyped(next.lower, ownWords)) return false;
  // "Saquon TD" and "CJ MVP" are the player; "JOSH ALLEN" is a shouted name.
  if (isAllCaps(next.word)) return caps && !isShorthand(next.word);
  return true;
}

interface NameParts {
  /** The first name's hyphen parts: ["Amon", "Ra"]. */
  first: string[];
  /** The hyphen parts of everything after it: ["St", "Brown"]. */
  last: string[];
  junior: boolean;
}

function splitName(fullName: string): NameParts | null {
  const words = plain(fullName)
    .split(/\s+/)
    .map((w) => w.replace(/[^A-Za-z0-9-]/g, ""))
    .filter(Boolean);
  let junior = false;
  while (words.length > 1 && SUFFIXES.has(words[words.length - 1].toLowerCase())) {
    junior = words.pop()?.toLowerCase() === "jr" || junior;
  }
  if (words.length === 0) return null;
  const parts = (w: string) => w.split("-").filter(Boolean);
  return { first: parts(words[0]), last: words.slice(1).flatMap(parts), junior };
}

/**
 * The initials a player may be written as: JSN, CMC (a capital inside the
 * surname counts), ARSB, AJB, and OBJ where the stored name carries "Jr".
 */
export function playerInitialisms(fullName: string): Set<string> {
  const name = splitName(fullName);
  if (!name || name.last.length === 0) return new Set();
  let forms = [name.first.map((w) => (/^[A-Z]{2,3}$/.test(w) ? w : w[0].toUpperCase())).join("")];
  for (const word of name.last) {
    const options = new Set([word[0].toUpperCase()]);
    const capitals = word.replace(/[^A-Z]/g, "");
    if (capitals.length > 1 && !isAllCaps(word)) options.add(capitals);
    forms = forms.flatMap((f) => [...options].map((o) => f + o));
  }
  if (name.junior) forms.push(...forms.map((f) => `${f}J`));
  return new Set(forms.filter((f) => /^[A-Z]{2,5}$/.test(f)));
}

/** Too many shouted words to tell initials from a word in capitals. */
function isShouted(tokens: Token[]): boolean {
  const words = tokens.filter((t) => /^[A-Za-z]{4,}$/.test(t.word));
  const caps = words.filter((t) => isAllCaps(t.word)).length;
  return caps >= 3 && caps * 2 > words.length;
}

function initialismsIn(tokens: Token[]): Set<string> {
  const out = new Set<string>();
  if (isShouted(tokens)) return out;
  for (const [i, { word }] of tokens.entries()) {
    if (!/^[A-Z]{2,5}$/.test(word) || isShorthand(word)) continue;
    // "A.J. Brown" is not a mention of Aaron Jones.
    if (word.length === 2 && belongsToAnother(tokens, i, new Set())) continue;
    out.add(word);
  }
  return out;
}

/** The capital-letter tokens of a post that could be somebody's initials. */
export function postInitialisms(post: PostText): Set<string> {
  return initialismsIn(tokenize(post));
}

/** One short form of a player's name, as the post writes it. */
export interface NamePart {
  kind: "first" | "surname" | "initials";
  word: string;
}

type PartUse = NamePart & { index: number };

/** True when the post itself names this player. See the file header. */
export function postNamesPlayer(post: PostText, fullName: string | null): boolean {
  const named = howNamed(tokenize(post), post, fullName);
  return named.certain || named.parts.length > 0;
}

/**
 * The short forms that are all the post has of this player: a first name, one
 * word of a surname, or initials. Empty when it names him in full, by handle or
 * by a whole surname of several words, and when it does not name him.
 */
export function partsOfName(post: PostText, fullName: string | null): NamePart[] {
  const { certain, parts } = howNamed(tokenize(post), post, fullName);
  if (certain) return [];
  return [...new Map(parts.map(({ kind, word }) => [`${kind} ${word}`, { kind, word }])).values()];
}

/**
 * True when a short form is all the post has of this player, and it spells out
 * in full another man that form fits: "Van Jefferson is out" is not about
 * Justin Jefferson. `others` are the full names to look for.
 */
export function postNamesNamesake(
  post: PostText,
  fullName: string | null,
  others: ReadonlyArray<string | null>,
): boolean {
  const parts = partsOfName(post, fullName);
  if (!fullName || parts.length === 0) return false;
  const tokens = tokenize(post);
  const whole = (name: NameParts) => [...name.first, ...name.last].map((w) => w.toLowerCase());
  const own = splitName(fullName);
  return others.some((other) => {
    const name = other ? splitName(other) : null;
    if (!other || !name || name.last.length === 0 || !own) return false;
    const words = whole(name);
    if (words.join("") === whole(own).join("")) return false;
    const fits = parts.some(({ kind, word }) => {
      if (kind === "surname") return name.last.some((w) => w.toLowerCase() === word.toLowerCase());
      if (kind === "first" && name.first.join("").toLowerCase() === word.toLowerCase()) return true;
      return playerInitialisms(other).has(word);
    });
    return fits && tokens.some((_, i) => words.every((w, k) => tokens[i + k]?.lower === w && isCapitalized(tokens[i + k].word) && (k === 0 || joinsName(tokens[i + k].gap))));
  });
}

/** True when nothing but spaces, a hyphen or the period of "St." parts two words of a name. */
function joinsName(gap: string | null): boolean {
  return /^[.\s-]+$/.test(gap ?? "");
}

/**
 * Every run of two to four words of the post that has one of these words in it,
 * as the players table spells a full name (players.search_name): "zach allen",
 * "jaxon smithnjigba". Who those runs name is for the database to say.
 */
export function namesAround(post: PostText, words: readonly string[]): string[] {
  const wanted = new Set(words.map((w) => w.toLowerCase()));
  const tokens = tokenize(post);
  const out = new Set<string>();
  for (let start = 0; start < tokens.length; start++) {
    let name = tokens[start].lower;
    let has = wanted.has(name);
    for (let i = start + 1; i < Math.min(start + 4, tokens.length); i++) {
      if (!joinsName(tokens[i].gap) || !isCapitalized(tokens[i].word) || !isCapitalized(tokens[start].word)) break;
      name += (tokens[i].gap?.includes("-") ? "" : " ") + tokens[i].lower;
      has ||= wanted.has(tokens[i].lower);
      if (has) out.add(name);
    }
  }
  return [...out];
}

/** The first name as one lowercase word: "aj", "amonra". */
export function firstNameWord(fullName: string): string {
  return (splitName(fullName)?.first ?? []).join("").toLowerCase();
}

/** The words of a surname that name somebody alone, lowercase: "smith" and "njigba". */
export function surnameWords(fullName: string): string[] {
  const last = (splitName(fullName)?.last ?? []).map((w) => w.toLowerCase());
  return last.filter((w) => !PARTICLES.has(w) && (w.length >= 3 || last.length === 1));
}

/**
 * True when his position stands directly before the short form of his name:
 * "QB Allen", "running back Brown". The abbreviation is read in capitals only.
 */
export function postGivesPosition(post: PostText, fullName: string, position: string | null): boolean {
  if (!position) return false;
  const words = ABBREVIATION_WORDS[position]?.join(" ");
  const tokens = tokenize(post);
  return howNamed(tokens, post, fullName).parts.some(({ index: i }) => {
    const before = tokens[i - 1];
    if (!before || !/^\s+$/.test(tokens[i].gap ?? "")) return false;
    if (before.word === position || (position === "WR" && before.lower === "receiver")) return true;
    return words === before.lower || words === `${tokens[i - 2]?.lower} ${before.lower}`;
  });
}

/**
 * Where one word of the surname stands as his name, unless it is somebody
 * else's first name. After his own first name it is his, whatever follows:
 * "Josh Allen Bills jersey".
 */
function surnameUses(tokens: Token[], fullName: string, ownWords: ReadonlySet<string>): number[] {
  const surnames = new Set(surnameWords(fullName));
  return [...tokens.keys()].filter((i) => {
    if (!surnames.has(tokens[i].lower) || !readsAsName(tokens, i)) return false;
    if (i > 0 && ownWords.has(tokens[i - 1].lower)) return true;
    const next = tokens[i + 1];
    return (next !== undefined && NFL_TEAM_WORDS.has(next.lower)) || !belongsToAnother(tokens, i, ownWords);
  });
}

/** True when his surname follows his first name, a quoted nickname between them allowed. */
function surnameFollows(tokens: Token[], i: number, last: readonly string[], ownWords: ReadonlySet<string>): boolean {
  const isOwn = (t: Token | undefined) =>
    t !== undefined && (last.includes(t.lower) || t.lower === last.join("") || isMistyped(t.lower, ownWords));
  const next = tokens[i + 1];
  if (!next) return false;
  if (joinsName(next.gap)) return isOwn(next);
  if (!/^\s*["(]$/.test(next.gap ?? "")) return false;
  return [2, 3].some((k) => /^[")]\s*$/.test(tokens[i + k]?.gap ?? "") && isOwn(tokens[i + k]));
}

/** Whether the post names the player for certain, and each short form of his name in it. */
function howNamed(
  tokens: Token[],
  post: PostText,
  fullName: string | null,
): { certain: boolean; parts: PartUse[] } {
  const name = fullName ? splitName(fullName) : null;
  if (!fullName || !name) return { certain: false, parts: [] };
  const certain = { certain: true, parts: [] };
  const parts: PartUse[] = [];
  const first = name.first.map((w) => w.toLowerCase());
  const last = name.last.map((w) => w.toLowerCase());
  const ownWords = new Set([...first, ...last, last.join(""), ...SUFFIXES]);

  // The first name, whole: "Amon-Ra", "AmonRa", "CJ".
  const firstJoined = first.join("");
  if (firstJoined.length >= 2) {
    for (let i = 0; i < tokens.length; i++) {
      let end = -1;
      if (tokens[i].lower === firstJoined) end = i;
      else if (
        first.length > 1 &&
        first.every((w, k) => tokens[i + k]?.lower === w && (k === 0 || /^[\s-]+$/.test(tokens[i + k].gap ?? "")))
      ) {
        end = i + first.length - 1;
      }
      if (end < 0 || !readsAsName(tokens, i) || belongsToAnother(tokens, end, ownWords)) continue;
      if (last.length === 0 || surnameFollows(tokens, end, last, ownWords)) return certain;
      parts.push({ kind: "first", word: tokens.slice(i, end + 1).map((t) => t.word).join(""), index: i });
    }
  }

  const words = plain(fullName).split(/\s+/).filter(Boolean);
  while (words.length > 1 && SUFFIXES.has(words[words.length - 1].toLowerCase().replace(/\W/g, ""))) words.pop();
  const handles = postHandles(straighten(joined(post)));
  if (words.length > 1 && wordsSpellingHandles(words, handles).size === words.length) return certain;

  // The whole name run together as a hashtag writes it, or a surname of several
  // words written whole: "Smith-Njigba", "St. Brown".
  const whole = new Set([[...first, ...last].join("")]);
  if (last.length > 1) whole.add(last.join(""));
  if (last.length > 0 && tokens.some((t, i) => whole.has(t.lower) && readsAsName(tokens, i))) return certain;
  const isWholeAt = (i: number) => last.every((w, k) => tokens[i + k]?.lower === w && (k === 0 || joinsName(tokens[i + k].gap)));
  if (last.length > 1 && tokens.some((_, i) => isWholeAt(i) && readsAsName(tokens, i))) return certain;

  const written = initialismsIn(tokens);
  const forms = playerInitialisms(fullName);
  for (const [index, { word }] of tokens.entries()) {
    if (written.has(word) && forms.has(word)) parts.push({ kind: "initials", word, index });
  }
  for (const index of surnameUses(tokens, fullName, ownWords)) parts.push({ kind: "surname", word: tokens[index].word, index });
  return { certain: false, parts };
}
