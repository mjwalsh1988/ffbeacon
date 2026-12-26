/**
 * The `relay` half of the classify call: the JSON schema fragment the model
 * must satisfy, the prompt section that describes it, and the normalizer that
 * turns the model's object into a RelayExtraction the rest of the pipeline can
 * trust.
 *
 * The prompt is the request. lib/relays/grounding.ts is the guarantee: a
 * number, a name or a team that the post does not contain fails the check no
 * matter what the prompt said. Both exist because the failure this is built
 * against is the quiet one, a model correcting a post from memory, and a
 * prompt alone cannot be audited after the fact.
 *
 * The section text below is the SEED for the bd_relay_extract_prompt setting
 * (migration 0285). The live copy is the database row, editable on the admin
 * settings page; this constant is the fallback when the row is missing.
 */

import {
  RELAY_FACT_LABEL_MAX,
  RELAY_FACT_VALUE_MAX,
  RELAY_HEADLINE_MAX,
  RELAY_HEADLINE_MIN,
  RELAY_MAX_FACTS,
  RELAY_AVAILABILITIES,
  RELAY_KINDS,
  isRelayAvailability,
  isRelayKind,
  type RelayExtraction,
  type RelayFact,
} from "./types";

/** The marker the migration and the runtime both look for, so the section is
 * appended to the categorize prompt exactly once. */
export const RELAY_PROMPT_MARKER = "== RELAY ==";

/**
 * JSON schema for the `relay` property on the classify call. Merged into
 * CATEGORIZE_SCHEMA in lib/beacon-brief/curate.ts. Strict: no extra keys, every
 * field required, enums pinned to the code's own lists.
 */
export const RELAY_SCHEMA_FRAGMENT = {
  type: "object",
  additionalProperties: false,
  required: ["headline", "kind", "facts", "timeline", "availability"],
  properties: {
    headline: { type: "string" },
    kind: { type: "string", enum: [...RELAY_KINDS] },
    facts: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["label", "value"],
        properties: {
          label: { type: "string" },
          value: { type: "string" },
        },
      },
    },
    timeline: { type: ["string", "null"] },
    availability: { type: "string", enum: [...RELAY_AVAILABILITIES] },
  },
} as const;

/** The prompt section, seeded into beacon_settings and appended to the classify prompt. */
export const RELAY_PROMPT_SECTION = `${RELAY_PROMPT_MARKER}
Return a relay object built ONLY from the text of this post.

THE POST IS THE ONLY SOURCE. You have no other. The post is newer than everything you remember, and it comes from a reporter FF Beacon has chosen to trust. Every team, position, contract figure, injury, timeline, coach and roster fact in your output must appear in the post. If the post says a player is on a team you believe he left, he is on that team. If the post gives a timeline you believe is wrong, that is the timeline. If the post names a position you believe is wrong, that is the position. You are not being asked whether the post is true. You are being asked what it says.

NEVER ADD. Do not add a team, position, age, contract year, injury type, return date or any other detail the post does not state, even when you are sure of it. A fact the post leaves out is left out. A timeline the post does not give is null, never a typical timeline for that injury. If a post names a player without a team, the headline names the player without a team.

NEVER CORRECT. Do not fix what looks like a typo in a name, a number or a team. Copy it. A wrong figure copied from a post is the reporter's error and is handled by the deletion watch; a right figure changed by you is our error and nobody can find it.

NEVER COMBINE. A place is not a team. When the post says a team is playing in, at or against a city, keep the team and the city apart as the post does: "Chargers" and "in Buffalo" never become "Buffalo Chargers". Put a city in front of a team name only when the post writes those two words together. The same goes for people: a detail the post gives about one player (his team, his game, his injury, his contract) is never moved onto another player it mentions. If the post does not say which team a second player is on, the relay does not say it either. A relay carrying a team name that does not exist is held back from Discord automatically, so a relay that combines is a relay nobody sees.

headline: 40 to 220 characters. One or two sentences stating what happened, naming the player or team as the post names them. No opinion, no consequence, no "reports" or "sources say" (the card credits the source underneath), no hashtags, no quotation of the reporter. Use the post's own word for a practice report: a player who did not practice is never "ruled out".

KEEP THE TIME FRAME. When the post says it is looking back at, recapping or revisiting an earlier event, or places the event in the past (this off-season, last year, in March), the headline says so in the post's own words. An old event is never written as though it just happened.

kind: one of injury, transaction, contract, suspension, depth_chart, coaching, performance, draft, legal, other.

facts: 0 to 6 items of { label, value }. Label at most 32 characters, value at most 80. Each value is a phrase lifted from the post, in the post's own words and numbers, and short enough to be a whole phrase inside the limit.

A FACT ADDS TO THE HEADLINE. Every fact states a detail the headline does not already state. Never repeat the headline in a fact: not the player's name, his team, his position, the opponent, or the status or injury the headline already gives. When the headline says everything, facts is an empty list. Zero facts is a good answer and the usual one for a short post. A card that repeats its headline is shown without those facts, so writing them is wasted.

Labels name the detail: Injury, Timeline, Contract, Guaranteed, Signed with, Released by, Suspended for, Replacement, Also. Never use Player, Team, Position or Name as a label, and never number a label (Player 1, Stats 2). When a fact is about a second player, his name is the label.

For a trade, write one fact per team. The label is the team as the post names it followed by the word receives ("Denver receives"), and the value lists what that team gets, exactly as the post assigns it. Never move an item from one team's side to the other.

timeline: the availability window in the post's own words, or null.

availability: one value for the player the headline is about, chosen only from what the post says. A practice report, a roster move and a game status are three different things. Never turn one into another. When the post does not state one of these, or you are unsure, choose none. None is a good answer and a common one.

Game status, only when the post gives the team's official status for a game:
out: ruled out, listed as out, downgraded to out, or inactive.
doubtful: listed as doubtful.
questionable: listed as questionable for a game.
active: officially active on game day, on the actives list.
no_designation: no injury designation or game status, or off the injury report.
questionable_return: questionable, doubtful or probable to return to a game being played now.

Practice, when the post reports practice and gives no game status:
practice_dnp: did not practice, or a non-participant, for a practice that has taken place.
practice_limited: a limited participant.
practice_full: a full participant.

Roster move, when that is the news:
activated: activated from injured reserve, PUP or another list, or to the 53-man roster. The move has been made or is being made today. Not a plan, a hope or a date ahead. This is not active.
elevated: elevated from the practice squad. This is not active.
return_designated: designated to return, or the practice window opened.
ir: placed on or remaining on injured reserve. Not a player who might go there.
pup: on the physically unable to perform list.
released, waived, signed, traded, suspended: the move has happened or is agreed. A player claimed off waivers is signed.

Length of an absence, when the post states it and gives no game status or roster move:
out_season: his season is over. The post states it as fact. Not when it is feared, believed, expected, likely or almost certain.
sidelined: he will miss a stated game or a stated number of games or weeks, is out indefinitely, or the team or a coach says he will not play and there is no official game status. That is never out.
A player called week to week or day to day is none.

Choose none for a player who left a game, was carted off, is having tests or surgery, has replaced someone, will start, is expected to play or is called good to go, unless the post also states one of the values above. Missing practice is never out. Being ruled out of practice is practice_dnp. Joining the 53-man roster is never active.

When a post covers more than one player, the headline names the primary subject and facts may name the others under the label Also.

Plain ASCII punctuation only. No dashes as separators, no ellipsis character, no curly quotes, no emoji.`;

/**
 * The classify prompt as sent: the categorize prompt, then the relay section.
 *
 * THE SECTION ALWAYS COMES FROM `section` (the bd_relay_extract_prompt
 * setting), so the "Relay extraction prompt section" field in the admin is
 * exactly what the model reads. Until migration 0315 the stored categorize
 * prompt carried its own copy of the section from migration 0285, and this
 * function kept that copy and ignored the setting whenever the marker line was
 * present, which it always was: an edit to the field changed nothing.
 *
 * A categorize prompt that still carries a section (an admin pasting it back
 * in) has it cut from the marker line to the end before the setting's copy is
 * appended, so the model never reads two versions of the rules. Cutting to the
 * end is exact for every prompt this project has stored: the section was only
 * ever appended.
 */
export function withRelaySection(categorizePrompt: string, section: string): string {
  const at = categorizePrompt.indexOf(RELAY_PROMPT_MARKER);
  const base = (at >= 0 ? categorizePrompt.slice(0, at) : categorizePrompt).trimEnd();
  return base ? `${base}\n\n${section}` : section;
}

/** Collapse whitespace and strip the characters the prompt forbids. */
function cleanText(value: string): string {
  return value
    .replace(/[\u2013\u2014]/g, ", ")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/\s+/g, " ")
    .trim();
}

/** Words that cannot end a clamped phrase: "since the" says less than nothing. */
const DANGLING_WORDS = new Set([
  "a", "an", "the", "and", "or", "but", "of", "to", "in", "on", "at", "by", "for",
  "with", "from", "as", "since", "than", "that", "his", "her", "their", "its",
]);

/**
 * Shorten a string to `max` characters at a word boundary.
 *
 * A plain slice cut mid-word, and the half word it left behind is a token the
 * post does not contain, so the grounding check failed a Relay for a fragment
 * this function made. Between 2026-09-18 and 2026-09-29 that was most of the
 * moderation queue: "Tom Brady (20", "J.J. McCarthy (Vik", "the Bronco",
 * "since the 197". Here a partial last word is dropped whole, then an
 * unclosed parenthesis, then any trailing comma or connective word, so what
 * is left is a phrase the post actually wrote.
 */
export function clampAtWord(text: string, max: number): string {
  if (text.length <= max) return text;
  let out = text.slice(0, max);
  // The cut landed inside a word: drop that word.
  if (!/\s/.test(text[max] ?? " ")) out = out.replace(/\s*\S*$/, "");
  // An unclosed parenthesis goes only when it opened in the second half: one
  // near the start holds most of the phrase, and dropping it would leave a
  // stub (a headline under the table's 20-character minimum fails the insert).
  const open = out.lastIndexOf("(");
  if (open >= out.length / 2 && out.indexOf(")", open) < 0) out = out.slice(0, open);
  for (;;) {
    const trimmed = out.replace(/[\s,;:/&(-]+$/, "");
    const last = trimmed.match(/(\S+)$/)?.[1]?.toLowerCase();
    if (last && DANGLING_WORDS.has(last) && trimmed.length > last.length) {
      out = trimmed.slice(0, -last.length);
      continue;
    }
    out = trimmed;
    break;
  }
  // A single word longer than the limit has no boundary to cut at.
  return out || text.slice(0, max);
}

/** The headline at a word boundary, never below the minimum the table enforces. */
function clampedHeadline(headline: string): string {
  const out = clampAtWord(headline, RELAY_HEADLINE_MAX);
  return out.length >= RELAY_HEADLINE_MIN ? out : headline.slice(0, RELAY_HEADLINE_MAX);
}

/**
 * Turn the model's `relay` object into a RelayExtraction, or null when it is
 * missing or unusable. Lengths are clamped rather than rejected: a headline two
 * characters over the prompt's limit is still the post's headline, and the
 * grounding check, not the length, decides whether it is safe to publish.
 * Every clamp is at a word boundary (clampAtWord).
 */
export function normalizeRelayExtraction(raw: unknown): RelayExtraction | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;

  const headline = typeof r.headline === "string" ? cleanText(r.headline) : "";
  if (headline.length < RELAY_HEADLINE_MIN) return null;

  const kind = isRelayKind(r.kind) ? r.kind : "other";
  const availability = isRelayAvailability(r.availability) ? r.availability : "none";
  const timeline =
    typeof r.timeline === "string" && r.timeline.trim() ? cleanText(r.timeline) : null;

  const facts: RelayFact[] = [];
  if (Array.isArray(r.facts)) {
    for (const entry of r.facts) {
      if (!entry || typeof entry !== "object") continue;
      const label = (entry as { label?: unknown }).label;
      const value = (entry as { value?: unknown }).value;
      if (typeof label !== "string" || typeof value !== "string") continue;
      const cleanLabel = clampAtWord(cleanText(label), RELAY_FACT_LABEL_MAX);
      const cleanValue = clampAtWord(cleanText(value), RELAY_FACT_VALUE_MAX);
      if (!cleanLabel || !cleanValue) continue;
      facts.push({ label: cleanLabel, value: cleanValue });
      if (facts.length >= RELAY_MAX_FACTS) break;
    }
  }

  return {
    headline: clampedHeadline(headline),
    kind,
    facts,
    timeline,
    availability,
  };
}
