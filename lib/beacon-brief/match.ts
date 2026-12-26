/**
 * The Beacon Brief reference matcher.
 *
 * Resolves the AI-returned category / player / team NAMES to real DB rows, but
 * only AUTO-LINKS when the match is confident and unambiguous. The rules:
 *
 *  - Category: exact active slug match (unchanged).
 *  - Teams: exact normalized abbreviation, full name, nickname, or city, tried in
 *    that order, and only when the tier that hits resolves to exactly ONE team.
 *    Reporters write "Falcons" and "Commanders" far more often than "Atlanta
 *    Falcons", so full-name-only matching sent almost every team reference to
 *    manual review. Nicknames (the last word of the name) are unique across all 32
 *    teams; cities are not ("New York", "Los Angeles"), so an ambiguous city falls
 *    through to moderation with ranked suggestions rather than guessing. Never a
 *    substring guess.
 *    The team must also be the POST's and not the model's: the post names it
 *    (./team-grounding.ts), or it is the current team of a player linked below,
 *    which is a fact from our database. Otherwise it goes to moderation with
 *    the resolved team first, and none of its Discord roles are collected.
 *    When two men on NFL teams share a name and a team name picked one of them,
 *    he cannot vouch for a team, or the model's guess would prove itself.
 *  - Players: two tests, and both must pass to auto-link.
 *      1. Exactly ONE player has a normalized full_name equal to the normalized
 *         AI name. With several, one who plays for a referenced team is taken;
 *         otherwise moderation.
 *      2. The POST names that player (./player-grounding.ts). When it does not,
 *         the name came from the model, so it goes to moderation with the
 *         matched player as the first suggestion. The same goes for a post that
 *         has only part of his name and spells out another man that part fits,
 *         ranked or not: "Zach Allen" is not Josh Allen.
 *    When the post has only a first name, a surname or initials, and they fit
 *    another ranked player, a second sign is needed: the post names his current
 *    team, or has his position right before the name ("QB Allen") and nobody
 *    else it fits plays that position. Without one it goes to moderation with
 *    the players it fits, him first.
 *    A read that fails is tried twice, then the name goes to moderation as
 *    "lookup_failed". It is never taken for "no such player".
 *    No exact match -> moderation, with the top trigram-similar players as
 *    ranked suggestions. Bare initials ("JSN") -> moderation, with the players
 *    who have those initials first.
 *
 *    NO RELEVANCE FILTER IS APPLIED TO PLAYERS, deliberately. This used to gate
 *    on `players.status` being active or ir, which failed in the one case that
 *    matters most: Sleeper reports a player on injured reserve as "Inactive", so
 *    an article about a season-ending injury could not link to the player whose
 *    injury it was, and went to manual review instead. Any relevance test has
 *    the same shape of problem. Linking an article to a retired player, a
 *    practice-squad player or anyone else is legitimate: news is written about
 *    whoever it is written about, and the matcher's job is to identify the
 *    person named, not to judge whether that person still matters.
 *
 *    An exact match alone is NOT what makes a link safe. It proves that a
 *    player by that name exists, and the model can name a real player the post
 *    never mentioned: a post about "JSN" came back as Jalin Hyatt, matched him
 *    exactly, and was published about the wrong man. Test 2 is the safety, and
 *    the grounding check depends on it, because a linked player's name is
 *    allowed in a Relay (lib/relays/grounding.ts). A link the owner makes by
 *    hand in Moderation does not come through here and is not tested.
 *
 * Confident matches flow into article_players / article_teams (and Discord role
 * pings). Non-confident names become PendingReferenceMatch entries that the
 * caller turns into beacon_brief_moderation rows for manual one-click resolution.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import {
  namesAround,
  partsOfName,
  postGivesPosition,
  postNamesNamesake,
  postNamesPlayer,
  type PostText,
} from "./player-grounding";
import { playersWhoFit, playersWithInitials } from "./player-initials";
import { playersNamed } from "./players-named";
import { readTwice } from "./read-twice";
import { postNamesTeam } from "./team-grounding";
import type { BeaconBriefSettings } from "./settings";
import type {
  CategorizeResult,
  MatchCandidate,
  PendingReason,
  PendingReferenceMatch,
  ReferenceMatchResult,
} from "./types";

type Admin = SupabaseClient<Database>;

const GENERATIONAL_SUFFIXES = new Set(["jr", "sr", "ii", "iii", "iv", "v"]);

/**
 * Whether a candidate's roster situation is worth showing in a moderation
 * label. Purely cosmetic: it decides whether the label gets a trailing
 * "[practice_squad]" style note so a human choosing between two same-named
 * players can see the difference.
 *
 * It does NOT gate matching, and must not. See the note on players in the file
 * header: an injured player reads "Inactive", and gating on that stopped injury
 * articles linking to the injured player.
 */
function isUnremarkableStatus(status: string | null): boolean {
  return status === "active" || status === null;
}

/**
 * Normalize a name for equality comparison: lowercase, strip punctuation,
 * collapse whitespace, and drop a trailing generational suffix (jr/sr/ii..v).
 */
export function normalizeName(input: string): string {
  const cleaned = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  if (!cleaned) return "";
  let tokens = cleaned.split(" ");
  while (
    tokens.length > 1 &&
    GENERATIONAL_SUFFIXES.has(tokens[tokens.length - 1])
  ) {
    tokens = tokens.slice(0, -1);
  }
  return tokens.join(" ");
}

/** Dedupe AI-returned names by normalized form (so "Mahomes" and "Mahomes II"
 *  collapse to one), preserving the first spelling seen. */
function dedupeNames(names: string[] | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const n of names ?? []) {
    const trimmed = (n ?? "").trim();
    if (!trimmed) continue;
    const key = normalizeName(trimmed) || trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

function pushUnique(list: string[], id: string): void {
  if (!list.includes(id)) list.push(id);
}

// ----- Dice bigram similarity (only for ranking the 32 teams) -----

function bigrams(value: string): string[] {
  const s = normalizeName(value).replace(/\s+/g, "");
  const out: string[] = [];
  for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
  return out;
}

function diceSimilarity(a: string, b: string): number {
  const ba = bigrams(a);
  const bb = bigrams(b);
  if (ba.length === 0 || bb.length === 0) return a === b ? 1 : 0;
  const counts = new Map<string, number>();
  for (const g of ba) counts.set(g, (counts.get(g) ?? 0) + 1);
  let overlap = 0;
  for (const g of bb) {
    const c = counts.get(g) ?? 0;
    if (c > 0) {
      overlap += 1;
      counts.set(g, c - 1);
    }
  }
  return (2 * overlap) / (ba.length + bb.length);
}

type TeamRow = {
  id: string;
  abbreviation: string;
  name: string;
  discord_role_ids: string[] | null;
};

/** The last word of a team name ("Washington Commanders" -> "commanders"). */
export function teamNickname(name: string): string {
  const tokens = normalizeName(name).split(" ").filter(Boolean);
  return tokens.length > 1 ? tokens[tokens.length - 1] : "";
}

/** Everything before the nickname ("Washington Commanders" -> "washington"). */
export function teamCity(name: string): string {
  const tokens = normalizeName(name).split(" ").filter(Boolean);
  return tokens.length > 1 ? tokens.slice(0, -1).join(" ") : "";
}

function addTo(map: Map<string, TeamRow[]>, key: string, team: TeamRow): void {
  if (!key) return;
  const list = map.get(key);
  if (list) list.push(team);
  else map.set(key, [team]);
}

/**
 * Resolve one AI-written team reference to a single team, or null.
 *
 * Tiers are tried in descending confidence and the FIRST tier that produces any
 * hit decides the outcome. A tier that hits more than one team returns null
 * rather than falling through: "New York" is genuinely ambiguous, and quietly
 * dropping to a lower-confidence tier would turn a real ambiguity into a guess.
 */
export function resolveTeamReference(
  rawName: string,
  teams: TeamRow[],
): TeamRow | null {
  const norm = normalizeName(rawName);
  if (!norm) return null;

  const byExact = new Map<string, TeamRow[]>();
  const byNickname = new Map<string, TeamRow[]>();
  const byCity = new Map<string, TeamRow[]>();
  for (const t of teams) {
    addTo(byExact, normalizeName(t.abbreviation), t);
    addTo(byExact, normalizeName(t.name), t);
    addTo(byNickname, teamNickname(t.name), t);
    addTo(byCity, teamCity(t.name), t);
  }

  for (const tier of [byExact, byNickname, byCity]) {
    const hits = tier.get(norm);
    if (!hits) continue;
    return hits.length === 1 ? hits[0] : null;
  }
  return null;
}

function teamLabel(t: TeamRow): string {
  return `${t.name} (${t.abbreviation})`;
}

function rankTeams(
  rawName: string,
  teams: TeamRow[],
  limit: number,
): MatchCandidate[] {
  return teams
    .map((t) => ({
      id: t.id,
      label: teamLabel(t),
      score: Math.max(
        diceSimilarity(rawName, t.name),
        diceSimilarity(rawName, t.abbreviation),
      ),
    }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, limit))
    .map(({ id, label }) => ({ id, label }));
}

type PlayerCandidate = {
  id: string;
  full_name: string | null;
  status: string | null;
  team: string | null;
  pos: string | null;
};

function playerLabel(c: PlayerCandidate): string {
  const meta = [c.pos, c.team].filter(Boolean).join(" - ");
  const base = c.full_name ?? "(unnamed player)";
  const withMeta = meta ? `${base} (${meta})` : base;
  return isUnremarkableStatus(c.status) ? withMeta : `${withMeta} [${c.status}]`;
}

/**
 * Whether a post that has only part of this player's name can mean somebody
 * else. Null when it cannot, or when the post names him in full; else why it
 * needs review and who else fits, a man the post spells out first.
 */
async function partialNameDoubt(
  admin: Admin,
  post: PostText,
  match: PlayerCandidate,
  similar: readonly PlayerCandidate[],
  loadTeams: () => Promise<TeamRow[] | null>,
): Promise<{ reason: PendingReason; others: PlayerCandidate[] } | null> {
  const name = match.full_name;
  const parts = partsOfName(post, name);
  if (!name || parts.length === 0) return null;

  const [rankedFits, spelled] = await Promise.all([
    playersWhoFit(admin, parts),
    playersNamed(admin, namesAround(post, parts.map((p) => p.word))),
  ]);
  const asCandidate = (p: { position: string | null } & Omit<PlayerCandidate, "pos">): PlayerCandidate => ({
    ...p,
    pos: p.position,
  });
  const sharers = (rankedFits ?? []).filter((p) => p.id !== match.id).map(asCandidate);
  const isSpelledOut = (c: PlayerCandidate) => postNamesNamesake(post, name, [c.full_name]);
  const byId = (list: PlayerCandidate[]) => [...new Map(list.map((c) => [c.id, c])).values()].filter((c) => c.id !== match.id);
  const known = byId([...sharers, ...similar]);
  const spelledOut = byId([...known, ...(spelled ?? []).map(asCandidate)]).filter(isSpelledOut);
  const others = byId([...spelledOut, ...known]);
  // A second sign does not help here: "Josh Allen vs. the Chargers" has Keenan Allen's team.
  if (spelledOut.length > 0) return { reason: "not_in_post", others };
  // Somebody else may be spelled out, and nobody can say.
  if (!spelled) return { reason: "lookup_failed", others };

  if (rankedFits && sharers.length === 0) return null;
  // "WR Brown" fits six receivers. After a failed read nobody knows how many.
  if (rankedFits && !sharers.some((p) => p.pos === match.pos) && postGivesPosition(post, name, match.pos)) return null;
  if (match.team) {
    const teams = await loadTeams();
    if (!teams) return { reason: "lookup_failed", others };
    const own = teams.find((t) => t.abbreviation.toLowerCase() === match.team?.toLowerCase());
    if (own && postNamesTeam(post, own, teams, [name])) return null;
  }
  return { reason: rankedFits ? "shared_name" : "lookup_failed", others };
}

/**
 * Resolve AI-named refs to confident ids plus a list of names needing review.
 * Teams are resolved first because their abbreviations disambiguate same-name
 * players, and linked last because a linked player's own team is allowed.
 */
export async function matchReferences(
  admin: Admin,
  ai: CategorizeResult,
  settings: BeaconBriefSettings,
  /** The post the names were read from. A player it does not name is not linked. */
  post: PostText,
): Promise<ReferenceMatchResult> {
  const roleIds = new Set<string>();
  const pending: PendingReferenceMatch[] = [];

  // Category: exact active slug match.
  let categoryId: string | null = null;
  if (ai.category_slug) {
    const { data: cat } = await admin
      .from("news_categories")
      .select("id, discord_role_ids")
      .eq("slug", ai.category_slug)
      .eq("is_active", true)
      .maybeSingle();
    if (cat) {
      categoryId = cat.id;
      for (const r of cat.discord_role_ids ?? []) roleIds.add(r);
    }
  }

  // Teams: resolved here, linked after the players. Load the small table once.
  const teamIds: string[] = [];
  const matchedTeamAbbrevs = new Set<string>();
  const resolvedTeams = new Map<string, { team: TeamRow; rawName: string }>();
  let teams: TeamRow[] = [];
  /** Every team, or null when they could not be read. */
  const loadTeams = async (): Promise<TeamRow[] | null> => {
    if (teams.length > 0) return teams;
    const rows = await readTwice(admin, "the NFL teams", () =>
      admin.from("nfl_teams").select("id, abbreviation, name, discord_role_ids"),
    );
    if (rows) teams = rows;
    return rows;
  };
  const teamNames = dedupeNames(ai.teams);
  if (teamNames.length > 0) {
    const loaded = await loadTeams();
    for (const rawTeam of teamNames) {
      if (!normalizeName(rawTeam)) continue;
      if (!loaded) {
        pending.push({ kind: "team", reason: "lookup_failed", rawName: rawTeam, candidates: [] });
        continue;
      }
      const t = resolveTeamReference(rawTeam, teams);
      if (t) {
        matchedTeamAbbrevs.add(t.abbreviation.toLowerCase());
        if (!resolvedTeams.has(t.id)) resolvedTeams.set(t.id, { team: t, rawName: rawTeam });
      } else {
        pending.push({
          kind: "team",
          reason: "no_match",
          rawName: rawTeam,
          candidates: rankTeams(rawTeam, teams, settings.matchCandidateLimit),
        });
      }
    }
  }

  // Players: an exact-normalized name match (with team disambiguation) on a
  // player the post names.
  // No relevance filter, deliberately: see the note in the file header.
  const playerIds: string[] = [];
  const linkedNames: string[] = [];
  // Current teams of the linked players who can vouch for one.
  const playerTeams = new Set<string>();
  for (const rawPlayer of dedupeNames(ai.players)) {
    const norm = normalizeName(rawPlayer);
    if (norm.length < 2) continue;
    const queryName = rawPlayer.replace(/[(),*]/g, " ").trim() || rawPlayer;

    const found = await readTwice(admin, `the players named like "${rawPlayer}"`, () =>
      admin.rpc("bb_player_match_candidates", {
        p_name: queryName,
        p_limit: settings.matchCandidateLimit,
        p_threshold: settings.matchSimilarityThreshold,
      }),
    );
    if (!found) {
      pending.push({ kind: "player", reason: "lookup_failed", rawName: rawPlayer, candidates: [] });
      continue;
    }
    const list = found as PlayerCandidate[];

    // Every candidate with a matching name, whatever their roster situation.
    const exactMatches = list.filter(
      (c) => c.full_name && normalizeName(c.full_name) === norm,
    );

    if (exactMatches.length > 0) {
      const byTeam = exactMatches.filter(
        (c) => c.team && matchedTeamAbbrevs.has(c.team.toLowerCase()),
      );
      const match =
        exactMatches.length === 1
          ? exactMatches[0]
          : byTeam.length === 1
            ? byTeam[0]
            : null;
      const doubt = match ? await partialNameDoubt(admin, post, match, list, loadTeams) : null;
      if (match && !doubt && postNamesPlayer(post, match.full_name)) {
        pushUnique(playerIds, match.id);
        if (match.full_name) linkedNames.push(match.full_name);
        // Lamar Jackson the cornerback has no team, so the quarterback can vouch.
        const onlyOneOnATeam = exactMatches.filter((c) => c.team).length === 1;
        if (match.team && onlyOneOnATeam) playerTeams.add(match.team.toLowerCase());
        continue;
      }
      // Either several players share the name, or the post does not name the one
      // who matched. In the second case similar names are offered after him.
      const ranked = match
        ? [match, ...(doubt?.others ?? list.filter((c) => c !== match))].slice(0, Math.max(1, settings.matchCandidateLimit))
        : exactMatches;
      pending.push({
        kind: "player",
        // The exact matches share one name, so the first answers for them all.
        reason: doubt?.reason ?? (match || !postNamesPlayer(post, exactMatches[0].full_name) ? "not_in_post" : "ambiguous"),
        rawName: rawPlayer,
        candidates: ranked.map((c) => ({ id: c.id, label: playerLabel(c) })),
      });
      continue;
    }

    // No exact match: never auto-link. Offer ranked suggestions, led by the
    // players with these initials when the name is only initials.
    const withInitials = await playersWithInitials(admin, rawPlayer);
    const byInitials = (withInitials ?? []).map((p) => ({ ...p, pos: p.position }));
    const seen = new Set(byInitials.map((p) => p.id));
    pending.push({
      kind: "player",
      reason: withInitials ? "no_match" : "lookup_failed",
      rawName: rawPlayer,
      candidates: [...byInitials, ...list.filter((c) => !seen.has(c.id))]
        .slice(0, Math.max(1, settings.matchCandidateLimit))
        .map((c) => ({ id: c.id, label: playerLabel(c) })),
    });
  }

  for (const { team, rawName } of resolvedTeams.values()) {
    if (playerTeams.has(team.abbreviation.toLowerCase()) || postNamesTeam(post, team, teams, linkedNames)) {
      pushUnique(teamIds, team.id);
      for (const r of team.discord_role_ids ?? []) roleIds.add(r);
      continue;
    }
    const others = rankTeams(rawName, teams, settings.matchCandidateLimit).filter((c) => c.id !== team.id);
    pending.push({
      kind: "team",
      reason: "not_in_post",
      rawName,
      candidates: [{ id: team.id, label: teamLabel(team) }, ...others].slice(0, Math.max(1, settings.matchCandidateLimit)),
    });
  }

  return { categoryId, playerIds, teamIds, roleIds: [...roleIds], pending };
}
