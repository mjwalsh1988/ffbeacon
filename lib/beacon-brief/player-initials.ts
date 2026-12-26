/**
 * Who a set of initials stands for, among the players fantasy managers follow.
 *
 * Two uses:
 *   - classifyContent adds one data line to the post before the categorizer
 *     reads it, "Initials in this post: JSN is Jaxon Smith-Njigba.", so the
 *     model does not have to guess. Only when exactly one relevant player has
 *     those initials; none or several adds nothing. Three or four letters only:
 *     nearly every well-known player shares his two-letter initials, so the
 *     pairs that are unique belong to players nobody shortens ("SA", "PD"), and
 *     a line for one would be a wrong name we supplied ourselves.
 *   - The matcher offers these players as suggestions when the model answers
 *     with bare initials.
 *
 * The matcher also asks who else a short form of a name fits (playersWhoFit),
 * which is answered from the same read.
 *
 * The line gives the name and nothing else. A team or position on it would be
 * a fact the post never stated, and the model could write it into a Relay.
 *
 * Relevance is lib/player-search.ts: ranked by a value source, or a defender
 * who plays. Only a ranked player is named on the line. The defenders are here
 * so that initials they share with a ranked player count as shared.
 *
 * The index is read at most once per TTL per process, and only when a post has
 * a token that could be initials, or only part of a player's name. A failed read costs the line, never the post.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { memoTtl } from "@/lib/memo-ttl";
import { idpRelevantPlayerIdSet, rankedPlayerIdSet } from "@/lib/player-search";
import {
  firstNameWord,
  playerInitialisms,
  postInitialisms,
  postTextOf,
  surnameWords,
  type NamePart,
  type PostText,
} from "./player-grounding";

type Admin = SupabaseClient<Database>;

export interface InitialsPlayer {
  id: string;
  full_name: string;
  position: string | null;
  team: string | null;
  status: string | null;
  ranked: boolean;
}

export type InitialsIndex = ReadonlyMap<string, readonly InitialsPlayer[]>;

const INDEX_TTL_MS = 30 * 60 * 1000;
const ID_CHUNK = 200;

export function buildInitialsIndex(players: readonly InitialsPlayer[]): InitialsIndex {
  const index = new Map<string, InitialsPlayer[]>();
  for (const player of players) {
    // A team defense is stored as a player; "IC" is not the Indianapolis Colts.
    if (player.position === "DEF") continue;
    for (const form of playerInitialisms(player.full_name)) {
      const list = index.get(form);
      if (list) list.push(player);
      else index.set(form, [player]);
    }
  }
  // Ranked players first, so the likeliest suggestion leads.
  for (const list of index.values()) {
    list.sort((a, b) => Number(b.ranked) - Number(a.ranked) || a.full_name.localeCompare(b.full_name));
  }
  return index;
}

interface NameIndexes {
  initials: InitialsIndex;
  /** The ranked players by each word of their surname, and by first name. */
  surnames: InitialsIndex;
  firsts: InitialsIndex;
}

/** The ranked players by the words `wordsOf` reads from their names. */
function buildWordIndex(
  players: readonly InitialsPlayer[],
  wordsOf: (fullName: string) => string[],
): InitialsIndex {
  const index = new Map<string, InitialsPlayer[]>();
  for (const player of players) {
    if (!player.ranked || player.position === "DEF") continue;
    for (const word of new Set(wordsOf(player.full_name))) index.set(word, [...(index.get(word) ?? []), player]);
  }
  for (const list of index.values()) list.sort((a, b) => a.full_name.localeCompare(b.full_name));
  return index;
}

async function loadIndexes(admin: Admin): Promise<NameIndexes> {
  return memoTtl("ref:player-initials", INDEX_TTL_MS, async () => {
    const [ranked, defenders] = await Promise.all([rankedPlayerIdSet(admin), idpRelevantPlayerIdSet(admin)]);
    const ids = [...new Set([...ranked, ...defenders])];
    const chunks: string[][] = [];
    for (let i = 0; i < ids.length; i += ID_CHUNK) chunks.push(ids.slice(i, i + ID_CHUNK));
    const pages = await Promise.all(
      chunks.map(async (chunk) => {
        const { data, error } = await admin
          .from("players")
          .select("id, full_name, position, team, status")
          .in("id", chunk);
        if (error) throw error;
        return data ?? [];
      }),
    );
    const players = pages
      .flat()
      .flatMap((p) => (p.full_name ? [{ ...p, full_name: p.full_name, ranked: ranked.has(p.id) }] : []));
    return { initials: buildInitialsIndex(players), surnames: buildWordIndex(players, surnameWords), firsts: buildWordIndex(players, (n) => [firstNameWord(n)]) };
  });
}

/** The indexes, or null when they could not be read. */
async function indexesOrNull(admin: Admin): Promise<NameIndexes | null> {
  try {
    return await loadIndexes(admin);
  } catch (err) {
    console.warn("[beacon-brief] player names could not be read:", err instanceof Error ? err.message : err);
    return null;
  }
}

/** The data line for a post, or null when no initials in it are certain. */
export function initialsLine(post: PostText, index: InitialsIndex): string | null {
  const named: string[] = [];
  for (const token of postInitialisms(post)) {
    if (token.length < 3 || token.length > 4) continue;
    const players = index.get(token) ?? [];
    if (players.length === 1 && players[0].ranked) named.push(`${token} is ${players[0].full_name.replace(/\.$/, "")}`);
  }
  return named.length > 0 ? `Initials in this post: ${named.join("; ")}.` : null;
}

/** What the categorizer is sent for a post: its compact JSON, then the line. */
export async function classifyContent(
  admin: Admin,
  compact: { text: string; quoted: unknown; retweeted: unknown },
): Promise<string> {
  const content = JSON.stringify(compact);
  const post = postTextOf(compact);
  if (postInitialisms(post).size === 0) return content;
  const index = (await indexesOrNull(admin))?.initials;
  const line = index ? initialsLine(post, index) : null;
  return line ? `${content}\n\n${line}` : content;
}

/** The relevant players with these initials, when the name is bare initials; null when that could not be read. */
export async function playersWithInitials(admin: Admin, rawName: string): Promise<readonly InitialsPlayer[] | null> {
  const token = rawName.replace(/[.\s]/g, "");
  if (!/^[A-Z]{2,5}$/.test(token)) return [];
  const indexes = await indexesOrNull(admin);
  return indexes && (indexes.initials.get(token) ?? []);
}

/**
 * The ranked players any of these short forms fits, or null when that could
 * not be read. A first name of two capitals can be initials and the reverse:
 * "JJ" is J.J. McCarthy and Justin Jefferson.
 */
export async function playersWhoFit(admin: Admin, parts: readonly NamePart[]): Promise<readonly InitialsPlayer[] | null> {
  const indexes = await indexesOrNull(admin);
  if (!indexes) return null;
  const fits = parts.flatMap(({ kind, word }) =>
    kind === "surname"
      ? (indexes.surnames.get(word.toLowerCase()) ?? [])
      : [...(indexes.firsts.get(word.toLowerCase()) ?? []), ...(indexes.initials.get(word) ?? [])],
  );
  // The initials index holds defenders too; an unranked one is no rival for "CMC".
  return [...new Set(fits.filter((p) => p.ranked))];
}
