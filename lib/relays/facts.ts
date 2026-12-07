/**
 * Which of a Relay's facts are worth showing under its headline.
 *
 * The extraction returns up to six label and value pairs, and for most posts
 * most of them say again what the headline already said: "Player: Jayden
 * Daniels" under a headline that opens with his name, "Status: out" under
 * "ruled out". Over the 30 days before this was written, 71 percent of fact
 * values appeared word for word in their own headline and 38 percent of cards
 * carried nothing else. A fact line that repeats the headline is noise in
 * Discord and on the site, and a screen reader reads every word of it.
 *
 * The prompt (lib/relays/extract.ts) now asks the model not to write those
 * facts. This is the guarantee behind that request, the same pairing the
 * grounding check has with the rest of the prompt: whatever the model returns,
 * a fact reaches a reader only when it adds something.
 *
 * It runs where a Relay is DISPLAYED (the Discord card in lib/relays/render.ts
 * and the reader-facing loader in lib/relays/load.ts), never where one is
 * stored. The row keeps every fact the model returned, so the admin editor and
 * the Brief Desk datasets still see them and the rule can change without a
 * backfill.
 *
 * The rule: a fact is kept when its value has at least one content word that
 * is in neither the headline nor a fact already kept above it. Words are
 * compared after lowercasing and a light stem, so "returned" under "returns"
 * and "expected to play" under "expects him to play" count as repeats. One
 * exception: the two sides of a trade stand or fall together, because half a
 * trade is worse than a repeated one.
 *
 * Pure. No I/O.
 */

import type { RelayFact } from "./types";

/** Words that carry no fact of their own. */
const STOPWORDS = new Set([
  "a", "an", "the", "and", "or", "but", "of", "to", "in", "on", "at", "by", "for",
  "with", "from", "as", "is", "are", "was", "were", "be", "been", "being", "has",
  "have", "had", "will", "would", "his", "her", "their", "its", "he", "she", "they",
  "him", "them", "this", "that", "these", "those", "it", "who", "which", "due",
  "after", "per", "vs", "versus", "also", "both", "said", "says",
]);

/** "returns", "returned" and "returning" all compare as "return". */
function stem(word: string): string {
  let w = word;
  if (/^\d/.test(w)) return w;
  if (w.length > 5 && w.endsWith("ing")) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith("ed")) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
  if (w.length > 3 && w.endsWith("e")) w = w.slice(0, -1);
  return w;
}

/** The content words of a phrase, stemmed. Numbers keep their decimals. */
export function contentWords(text: string): string[] {
  const flat = text
    .toLowerCase()
    .replace(/[\u2018\u2019']s\b/g, "")
    .replace(/[\u2018\u2019']/g, "");
  // "1,200" is one number, not a 1 and a 200.
  const tokens = flat.match(/\d[\d,]*(?:\.\d+)?|[a-z]+/g) ?? [];
  return tokens
    .map((t) => (/^\d/.test(t) ? t.replace(/,/g, "") : t))
    .filter((t) => t && !STOPWORDS.has(t))
    .map(stem);
}

/**
 * "Denver receives", "Miami gets", "Chiefs acquire": one side of a trade. The
 * Discord card sets these side by side.
 */
export function isTradeSideLabel(label: string): boolean {
  return /\b(receives?|gets?|acquires?|sends?)$/i.test(label.trim());
}

/** Words that name a kind of detail, so a label holding one is not a person. */
const CATEGORY_WORDS = new Set([
  "status", "type", "injury", "practice", "team", "position", "role", "previous", "former",
  "timeline", "contract", "game", "opponent", "action", "transaction", "week", "replacement",
  "interim", "emergency", "third", "comp", "pick", "round", "signing", "bonus", "season",
  "total", "expected", "next", "new", "head", "coach", "return", "date", "length", "value",
]);

/**
 * True when a label reads as a person's name: two or more capitalized words,
 * none of them a category word. "Dion Dawkins" and "Kenneth Walker III" are;
 * "Practice Status" and "Emergency Third QB" are not.
 */
function isSubjectLabel(label: string): boolean {
  const trimmed = label.trim();
  if (!/^[A-Z][\w.'-]*(?: [A-Z][\w.'-]*)+$/.test(trimmed)) return false;
  return !trimmed.toLowerCase().split(/\s+/).some((w) => CATEGORY_WORDS.has(w.replace(/[^a-z]/g, "")));
}

/** True when `run` holds `words` as one unbroken stretch, in order. */
function containsRun(run: string[], words: string[]): boolean {
  if (words.length === 0 || words.length > run.length) return false;
  for (let i = 0; i + words.length <= run.length; i++) {
    if (words.every((w, j) => run[i + j] === w)) return true;
  }
  return false;
}

/**
 * The facts that add something to the headline, in stored order.
 *
 * `alreadySaid` is extra text the reader has seen above this Relay, which a
 * fact repeating it adds nothing to either. The combined Discord card passes
 * nothing here on purpose: an update's facts are judged against the update's
 * own headline, so a detail the lead story mentioned an hour ago can still be
 * restated under the update it belongs to.
 */
export function usefulRelayFacts(headline: string, facts: RelayFact[], alreadySaid = ""): RelayFact[] {
  // What the reader has already been told, as phrases in order.
  const said: string[][] = [contentWords(headline), contentWords(alreadySaid)];
  const seen = new Set<string>(said.flat());
  const verdicts = facts.map((fact) => {
    const label = fact.label.trim();
    const value = fact.value.trim();
    if (!label || !value) return { fact, keep: false, trade: false };
    const words = contentWords(value);
    const labelWords = contentWords(label);
    // A bare figure or a yes/no means nothing without its label: "Carries: 12"
    // under "12 catches for 120 yards" is a new fact though 12 is not a new
    // word. Those are judged with the label, which errs toward showing. A
    // figure with its unit ("4 to 6 weeks", "$3 million") is judged that way
    // too, unless the reader has already seen that exact phrase: "Timeline: 4
    // to 6 weeks" under "out 4 to 6 weeks" is the repeat this file removes.
    const wordy = words.filter((w) => !/^\d/.test(w));
    const hasNumber = wordy.length < words.length;
    const bare =
      (hasNumber && wordy.length === 0) ||
      (hasNumber && wordy.length === 1 && !said.some((run) => containsRun(run, words))) ||
      (words.length === 1 && (words[0] === "yes" || words[0] === "no"));
    const judged = bare ? [...labelWords, ...words] : words;
    // A fact filed under a person ("Dion Dawkins: expected to play") is about
    // someone the headline may not mention, so the same words mean a new thing.
    // It is kept when his name is new to the reader.
    const aboutSomeoneNew = isSubjectLabel(label) && labelWords.some((w) => !seen.has(w));
    // A value made only of filler words cannot be judged; it is shown.
    const adds = words.length === 0 || aboutSomeoneNew || judged.some((w) => !seen.has(w));
    if (adds) {
      for (const w of words) seen.add(w);
      if (aboutSomeoneNew) for (const w of labelWords) seen.add(w);
      said.push(words);
    }
    return { fact: { label, value }, keep: adds, trade: isTradeSideLabel(label) };
  });
  const keepTrade = verdicts.some((v) => v.trade && v.keep);
  return verdicts.filter((v) => (v.trade ? keepTrade : v.keep)).map((v) => v.fact);
}
