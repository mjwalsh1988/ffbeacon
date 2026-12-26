/**
 * Does the source post state the status a Relay is about to show?
 *
 * The model chooses the value and this can only take it away. It is an allow
 * list: a missing badge is acceptable and a false one is not. A badge passes
 * only when ONE sentence does all three:
 *
 *   a. names the Relay's primary player as the subject or object of the status.
 *      Only team names, positions, a few labels and "X says" may come first, so
 *      a status that belongs to another player cannot match.
 *   b. takes one of the short, clearly positive forms below for that exact
 *      value: an official designation for a game, a practice report, or a
 *      roster move in the past tense.
 *   c. holds no negation, doubt, plan, past status or other-subject wording
 *      anywhere outside that form.
 *
 * On top of that: a question gives nothing, a post that reports practice never
 * carries Out, Doubtful or Active, two different practice reports give no
 * practice badge, and the quoted or reposted text counts only when the
 * reporter's own text is very short and the quoted text names the player.
 *
 * Widening a form means adding its sentence, and the traps near it, to
 * availability-evidence.test.ts.
 *
 * Used by lib/relays/write.ts for new Relays and native edits, and by
 * scripts/fix-relay-status-badges.ts for stored ones. Pure.
 */

import type { RelayAvailability } from "./types";

export interface EvidencePost {
  text: string | null;
  quotedText?: string | null;
  retweetedText?: string | null;
  /** Full names of the players the Relay links as primary. */
  primaryPlayerNames: readonly string[];
}

type Status = Exclude<RelayAvailability, "none">;

/** The reporter's own words may lean on the quoted post up to this length. */
const SHORT_OWN_TEXT = 60;

const CURLY_APOSTROPHES = new RegExp(`[${String.fromCharCode(0x2018, 0x2019)}]`, "g");

/** Lowercase, straight apostrophes, no links. Line breaks stay. */
function flat(text: string | null | undefined): string {
  return (text ?? "")
    .toLowerCase()
    .replace(CURLY_APOSTROPHES, "'")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[^\S\n]+/g, " ")
    .trim();
}

interface Sentence {
  text: string;
  question: boolean;
}

/** Sentences without periods, hashtag signs or a leading emoji. */
function sentences(text: string): Sentence[] {
  // A period after "vs", "jr", "sr", "st", "no" or a single letter ends nothing.
  const parts = text.split(/(\n|(?<!\b(?:vs|jr|sr|st|no|[a-z]))[.!?;]["')]*(?=\s|$))/);
  const out: Sentence[] = [];
  for (let i = 0; i < parts.length; i += 2) {
    const sentence = parts[i]
      .replace(/[.#]/g, "")
      .replace(/^[^a-z0-9]+/, "")
      .replace(/\s+/g, " ")
      .trim();
    if (sentence) out.push({ text: sentence, question: parts[i + 1]?.startsWith("?") ?? false });
  }
  return out;
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The ways a post may write a player: the full name or the surname. */
function namePattern(fullName: string): string | null {
  const words = flat(fullName)
    .replace(/\./g, "")
    .split(" ")
    .filter((w) => w && !/^(?:jr|sr|ii|iii|iv|v)$/.test(w));
  if (words.length === 0) return null;
  const last = words[words.length - 1];
  const forms = [words.join(" "), last];
  if (words.length > 2 && /^(?:st|van|de|del|la|le|mc)$/.test(words[words.length - 2])) {
    forms.push(words.slice(-2).join(" "));
  }
  forms.sort((a, b) => b.length - a.length);
  const patterns = forms.map(escapeRegex);
  // A shortened first name: "Cam Jordan" for Cameron Jordan.
  if (words.length > 1 && words[0].length > 3) {
    patterns.unshift(`${escapeRegex(words[0].slice(0, 3))}[a-z'-]* ${escapeRegex(last)}`);
  }
  return `(?:${patterns.join("|")})(?: (?:jr|sr|ii|iii|iv|v))?`;
}

const TEAMS =
  "49ers|bears|bengals|bills|broncos|browns|buccaneers|bucs|cardinals|chargers|chiefs|colts|commanders|cowboys|dolphins|eagles|falcons|giants|jaguars|jets|lions|packers|panthers|patriots|raiders|rams|ravens|saints|seahawks|steelers|texans|titans|vikings";
const CITIES =
  "arizona|atlanta|baltimore|buffalo|carolina|chicago|cincinnati|cleveland|dallas|denver|detroit|green bay|houston|indianapolis|jacksonville|kansas city|las vegas|los angeles|miami|minnesota|new england|new orleans|new york|philadelphia|pittsburgh|san francisco|seattle|tampa bay|tennessee|washington";
const POSITIONS =
  "(?:qb|rb|wr|te|fb|lt|rt|lg|rg|lb|ilb|olb|cb|db|dt|de|dl|ol|ot|og|nt|k|p|s|c|g|t)s?|edge(?: rushers?)?|pass rushers?|quarterbacks?|running backs?|wide receivers?|receivers?|tight ends?|kickers?|punters?|cornerbacks?|linebackers?|outside linebackers?|safet(?:y|ies)|nose tackles?|defensive (?:ends?|tackles?|linemen|lineman|backs?)|offensive (?:tackles?|guards?|linemen|lineman)|left tackle|right tackle|guards?|center|fullbacks?|backs";

/** What may stand before the subject. Anything else means somebody else. */
const LEAD_WORD = `(?:(?:${TEAMS})'?|${CITIES}|${POSITIONS}|the|nfl|league|rookie|star|veteran|starting|backup|also|and|breaking|update|injury update|news|official|officially|sources?|per sources?|espn sources?|trade|hc [a-z'-]+ [a-z'-]+|(?:head )?coach [a-z'-]+ [a-z'-]+)`;
const LEAD = `^(?:${LEAD_WORD}[:,]? )*(?:(?:[a-z'-]+ ){0,4}?(?:said|says|say|told reporters|confirmed)(?: that)? (?:${LEAD_WORD} )*)?`;

/** Between a team or coach and its verb. */
const VERB_LEAD = "(?:(?:have|has|are|is|now|officially|also|already|just|today|once again|announced(?: that)?(?: they)?) )*";

/** Another player in a list ("RB Bijan Robinson and WR Drake London"). */
const NOT_A_NAME =
  "(?:a|an|the|to|for|of|with|on|in|at|as|is|are|was|were|be|will|not|no|any|his|her|their|surgery|fracture|tear|trade|trading|listing|listed|list|return|returns|activated|signed|placed|ruled|out|then|possibly|previously|potentially|likely|sources)(?![a-z'-])";
const NAME_WORD = `(?!${NOT_A_NAME})[a-z'-]+`;
const OTHER = `(?:(?:${POSITIONS}) )?${NAME_WORD}(?: ${NAME_WORD}){1,2}(?: \\([^)]*\\))?`;
const SEPARATOR = "(?:, and|,| and)";
const LIST_BEFORE = `(?:${OTHER}${SEPARATOR} )*`;
const LIST_AFTER = `(?:${SEPARATOR} ${OTHER})*?`;

const DAY = "(?:(?:today's|monday's|tuesday's|wednesday's|thursday's|friday's|saturday's) )?";
const GAME_WHEN =
  `(?= for (?:sunday|monday|thursday|saturday|tonight|today's|week \\d+|this week)(?! [a-z]+ with)| vs\\b| against (?:the )?(?:${CITIES}|${TEAMS})| sunday| (?:monday|thursday|friday|saturday)(?= night| vs| against)| tonight|$)`;
const SPAN = "(?:\\d+(?:(?:-| to )\\d+)?|one|two|three|four|five|six|eight|a few|a couple of|few|couple of|multiple|several)";
const SEASON = "(?:rest of the |remainder of the |entire )?(?:2026 )?(?:regular )?season";

/** What may follow a form. "As the starter", "'s window" or "update" may not. */
const TAIL =
  /^(?:$|[,:(]| (?:for|due to|with|vs|against|today|tonight|sunday|monday|tuesday|wednesday|thursday|friday|saturday|this week|week \d+|and|at|in|because|per|from|to|on|off|after)\b)/;
/** A signing names its terms next: "signed a one-year deal". */
const SIGNED_TAIL = /^ (?:a|an|his)\b/;

function designation(word: "doubtful" | "questionable"): string[] {
  return [
    `{V}(?<core>listing|listed|lists|list) (?:both )?{O}(?<core2> as ${word})`,
    `{V}(?<core>downgraded|downgrades|downgrade|upgraded|upgrade) {O}(?<core2> to ${word})`,
    `{S}(?<core>(?: (?:has|have|is|are|now|officially|also|been))*(?: (?:listed as|downgraded to|upgraded to))? ${word})(?=$| for | to play| tonight| today| sunday| monday| thursday| saturday| vs\\b| against\\b| due to| with (?:a|an|his) )`,
    ...(word === "questionable" ? ["{S}(?<core>, (?:who (?:is|are) |both )?listed as questionable(?: for [^,]{1,60}?)?(?: due to [^,]{1,40}?)?, (?:both )?(?:is|are) (?:expected|unlikely|not expected) to play)"] : []),
  ];
}

/**
 * Each form is written with these marks: {S} the player as subject, {O} the
 * player as object (both with room for other players in the same list), {V}
 * the words between a team and its verb. The groups named "core" are the
 * status wording itself.
 */
const FORMS: Record<Status, string[]> = {
  out: [
    "{V}(?<core>ruled out|rules out|rule out) {O}",
    "{V}(?<core>downgraded|downgrades|downgrade) {O}(?<core2>(?: from (?:questionable|doubtful))? to out)",
    "{V}(?<core>listing|listed|lists|list) {O}(?<core2> as out)",
    // "Been", "is" or "are" keeps "Ravens ruled out a trade" from reading as passive.
    "{S}(?<core>(?: (?:has|have|now|officially|also|already|formally))*(?: (?:been|is|are))(?: (?:now|officially|also|already|formally))* (?:ruled out|downgraded to out))",
    "{S}(?<core>(?: (?:has|have|is|are|now|officially|also|already|been|formally))* (?:listed as out|inactive))",
    `{S}(?<core>(?: officially)?(?: is| are| both are)?(?: officially)? out)${GAME_WHEN}`,
    "{S}(?<core>: out)$",
    "{S}(?<core>(?: (?:has|have) been)? ruled out (?:for|of) (?:tonight|today|sunday|monday|thursday|saturday)(?: night)?'s (?:game|opener))",
    "{S}(?<core> (?:won't|will not) play(?: [^:]*)?, per the team's (?:final )?injury report: out)$",
  ],
  doubtful: designation("doubtful"),
  questionable: designation("questionable"),
  active: [
    "{S}(?<core>(?: (?:is|are|officially|now|both))+ active)(?=$|:| today| tonight| sunday| monday| thursday| saturday| vs\\b| against\\b| for (?:sunday|monday|thursday|saturday|tonight|today|week))",
    "{S}(?<core>: active)$",
  ],
  no_designation: [
    "{S}(?<core>(?: (?:officially|now|also|both))* (?:has|have)(?: officially)? no (?:official )?(?:injury|game)(?: status)? (?:status|designation)s?)",
    "{S}(?<core>(?: has cleared (?:the )?(?:nfl's )?(?:concussion )?protocol and)? (?:does not|doesn't|do not) (?:have|carry) an? (?:injury|game) (?:status|designation))",
    "{S}(?<core>(?: (?:is|are|officially|now))* (?:off|no longer on) (?:the )?(?:[a-z'-]+ )?injury report)",
    "{S}(?<core> (?:has been|have been|was) removed from (?:the )?(?:[a-z'-]+ )?injury report)",
  ],
  questionable_return: [
    "{S}(?<core>(?: (?:is|are|now))* (?:questionable|doubtful|probable) to return)(?! to practice| this season| from)",
  ],
  practice_dnp: [
    "{S}(?<core> (?:did not|didn't) practice)",
    `{S}(?<core>(?: (?:is|was|has been))?(?: listed as)?(?: a)? non-?participant(?: (?:in|at) ${DAY}practice)?)`,
    `{V}(?<core>listed|lists|listing|list) {O}(?<core2> as (?:a )?non-?participant(?: (?:in|at) ${DAY}practice)?)`,
    `{S}(?<core> (?:missed|sat out(?: of)?) ${DAY}practice)`,
    `{S}(?<core>(?: (?:is|was|has been))? ruled out (?:of|for) ${DAY}(?:practice|walk-?through))`,
  ],
  practice_limited: [
    `{S}(?<core>(?: (?:is|was|has been))?(?: listed as)?(?: a)? limited (?:participant|participation|(?:in|at) ${DAY}practice)(?: (?:in|at) ${DAY}practice)?)`,
    "{S}(?<core> practiced (?:on a |in a )?limited(?: basis| capacity| fashion)?)",
    `{V}(?<core>listed|lists|listing|list) {O}(?<core2> as (?:a )?limited(?: participant)?(?: in ${DAY}practice)?)`,
  ],
  practice_full: [
    `{S}(?<core>(?: (?:is|was|has been))?(?: listed as| upgraded to)?(?: a)? full participant(?: (?:in|at) ${DAY}practice)?)`,
    "{S}(?<core> (?:practiced (?:fully|in full|full)|fully practiced))",
    `{V}(?<core>listed|lists|upgraded) {O}(?<core2> (?:as|to) (?:a )?full participant(?: in ${DAY}practice)?)`,
  ],
  activated: ["{V}(?<core>activated) {O}", "{S}(?<core> (?:(?:has|have) been|officially was|was|were) activated)"],
  elevated: [
    "{V}(?<core>elevated) {O}(?<core2> (?:from|off) (?:the |their |its )?practice squad)",
    "{S}(?<core> (?:(?:has|have) been|was|were) elevated (?:from|off) (?:the |their |its )?practice squad)",
  ],
  return_designated: [
    "{V}(?<core>designated) {O}(?<core2> (?:to|for) return)",
    "{S}(?<core> (?:(?:has|have) been|was|were) designated (?:to|for) return)",
    "{V}(?<core>opened (?:the )?(?:21-day )?(?:practice )?window (?:for|on)) {O}",
    "{V}(?<core>opened) {O}(?<core2>'s? (?:21-day )?(?:practice )?window)",
  ],
  ir: [
    "{V}(?<core>placed|(?<=(?:are|is) )placing) {O}(?<core2> on (?:the )?(?:season-ending |short-term )?(?:injured reserve|ir)(?: list)?)(?![a-z])",
    "{S}(?<core> (?:(?:has|have) been|was|were|is being|are being|officially was) placed on (?:the )?(?:season-ending |short-term )?(?:injured reserve|ir)(?: list)?)(?![a-z])",
    "{S}(?<core> (?:is|remains) on (?:injured reserve|ir))(?![a-z])",
  ],
  pup: [
    "{V}(?<core>placed) {O}(?<core2> on (?:the )?(?:active/|reserve/)?(?:pup|physically unable to perform)(?: \\(pup\\))?(?: list)?)",
    "{S}(?<core> (?:(?:has|have) been|was|were) placed on (?:the )?(?:active/|reserve/)?(?:pup|physically unable to perform)(?: \\(pup\\))?(?: list)?)",
  ],
  signed: [
    "{V}(?<core>signed|re-signed|claimed|(?<=(?:are|is) )(?:signing|re-signing)) {O}",
    "{S}(?<core>(?: (?:has|officially))* (?:re-)?signed)(?= (?:a|an|his|with|to)\\b)",
    "{S}(?<core> (?:(?:has|have) been|was|were) (?:signed|re-signed|claimed))",
    "{V}(?<core>agreed to (?:terms|a (?:[a-z0-9$-]+ ){0,3}(?:deal|contract|extension)) with) {O}",
    "{S}(?<core>(?: has)? agreed to (?:terms|a (?:[a-z0-9$,-]+ ){0,4}(?:deal|contract|extension)))",
  ],
  released: [
    "{V}(?<core>released|(?<=(?:are|is) )releasing|cut|parted ways with|terminated the contract of) {O}",
    "{S}(?<core> (?:(?:has|have) been|was|were) (?:released|cut))",
  ],
  waived: ["{V}(?<core>waived|(?<=(?:are|is) )waiving) {O}", "{S}(?<core> (?:(?:has|have) been|was|were) waived)"],
  traded: [
    "{V}(?<core>traded for|traded|acquired|(?<=(?:are|is) )(?:trading for|trading|acquiring)) {O}",
    `{V}(?<core>sent|(?<=(?:are|is) )sending) {O}(?<core2> to (?:the )?(?:(?:${CITIES}) )?(?:${TEAMS})(?![a-z]))`,
    "{S}(?<core> (?:(?:has|have) been|was|were) traded)",
  ],
  suspended: ["{V}(?<core>suspended|(?<=(?:are|is) )suspending) {O}", "{S}(?<core> (?:(?:has|have) been|was|were|is being) suspended)"],
  out_season: [
    `{S}(?<core>(?: (?:tore|broke|fractured) (?:his )?[a-z '-]{1,40}? and)?(?: (?:is|will be))?(?: now)? out for the ${SEASON})`,
    `{S}(?<core>(?: now)? will miss the ${SEASON})`,
    `{V}(?<core>ruled out|rules out) {O}(?<core2> for the ${SEASON})`,
    "{S}(?<core>(?: has)? suffered a season-ending [a-z '-]+)",
    "{S}(?<core>'s season is over)",
  ],
  sidelined: [
    `{S}(?<core>(?: (?:has )?suffered an? [a-z '-]{3,40}? and)?(?: is)? (?:expected to|will|going to) miss (?:(?:this week's|sunday's|monday's|thursday's|saturday's) game|the next ${SPAN} (?:weeks|games)|(?:at least )?${SPAN} (?:more )?(?:weeks|games|months)|(?:some )?time(?![a-z])|week \\d+))`,
    `{S}(?<core> (?:is|will be|remains) (?:out|sidelined) (?:indefinitely|(?:for )?(?:at least )?${SPAN} (?:more )?(?:weeks|games|months)))`,
    "{S}(?<core> (?:will not|won't) play)(?=$| sunday| monday| thursday| saturday| tonight| today| this week| in week \\d| week \\d| vs\\b| against\\b)",
  ],
};

/** Negation, doubt, a plan or a hypothetical, a past status, another subject. */
const NEVER_BESIDE =
  /n't\b|\b(?:not|never|no|nobody|none|without|neither|nor|yet|might|may|could|can|should|would|will|likely|unlikely|expect\w*|hop(?:e|es|ed|ing|eful)|plan(?:s|ned|ning)?|fear\w*|believ\w+|possib\w+|chance|doubts?|declin\w+|refus\w+|avoid\w*|almost|potential\w*|candidate|consider\w*|until|trending|seem\w*|appear(?:s|ed)?|on track|trying|wants?|aim\w*|target\w*|optimis\w+|confident|worr\w+|rumor\w*|if|unless|whether|barring|going to|set to|to be|deny|denie\w+|false|was|were|had|last (?:week|season|year|game|month)|previously|earlier|returned|returns|(?:is|be|now) back|but|while|whereas|instead|however|though|although|replac\w+|in place of|in talks|verge|shopping|in (?:the )?20\d\d|in week \d+|draft(?! pick)|offseason|medical tent|locker room|family|corrected|joked|jersey|endorsement|fake|mock|fantasy|mistake\w*|error|erroneous\w*|predict\w*|free agency|a (?:week|month|year) ago|(?:this time )?last (?:spring|summer|fall|winter|march|april|may|june|july|august)|in (?:january|february|march|april|may|june|july|august|september|october|november|december)|in (?:his|her|their) \w+ season|in a row|so i was told)\b/;

const GAME_VALUES: ReadonlySet<Status> = new Set<Status>(["out", "doubtful", "questionable", "active", "no_designation"]);

/** Words that are fine beside some values and take away a game status. */
const NOT_A_GAME =
  "practi[cs]\\w*|walk-?through|season(?!-opener| opener| debut)|indefinitely|months?|weeks|week-to-week|half|starter|broken";

/** Extra words that take away one kind of value. */
function alsoNever(value: Status): RegExp | null {
  if (value === "doubtful" || value === "questionable") {
    return new RegExp(`\\b(?:${NOT_A_GAME}|inactives?|active|ruled out|out|return)\\b`);
  }
  if (GAME_VALUES.has(value)) return new RegExp(`\\b(?:${NOT_A_GAME})\\b`);
  if (value === "sidelined") return /\b(?:practi[cs]\w*|pre-?season)\b/;
  if (value === "out_season") return /\b(?:pre-?season|jeopardy)\b/;
  if (value === "return_designated" || value === "activated") return /\bplaced\b/;
  return null;
}

/** A post with any of these is a practice report. */
const PRACTICE_REPORT: Record<"practice_dnp" | "practice_limited" | "practice_full", RegExp> = {
  practice_dnp:
    /non-?participant|\b(?:did not|didn't|not) practic\w+|\b(?:missed|misses|missing|sat out(?: of)?|held out of) (?:[a-z'-]+ ){0,2}?practice\b|\bruled out (?:of|for) (?:[a-z'-]+ ){0,3}?practice\b/,
  practice_limited: /\blimited(?: [a-z'-]+)? (?:participant|participation|practice)\b|\blimited (?:in|at) (?:[a-z'-]+ )?practice\b/,
  practice_full: /\bfull(?:y)? (?:participant|participation)\b|\bfull practice\b|\bpracticed (?:fully|in full|full)\b/,
};

const CONSEQUENCE_VALUES: ReadonlySet<Status> = new Set<Status>(["ir", "pup", "out"]);
const CONSEQUENCE = /(?:,? (?:sidelining|ruling) him|, meaning (?:he|the)|(?:,| that|, which| and| and he)? (?:now )?will (?:sideline him|miss (?:a minimum of|at least)|start qb)|,? and he now will miss).*$/;

const FOR_GAME = /^ for (?!(?:the )?(?:tonight|today|sunday|monday|thursday|friday|saturday|wednesday night|week|this|their game|game|(?:season[- ])?opener|matchup))/;
const STRAYS: Partial<Record<Status, RegExp>> = {
  out: /^ from |^ for (?!(?:the )?(?:tonight|today|sunday|monday|thursday|friday|saturday|wednesday night|week|this|their game|game|(?:season[- ])?opener|matchup))/,
  doubtful: FOR_GAME,
  questionable: FOR_GAME,
  active: /^(?: today| tonight| sunday| monday| thursday| saturday)? (?:in|on|at) /,
  traded: new RegExp(`^ to (?!(?:the )?(?:(?:${CITIES}) )?(?:${TEAMS}))`),
  released: /^ (?:from|off) (?!(?:the |their )?(?:practice squad|injured reserve|ir))/,
};

function formRegex(form: string, name: string): RegExp {
  const paren = "(?: \\([^)]*\\))?";
  const source = form
    .replace("{S}", () => `(?<subject>${LIST_BEFORE}${name}${paren}${LIST_AFTER})`)
    .replace("{O}", () => `(?<object>${LIST_BEFORE}(?:(?:(?:${TEAMS})'?|${POSITIONS}|rookie|star|veteran|former|starting|standout|(?:first|second|third|fourth|fifth|sixth|seventh)-round (?:draft )?pick,?|(?:[a-z]+-time )?(?:all[- ])?pro(?:[- ]bowl)?) )*${name}(?![a-z-])${paren})`)
    .replace("{V}", () => VERB_LEAD);
  return new RegExp(LEAD + source.replace(/\(\?<core2>/, () => `(?:${SEPARATOR} ${OTHER})*?(?<core2>`), "d");
}

/** One sentence states this value about this player, with nothing against it. */
function sentenceStates(value: Status, sentence: string, name: string): boolean {
  return FORMS[value].some((form) => {
    const match = formRegex(form, name).exec(sentence);
    if (!match?.indices?.groups) return false;
    // A list form stops at the player, so the rest of the list may follow.
    const after = sentence.slice(match[0].length).replace(new RegExp(`^(?:${SEPARATOR} ${OTHER})+(?=$| for | vs| due )`), "");
    if (STRAYS[value]?.test(after)) return false;
    if (!TAIL.test(after) && !(value === "signed" && SIGNED_TAIL.test(after)) && !(value === "suspended" && /^ (?:the (?:next|first) |a )?(?:\d+|one|two|three|four|five|six|eight)(?: regular-season)? games?\b/.test(after))) return false;
    // Judge every word outside the status wording and the names.
    let rest = CONSEQUENCE_VALUES.has(value) ? match[0] + sentence.slice(match[0].length).replace(CONSEQUENCE, "") : sentence;
    if (rest.length < sentence.length && !rest.startsWith(match[0])) return false;
    const spans = Object.values(match.indices.groups)
      .filter((s): s is [number, number] => Array.isArray(s))
      .sort((a, b) => b[0] - a[0]);
    for (const [from, to] of spans) rest = `${rest.slice(0, from)} | ${rest.slice(to)}`;
    // Players named after the object ("and WR Will Mallory") are names too.
    rest = rest.replace(new RegExp(`\\| (?:${SEPARATOR} ${OTHER})+`, "g"), "| ");
    return !NEVER_BESIDE.test(rest) && !alsoNever(value)?.test(rest);
  });
}

/** The reporter's own text, plus the quoted post when it may be leaned on. */
function proofText(post: EvidencePost, own: string): string {
  const quoted = flat(post.quotedText) || flat(post.retweetedText);
  if (!quoted || own.length > SHORT_OWN_TEXT) return own;
  const named = post.primaryPlayerNames.some((n) => {
    const name = namePattern(n);
    return name !== null && new RegExp(`(?<![a-z-])${name}(?![a-z-])`).test(quoted.replace(/\./g, ""));
  });
  return named ? `${own}\n${quoted}` : own;
}

export function availabilityIsStated(value: string, post: EvidencePost): boolean {
  if (value === "none") return true;
  if (!Object.hasOwn(FORMS, value)) return false;
  const status = value as Status;

  const own = flat(post.text);
  if (/has returned|returned to the game/.test(own)) return false;
  const text = proofText(post, own);

  const practiceKinds = Object.values(PRACTICE_REPORT).filter((p) => p.test(text)).length;
  if (practiceKinds > 0 && (status === "out" || status === "doubtful" || status === "active")) return false;
  if (practiceKinds > 1 && status in PRACTICE_REPORT) return false;
  // A player questionable to return to the game being played has no status for the next one.
  if (
    (status === "questionable" || status === "doubtful") &&
    /\b(?:questionable|doubtful|probable)(?: [a-z]+)? to return\b(?! to practice)/.test(text)
  ) {
    return false;
  }

  const names = post.primaryPlayerNames.map(namePattern).filter((n): n is string => n !== null);
  if (names.length === 0) return false;
  const all = sentences(text).filter((s) => !s.question);
  return names.every((name) => all.some((s) => sentenceStates(status, s.text, name)));
}
