/**
 * The players a card names in the places the grounding check cannot read by
 * itself: fact labels, the timeline, the web address and the tags.
 *
 * Every word of a label is capitalized, so the check looks there only for names
 * it is given. The model's own list is not enough: a label can name a player it
 * left out ("Jalin Hyatt" on a post about JSN). So the card's own words are
 * looked up. "Practice Status" is nobody's name and passes.
 *
 * Only words the post and the links do not license are looked up, so most cards
 * need no read. Null when a read failed: the caller holds the Relay.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { playersWhoFit } from "@/lib/beacon-brief/player-initials";
import { playersNamed } from "@/lib/beacon-brief/players-named";
import { NFL_TEAM_WORDS, SKIP_CAPITALISED, bareWord, licensedWords, straighten, type GroundingPost } from "./grounding";

const MAX_NAME_WORDS = 4;

/** The words of a label or a timeline, and of an address or a tag, whose words may be joined. */
function wordsOf(text: string, joined: boolean): string[] {
  const plain = straighten(text);
  const spaced = joined ? plain.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/-/g, " ") : plain;
  return spaced.split(/[^A-Za-z0-9'.-]+/).filter((w) => /[A-Za-z]/.test(w));
}

/** Every run of two to four words, as players.search_name spells a name. */
function possibleNames(words: string[], isKnown: (word: string) => boolean): string[] {
  const out: string[] = [];
  for (let start = 0; start < words.length; start++) {
    for (let size = 2; size <= MAX_NAME_WORDS && start + size <= words.length; size++) {
      const run = words.slice(start, start + size);
      if (run.every(isKnown)) continue;
      const bare = run.map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, "")).filter(Boolean);
      out.push(bare.join(" "));
      // The site stores "Smith-Njigba" as one word; an address writes it as two.
      for (let i = 1; i < bare.length; i++) out.push([...bare.slice(0, i - 1), bare[i - 1] + bare[i], ...bare.slice(i + 1)].join(" "));
    }
  }
  return out.filter((name) => name.includes(" "));
}

export async function playersInCard(
  admin: SupabaseClient<Database>,
  post: GroundingPost,
  card: { prose: readonly string[]; joined?: readonly string[] },
): Promise<string[] | null> {
  const { words, bare } = licensedWords(post);
  const isKnown = (word: string) => {
    const key = bareWord(word);
    return !key || SKIP_CAPITALISED.has(key) || words.has(key) || bare.has(key);
  };
  const prose = card.prose.map((text) => wordsOf(text, false));
  const joined = (card.joined ?? []).flatMap((text) => [wordsOf(text, false), wordsOf(text, true)]);

  const names = [...prose, ...joined].flatMap((list) => possibleNames(list, isKnown));
  const found = names.length > 0 ? await playersNamed(admin, names) : [];

  // A surname alone, for a player a reader of the card would know: "Hyatt's total".
  const surnames = prose
    .flat()
    .filter((w) => /^[A-Z]/.test(w) && !isKnown(w) && bareWord(w).length >= 3 && !NFL_TEAM_WORDS.has(bareWord(w)))
    .map(bareWord);
  const known = surnames.length > 0 ? await Promise.all([...new Set(surnames)].map(async (word) => {
    const fits = await playersWhoFit(admin, [{ kind: "surname", word }]);
    return fits && (fits.length > 0 ? [word] : []);
  })) : [];

  if (!found || known.some((k) => k === null)) return null;
  return [...found.flatMap((p) => (p.full_name ? [p.full_name] : [])), ...known.flatMap((k) => k ?? [])];
}
