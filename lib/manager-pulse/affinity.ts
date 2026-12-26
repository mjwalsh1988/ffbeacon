/**
 * Manager Pulse: who they like (section 6.4).
 *
 * PURE. No Supabase, no fetch, no React, no Date.now(). Takes a
 * `ManagerPulseInput` and returns a plain `ManagerAffinity`.
 *
 * WHAT THIS MEASURES
 *   Exposure: how many distinct league-seasons a manager rostered a player in,
 *   weighted by how deliberately they got him. A season counts when he is on
 *   the stored roster, or when a pick, trade or claim shows he was there for
 *   part of it. A drafted player is a
 *   statement; a waiver add is a hole filled. Favorites rank exposure
 *   against how commonly the player is rostered generally, so a universally
 *   owned player never reads as a preference. Avoids are the mirror image,
 *   drawn from a site-wide pool and gated by an opportunity requirement so an
 *   absence only counts when the manager actually had the chance. Repeat drafts are the loudest signal of
 *   all and get their own list.
 *
 * POOLED ACROSS DYNASTY AND REDRAFT, DELIBERATELY
 *   Section 6.0's "never pool a value-priced figure" rule does not apply
 *   here: exposure and repeat-draft counts are not priced in league value,
 *   they are a count of deliberate choices about a player. "Who this person
 *   likes" is a fact about the manager, not a figure on a value scale, so it
 *   is computed once across every league-season in the window regardless of
 *   `category`.
 */

import { isAdpEligibleDraftType } from "@/lib/draft-value/room-adp";
import type {
  ManagerAffinity,
  PlayerExposure,
  RepeatDraftEntry,
} from "./types";
import type {
  ManagerAvoidCandidate,
  ManagerDraftPick,
  ManagerMove,
  ManagerPlayerFacts,
  ManagerPulseInput,
  ManagerTrade,
} from "./input-types";

/**
 * Acquisition weights, most deliberate first. The ORDERING is the claim, not
 * the exact numbers: a draft pick spent inside the early-round cutoff is the
 * single most deliberate way to acquire a player (a manager passed on every
 * other player at that spot), a trade is next (something real was given up
 * for him specifically), a late-round pick and a waiver claim sit below that,
 * and a free-agent add (no waiver process, first come first served) is the
 * least deliberate route onto a roster. These are deliberately coarse: we are
 * not claiming a trade is "exactly 33% more deliberate" than a waiver claim,
 * only that it ranks above one.
 */
const WEIGHT_DRAFTED_EARLY = 3.0;
const WEIGHT_DRAFTED_LATE = 1.5;
const WEIGHT_TRADED_FOR = 2.0;
const WEIGHT_WAIVER_CLAIM = 1.0;
const WEIGHT_FREE_AGENT_ADD = 0.75;
/**
 * An auction pick. Its pick number is only the bidding order, so it cannot say
 * early or late. The manager still paid for him, so it sits between the two.
 */
const WEIGHT_AUCTION = 2.25;
/**
 * A season in which he was on the roster with no draft pick, trade or claim to
 * explain it: carried over from the year before, or kept. Holding a player is
 * a choice, so it counts the same as a claim.
 */
const WEIGHT_CARRIED = 1.0;

/** One (league, season) pair, used to key a manager's roster window. */
type LeagueSeasonKey = string;

function leagueSeasonKey(sleeperLeagueId: string, season: number): LeagueSeasonKey {
  return `${sleeperLeagueId}::${season}`;
}

/**
 * The highest acquisition weight this player earned in ONE league-season,
 * from drafts, trades, and non-trade moves (waiver claims and free-agent
 * adds), or the carried weight when none of those put him there. A player touched by more than one route in the same league-season
 * counts once, at the best route: adding the weights would let a manager who
 * drafted a player, cut him, and re-added him off waivers look twice as keen
 * as one who simply kept him, which rewards roster churn rather than
 * preference.
 */
function bestWeightPerLeagueSeason(
  input: ManagerPulseInput,
): Map<string, Map<LeagueSeasonKey, number>> {
  const byPlayer = new Map<string, Map<LeagueSeasonKey, number>>();

  function record(playerId: string, key: LeagueSeasonKey, weight: number) {
    let seasons = byPlayer.get(playerId);
    if (!seasons) {
      seasons = new Map();
      byPlayer.set(playerId, seasons);
    }
    const existing = seasons.get(key);
    if (existing === undefined || weight > existing) {
      seasons.set(key, weight);
    }
  }

  const earlyRoundCutoff = input.settings.draft.earlyRoundCutoff;
  const auctionDraftIds = new Set(
    input.drafts.filter((d) => !isAdpEligibleDraftType(d.draftType)).map((d) => d.sleeperDraftId),
  );

  for (const pick of input.picks as ManagerDraftPick[]) {
    if (!pick.playerId || pick.isKeeper) continue;
    const key = leagueSeasonKey(pick.sleeperLeagueId, pick.season);
    const isEarly = pick.round !== null && pick.round <= earlyRoundCutoff;
    record(
      pick.playerId,
      key,
      auctionDraftIds.has(pick.sleeperDraftId)
        ? WEIGHT_AUCTION
        : isEarly
          ? WEIGHT_DRAFTED_EARLY
          : WEIGHT_DRAFTED_LATE,
    );
  }

  for (const trade of input.trades as ManagerTrade[]) {
    const key = leagueSeasonKey(trade.sleeperLeagueId, trade.season);
    for (const playerId of trade.incomingPlayerIds) {
      record(playerId, key, WEIGHT_TRADED_FOR);
    }
  }

  for (const move of input.moves as ManagerMove[]) {
    if (move.kind === "trade" || move.kind === "commissioner") continue;
    const key = leagueSeasonKey(move.sleeperLeagueId, move.season);
    const weight = move.kind === "waiver" ? WEIGHT_WAIVER_CLAIM : WEIGHT_FREE_AGENT_ADD;
    for (const playerId of move.addedPlayerIds) {
      record(playerId, key, weight);
    }
  }

  // Last, so it only fills seasons nothing above explains. A player kept,
  // traded away or cut without a recorded arrival began the season there.
  function carried(playerId: string, key: LeagueSeasonKey) {
    if (byPlayer.get(playerId)?.has(key)) return;
    record(playerId, key, WEIGHT_CARRIED);
  }
  for (const pick of input.picks) {
    if (pick.playerId && pick.isKeeper) {
      carried(pick.playerId, leagueSeasonKey(pick.sleeperLeagueId, pick.season));
    }
  }
  for (const roster of input.rosteredPlayers ?? []) {
    const key = leagueSeasonKey(roster.sleeperLeagueId, roster.season);
    for (const playerId of roster.playerIds) carried(playerId, key);
  }
  for (const trade of input.trades) {
    const key = leagueSeasonKey(trade.sleeperLeagueId, trade.season);
    for (const playerId of trade.outgoingPlayerIds) carried(playerId, key);
  }
  for (const move of input.moves) {
    const key = leagueSeasonKey(move.sleeperLeagueId, move.season);
    for (const playerId of move.droppedPlayerIds) carried(playerId, key);
  }

  return byPlayer;
}

type ExposureTotals = {
  exposureScore: number;
  leagueSeasonsRostered: number;
};

/** Sum the best-per-league-season weights into one exposure score per player. */
function totalExposure(byPlayer: Map<string, Map<LeagueSeasonKey, number>>): Map<string, ExposureTotals> {
  const totals = new Map<string, ExposureTotals>();
  for (const [playerId, seasons] of byPlayer) {
    let exposureScore = 0;
    for (const weight of seasons.values()) exposureScore += weight;
    totals.set(playerId, { exposureScore, leagueSeasonsRostered: seasons.size });
  }
  return totals;
}

function toExposureEntry(
  playerId: string,
  totals: ExposureTotals,
  player: ManagerPlayerFacts | undefined,
): PlayerExposure {
  return {
    playerId,
    name: player?.name ?? playerId,
    position: player?.position ?? null,
    exposureScore: totals.exposureScore,
    leagueSeasonsRostered: totals.leagueSeasonsRostered,
    // PlayerExposure.leagueWideRosterRate is a plain number, not a nullable
    // one, so an unknown rate has to become SOME number here. Both current
    // callers (buildFavorites, buildAvoids) already filter out a null rate
    // before reaching this function, so the default below is never actually
    // exercised today. It still has to be chosen carefully for the caller
    // that does not filter: favorites scores a player as
    // exposureScore * (1 - rate), so defaulting to 0 (as this used to do)
    // would rank an unknown player at the VERY TOP of the list, which is the
    // opposite of "we do not know". Defaulting to 1 instead sends the score
    // to 0, the bottom, which is the honest failure direction: an unknown
    // player should never outrank a known non-favorite.
    leagueWideRosterRate: player?.leagueWideRosterRate ?? 1,
  };
}

/**
 * Favorites: exposure weighted against how commonly the player is rostered
 * generally, so a nearly-universal roster spot never reads as a preference.
 *
 * A player with a null `leagueWideRosterRate` is EXCLUDED rather than ranked
 * on raw exposure. We have no context for how unusual owning him is, and
 * "we do not know how common he is" is not the same claim as "the manager is
 * unusual for having him." Those excluded players are still counted in the
 * sample size note (favouritesSampleSize counts every player with any
 * exposure at all, known-rate or not) so the list states how much evidence
 * stands behind it.
 */
function buildFavorites(
  totals: Map<string, ExposureTotals>,
  players: Record<string, ManagerPlayerFacts>,
  favouritesShown: number,
): { favourites: PlayerExposure[]; favouritesSampleSize: number } {
  const favouritesSampleSize = totals.size;

  const ranked = [...totals.entries()]
    .map(([playerId, t]) => ({ playerId, totals: t, player: players[playerId] }))
    .filter((row) => row.player !== undefined && row.player.leagueWideRosterRate !== null)
    .map((row) => {
      const rate = row.player!.leagueWideRosterRate as number;
      return {
        entry: toExposureEntry(row.playerId, row.totals, row.player),
        favoriteScore: row.totals.exposureScore * (1 - rate),
      };
    })
    .sort((a, b) => {
      if (b.favoriteScore !== a.favoriteScore) return b.favoriteScore - a.favoriteScore;
      return a.entry.name.localeCompare(b.entry.name);
    })
    .slice(0, favouritesShown)
    .map((row) => row.entry);

  return { favourites: ranked, favouritesSampleSize };
}

/**
 * Every player id the manager is known to have had by any route: every pick
 * (keepers included), every stored roster, both sides of every trade, and every add and drop
 * (commissioner moves included). Wider than the exposure totals: a player a
 * commissioner put there is not a preference, but the manager did have him.
 */
function everHadPlayerIds(input: ManagerPulseInput): Set<string> {
  const had = new Set<string>();
  for (const pick of input.picks) if (pick.playerId) had.add(pick.playerId);
  for (const roster of input.rosteredPlayers ?? []) {
    for (const id of roster.playerIds) had.add(id);
  }
  for (const trade of input.trades) {
    for (const id of trade.incomingPlayerIds) had.add(id);
    for (const id of trade.outgoingPlayerIds) had.add(id);
  }
  for (const move of input.moves) {
    for (const id of move.addedPlayerIds) had.add(id);
    for (const id of move.droppedPlayerIds) had.add(id);
  }
  return had;
}

/**
 * The history in which the manager could have had this player: he was in the
 * NFL, the manager had a team with players on it, and for a kicker or a team
 * defense the league had a slot for one. An unknown first NFL season counts
 * for nothing, so he is never called avoided on a guess.
 */
function opportunity(
  input: ManagerPulseInput,
  player: ManagerAvoidCandidate,
): { seasons: number; leagueSeasons: number } {
  const seasons = new Set<number>();
  let leagueSeasons = 0;
  for (const ls of input.leagueSeasons) {
    if (ls.hasPlayers === false) continue;
    if (player.position !== "DEF") {
      if (player.firstNflSeason === null || ls.season < player.firstNflSeason) continue;
    }
    if (player.position === "DEF" || player.position === "K") {
      if (!ls.rosterPositions.includes(player.position)) continue;
    }
    seasons.add(ls.season);
    leagueSeasons += 1;
  }
  return { seasons: seasons.size, leagueSeasons };
}

/**
 * Avoids: players rostered widely across the site that this manager is never
 * seen to have had. Candidates come from `input.avoidPool` (loaded by load.ts
 * from the whole site), never from the manager's own players: a player they
 * truly avoid appears nowhere in their history.
 *
 * A candidate needs `minAvoidSeasons` seasons of opportunity, so a player who
 * entered the NFL last year cannot be "avoided" over a four-season window, and
 * `minAvoidLeagueSeasons` league-seasons, so a miss is unlikely to be luck.
 *
 * `minAvoidRosterRate` (settings.samples) is the floor for "commonly
 * rostered", as a share of leagues. A player below it may simply be a
 * replacement-level player nobody chases.
 */
function buildAvoids(input: ManagerPulseInput): {
  avoids: PlayerExposure[];
  avoidsSampleSize: number;
} {
  const { minAvoidSeasons, minAvoidLeagueSeasons, minAvoidRosterRate } = input.settings.samples;
  const hadIds = everHadPlayerIds(input);
  const hadSleeperIds = new Set(input.everRosteredSleeperIds ?? []);

  const candidates = (input.avoidPool ?? []).filter((player) => {
    if (hadIds.has(player.playerId)) return false;
    if (player.sleeperId !== null && hadSleeperIds.has(player.sleeperId)) return false;
    if (player.leagueWideRosterRate === null) return false;
    if (player.leagueWideRosterRate < minAvoidRosterRate) return false;
    const had = opportunity(input, player);
    return had.seasons >= minAvoidSeasons && had.leagueSeasons >= minAvoidLeagueSeasons;
  });

  const avoidsSampleSize = candidates.length;

  const avoids = [...candidates]
    .sort((a, b) => {
      const rateDiff = (b.leagueWideRosterRate ?? 0) - (a.leagueWideRosterRate ?? 0);
      if (rateDiff !== 0) return rateDiff;
      return a.name.localeCompare(b.name);
    })
    .slice(0, input.settings.display.avoidsShown)
    .map((player) =>
      toExposureEntry(player.playerId, { exposureScore: 0, leagueSeasonsRostered: 0 }, player),
    );

  return { avoids, avoidsSampleSize };
}

/**
 * Players drafted in more than one distinct draft, keepers excluded (a
 * carried keeper is not choosing him again). Counted by distinct
 * `sleeperDraftId`, so two picks of the same player in the same draft (which
 * should not happen, but is not the engine's job to assume away) do not
 * inflate the count.
 */
function buildRepeatDrafts(
  input: ManagerPulseInput,
  repeatDraftsShown: number,
): { repeatDrafts: RepeatDraftEntry[]; repeatDraftsSampleSize: number } {
  const draftIdsByPlayer = new Map<string, Set<string>>();
  const distinctDraftIds = new Set<string>();

  for (const pick of input.picks as ManagerDraftPick[]) {
    distinctDraftIds.add(pick.sleeperDraftId);
    if (!pick.playerId || pick.isKeeper) continue;
    let drafts = draftIdsByPlayer.get(pick.playerId);
    if (!drafts) {
      drafts = new Set();
      draftIdsByPlayer.set(pick.playerId, drafts);
    }
    drafts.add(pick.sleeperDraftId);
  }

  const repeatDrafts: RepeatDraftEntry[] = [...draftIdsByPlayer.entries()]
    .filter(([, drafts]) => drafts.size >= 2)
    .map(([playerId, drafts]) => ({
      playerId,
      name: input.players[playerId]?.name ?? playerId,
      timesDrafted: drafts.size,
    }))
    .sort((a, b) => {
      if (b.timesDrafted !== a.timesDrafted) return b.timesDrafted - a.timesDrafted;
      return a.name.localeCompare(b.name);
    })
    // Capped like every other list in this report. A manager who drafts thirty
    // leagues a year produces hundreds of these, and every one of them ships
    // inside the cached report document as well as onto the screen.
    .slice(0, repeatDraftsShown);

  return { repeatDrafts, repeatDraftsSampleSize: distinctDraftIds.size };
}

export function computeAffinity(input: ManagerPulseInput): ManagerAffinity {
  const byPlayerBySeason = bestWeightPerLeagueSeason(input);
  const totals = totalExposure(byPlayerBySeason);

  const { favourites, favouritesSampleSize } = buildFavorites(
    totals,
    input.players,
    input.settings.display.favouritesShown,
  );

  const { avoids, avoidsSampleSize } = buildAvoids(input);

  const { repeatDrafts, repeatDraftsSampleSize } = buildRepeatDrafts(
    input,
    input.settings.display.repeatDraftsShown,
  );

  return {
    favourites,
    favouritesSampleSize,
    avoids,
    avoidsSampleSize,
    avoidsMinSeasons: input.settings.samples.minAvoidSeasons,
    avoidsMinLeagueSeasons: input.settings.samples.minAvoidLeagueSeasons,
    avoidsSeason: input.avoidSeason ?? null,
    repeatDrafts,
    repeatDraftsSampleSize,
  };
}
