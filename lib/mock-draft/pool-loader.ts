/**
 * The server reads behind a mock draft pool (plan sections 6.1, 6.3, 12.13).
 *
 * Owns the loaders the dynasty startup kind takes by injection. Every read that
 * fails throws: a pool is frozen for a room, so a partial one must never be kept.
 * Assembly is in pool-build.ts. Injury figures are not loaded here.
 *
 * Also owns the date a format's ADP last changed, for the pool and for setup.
 * Setup reads only the rankings for it, never a whole board.
 */

import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { currentNflSeason } from "@/lib/nfl-season";
import { memoTtl } from "@/lib/memo-ttl";
import { adpFormatKeyCandidates, attachAdpToPlayers } from "@/lib/on-the-clock/adp";
import { loadRankedBoard, toDraftPosition } from "@/lib/on-the-clock/board-loader";
import { type AdpSnapshot, resolveAdpSnapshot } from "@/lib/on-the-clock/history-lookup";
import { scoringKeyForType } from "@/lib/player-profile";
import { loadAccuracy, loadProjections, type ProjectionRow } from "@/lib/power-pulse/load";
import { loadPowerPulseSettings } from "@/lib/power-pulse/settings";
import { resolveProjectionSourceForWindow } from "@/lib/projections/source";
import { FFBEACON_SOURCE_SLUG } from "@/lib/signal-check/format";
import {
  loadSettledWeeks,
  missedWeekActuals,
  projectedWeeksWithoutStats,
  RULED_OUT_FROM_SEASON,
} from "@/lib/settled-weeks";
import { resolveSeasonClockStrict } from "@/lib/start-sit/clock";
import {
  fetchAllRows,
  fetchAllRowsInChunks,
  mapWithConcurrency,
  SUPABASE_PAGE_SIZE,
} from "@/lib/supabase/fetch-all";
import { shortInjuriesHeal } from "./availability";
import {
  buildPlayerEntries,
  draftablePlayers,
  drafterStatsSeason,
  type FinishRow,
  type GameRow,
  type PlayerName,
} from "./pool-build";
import { buildRookiePickEntries, estimateRookiePickValues, type RookieBucketValue } from "./rookie-picks";
import { WEEKLY_PLAYERS, weeklyBeats, type WeeklyBeat } from "./weekly-beats";
import { REAL_DRAFTS_MIN } from "./market-words";
import type {
  AdpDate,
  KindLoaders,
  LoadedPlayers,
  PoolInput,
  ProductionFigures,
  RealDrafts,
  RookiePickEntry,
  ValueTrend,
} from "./types";

type Client = SupabaseClient<Database>;

/** The market's own source slug in player_market_snapshots. */
const MARKET_SOURCE = "sleeper";

/** Players whose ADP is watched to find when the market last moved. */
const ADP_SAMPLE_SIZE = 50;

/** How far back the walk for the last ADP change goes before it stops. */
const ADP_HISTORY_MAX_DAYS = 90;

/** Games reads: one season of 50 players fits one page, and eight run at once. */
const GAMES_CHUNK = 50;
const GAMES_CONCURRENCY = 8;

/** How long one clock read is shared between the source and the player loads. */
const CLOCK_SHARE_MS = 30_000;

type PointsKey = ReturnType<typeof scoringKeyForType>;

/** The projection of each scoring, which is graded against the points of the same one. */
const PROJECTED = { pts_ppr: "ppr", pts_half_ppr: "halfPpr", pts_std: "std" } as const satisfies Record<
  PointsKey,
  keyof ProjectionRow
>;

const DRAFTABLE = new Set(["QB", "RB", "WR", "TE", "K", "DEF"]);

const clocks = new WeakMap<Client, { at: number; clock: ReturnType<typeof resolveSeasonClockStrict> }>();

/**
 * One season clock read per client for a short while. resolveSeasonClockStrict
 * is only shared inside a server component render, not in a route or a cron.
 */
function sharedClock(db: Client): ReturnType<typeof resolveSeasonClockStrict> {
  const held = clocks.get(db);
  if (held && Date.now() - held.at < CLOCK_SHARE_MS) return held.clock;
  const clock = resolveSeasonClockStrict(db);
  clocks.set(db, { at: Date.now(), clock });
  clock.catch(() => clocks.delete(db));
  return clock;
}

/**
 * The projection engine a new pool is built from. The caller puts it in
 * PoolInput.projectionSource and in every pool cache key.
 */
export async function resolvePoolProjectionSource(db: Client): Promise<string> {
  const clock = await sharedClock(db);
  if (clock.season === null) throw new Error("mock draft pool: no projection season");
  const settings = await loadPowerPulseSettings(db);
  return resolveProjectionSourceForWindow({
    supabase: db,
    season: clock.season,
    fromWeek: 1,
    settings: settings.beaconProjections,
    strict: true,
  });
}

/** Whether an injury that is not a long one will be over before the season being drafted for. */
export async function readShortInjuriesHeal(db: Client, now: Date, lateSeasonWeek: number): Promise<boolean> {
  return shortInjuriesHeal(await sharedClock(db), now, lateSeasonWeek);
}

async function formatRow(db: Client, slug: string) {
  const { data, error } = await db
    .from("format_configs")
    .select("id, scoring_type, te_premium_bonus")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw new Error(`mock draft format read failed: ${error.message}`);
  if (!data) throw new Error(`mock draft format not found: ${slug}`);
  return data;
}

/** Answers already found. The inputs only change with the nightly snapshot. */
const adpChanged = new Map<string, Promise<AdpDate>>();

function adpLastChanged(db: Client, key: string, sleeperIds: string[], latest: string): Promise<AdpDate> {
  const cacheKey = [key, latest, ...sleeperIds].join("|");
  let found = adpChanged.get(cacheKey);
  if (!found) {
    if (adpChanged.size >= 20) adpChanged.clear();
    found = readAdpLastChanged(db, key, sleeperIds, latest);
    adpChanged.set(cacheKey, found);
    found.catch(() => adpChanged.delete(cacheKey));
  }
  return found;
}

/**
 * The first snapshot date of the unbroken run, ending at `latest`, on which the
 * sampled players' ADP was what it is now. Snapshots arrive nightly whether or
 * not the numbers move, so the newest date says nothing on its own. When no
 * different day is found, in ADP_HISTORY_MAX_DAYS or in all the history there
 * is, the answer is the oldest date read with changed false.
 */
async function readAdpLastChanged(
  db: Client,
  key: string,
  sleeperIds: string[],
  latest: string,
): Promise<AdpDate> {
  const earliest = new Date(Date.parse(`${latest}T00:00:00Z`) - ADP_HISTORY_MAX_DAYS * 86_400_000)
    .toISOString()
    .slice(0, 10);
  // Cast, or the compiler narrows this to null: settle() is what reads it.
  let current = null as { date: string; values: Map<string, string> } | null;
  let baseline: Map<string, string> | null = null;
  let unchangedSince = latest;
  /** False once a finished date differs from the newest one. */
  const settle = () => {
    if (!current) return true;
    if (!baseline) {
      baseline = current.values;
    } else if (
      current.values.size !== baseline.size ||
      [...baseline].some(([id, value]) => current?.values.get(id) !== value)
    ) {
      return false;
    }
    unchangedSince = current.date;
    return true;
  };

  for (let from = 0; ; from += SUPABASE_PAGE_SIZE) {
    const { data, error } = await db
      .from("player_market_snapshots")
      .select(`snapshot_date, sleeper_player_id, adp_value:adp->>${key}`)
      .eq("source", MARKET_SOURCE)
      .eq("season_type", "regular")
      .lte("snapshot_date", latest)
      .gte("snapshot_date", earliest)
      .in("sleeper_player_id", sleeperIds)
      .order("snapshot_date", { ascending: false })
      .order("sleeper_player_id", { ascending: true })
      .order("season", { ascending: false })
      .range(from, from + SUPABASE_PAGE_SIZE - 1);
    if (error) throw new Error(`mock draft ADP history read failed: ${error.message}`);
    const rows = (data ?? []) as unknown as {
      snapshot_date: string;
      sleeper_player_id: string;
      adp_value: string | null;
    }[];
    for (const row of rows) {
      if (current?.date !== row.snapshot_date) {
        if (!settle()) return { date: unchangedSince, changed: true };
        current = { date: row.snapshot_date, values: new Map() };
      }
      // The newest season's row comes first and wins.
      if (row.adp_value !== null && !current.values.has(row.sleeper_player_id)) {
        current.values.set(row.sleeper_player_id, row.adp_value);
      }
    }
    if (rows.length < SUPABASE_PAGE_SIZE) break;
  }
  // Settled first: it moves unchangedSince to the last date read.
  const changed = !settle();
  return { date: unchangedSince, changed };
}

/**
 * Production from the newest season of the draft value board for this format,
 * from the pool's projection engine only. Rows written before the board stored
 * its engine have a null source. They are used ONLY while the format has no row
 * with a source, so the pool is not empty of production before the next nightly
 * build.
 */
async function loadProduction(
  db: Client,
  formatSlug: string,
  source: string,
): Promise<Map<string, ProductionFigures>> {
  const seasons = () => db.from("draft_value_targets").select("season").eq("format_slug", formatSlug);
  const newestOf = async (query: ReturnType<typeof seasons>) => {
    const { data, error } = await query.order("season", { ascending: false }).limit(1).maybeSingle();
    if (error) throw new Error(`mock draft production season read failed: ${error.message}`);
    return data;
  };

  let newest = await newestOf(seasons().eq("projection_source", source));
  const bySource = newest !== null;
  if (!newest) {
    // Another engine's rows: no production rather than the wrong engine's.
    if (await newestOf(seasons().not("projection_source", "is", null))) return new Map();
    newest = await newestOf(seasons());
  }
  if (!newest) return new Map();
  const season = newest.season;

  const rows = await fetchAllRows("mock draft production", (from, to) => {
    let query = db
      .from("draft_value_targets")
      .select("player_id, points_above_replacement")
      .eq("format_slug", formatSlug)
      .eq("season", season);
    if (bySource) query = query.eq("projection_source", source);
    return query.order("player_id", { ascending: true }).range(from, to);
  });
  return new Map(
    rows.map((row) => [
      row.player_id,
      {
        season,
        pointsAboveReplacement:
          row.points_above_replacement === null
            ? null
            : Number(Number(row.points_above_replacement).toFixed(2)),
      },
    ]),
  );
}

async function loadFinishes(db: Client, scoring: string, season: number | null): Promise<FinishRow[]> {
  if (season === null) return [];
  const rows = await fetchAllRows("mock draft finishes", (from, to) =>
    db
      .from("player_positional_finishes")
      .select("player_id, season, position, finish, total_points")
      .eq("scoring", scoring)
      .eq("season", season)
      .order("player_id", { ascending: true })
      .range(from, to),
  );
  return rows
    .filter((row) => DRAFTABLE.has(row.position))
    .map((row) => ({
      playerId: row.player_id,
      season: Number(row.season),
      position: row.position,
      finish: Number(row.finish),
      totalPoints: Number(row.total_points),
    }));
}

async function loadGames(
  db: Client,
  playerIds: string[],
  scoring: PointsKey,
  season: number | null,
): Promise<GameRow[]> {
  if (season === null) return [];
  const chunks = Array.from({ length: Math.ceil(playerIds.length / GAMES_CHUNK) }, (_, i) =>
    playerIds.slice(i * GAMES_CHUNK, (i + 1) * GAMES_CHUNK),
  );
  const rows = await mapWithConcurrency(chunks, GAMES_CONCURRENCY, (chunk) =>
    fetchAllRows("mock draft games", (from, to) =>
      db
        .from("player_stats")
        .select("player_id, season, week, gp, rec, pts_ppr, pts_half_ppr, pts_std")
        .in("player_id", chunk)
        .eq("season", season)
        .eq("season_type", "regular")
        .gt("gp", 0)
        .order("id", { ascending: true })
        .range(from, to),
    ),
  );
  return rows.flat().flatMap((row) =>
    row.player_id
      ? [
          {
            playerId: row.player_id,
            season: Number(row.season),
            week: Number(row.week),
            gp: Number(row.gp),
            rec: Number(row.rec ?? 0),
            points: numberOrNull(row[scoring]),
          },
        ]
      : [],
  );
}

const numberOrNull = (value: unknown) => (value === null || value === undefined ? null : Number(value));

/**
 * The line beside the beat rate, for the players drafted first. It is decoration on a
 * figure the pool already has, so a failed read is logged and the draft starts without it.
 */
async function loadWeekly(
  db: Client,
  {
    playerIds,
    scoring,
    source,
    season,
    liveWeek,
    games,
  }: {
    playerIds: string[];
    scoring: PointsKey;
    source: string;
    season: number | null;
    /** Null when the season is over. */
    liveWeek: number | null;
    games: readonly GameRow[];
  },
): Promise<Map<string, WeeklyBeat[]>> {
  if (season === null) return new Map();
  try {
    // As published: a projection is graded against itself, as the beat rate beside it is.
    const read = await loadProjections(db, playerIds, season, 1, undefined, source);
    const rows = read.map(({ playerId, week, team, ...row }) => ({
      id: `${playerId}-${week}`,
      playerId,
      week,
      team: team ?? null,
      points: row[PROJECTED[scoring]],
    }));
    const wanted = new Set(playerIds);
    const played = games.flatMap((game) =>
      wanted.has(game.playerId) && game.week !== undefined
        ? [{ playerId: game.playerId, week: game.week, gp: game.gp, points: game.points ?? null }]
        : [],
    );
    return weeklyBeats(rows, [...played, ...(await missedGames(db, season, liveWeek, source, rows, played))]);
  } catch (error) {
    console.error("mock draft weekly line left out", error);
    return new Map();
  }
}

/** The settled weeks these players were projected for and missed, by the rule in settled-weeks.ts. */
async function missedGames(
  db: Client,
  season: number,
  liveWeek: number | null,
  source: string,
  projected: readonly { id: string; playerId: string; week: number; team: string | null; points: number | null }[],
  played: readonly { playerId: string; week: number; gp: number }[],
) {
  // Backfilled seasons cannot say who missed a week.
  if (season < RULED_OUT_FROM_SEASON) return [];
  const none = { halfPpr: null, std: null, idp123: null };
  const withoutStats = projectedWeeksWithoutStats(
    projected.map((row) => ({ ...row, ...none, ppr: row.points, season, source, out: false })),
    played.map((game) => ({ ...game, ...none, ppr: null, season })),
  );
  if (withoutStats.length === 0) return [];
  return missedWeekActuals(withoutStats, await loadSettledWeeks(db, season, liveWeek)).map(({ playerId, week }) => ({
    playerId,
    week,
    gp: 0,
    points: null,
  }));
}

/** Older than this and a "30 day change" would describe an earlier month. */
const TREND_MAX_AGE_MS = 3 * 86_400_000;

const UNREAD = "unread";

/**
 * A read that only adds to the player card. It is tried twice. When both fail the draft
 * starts without it, and the pool records that it was not read.
 */
async function orLeftOut<T>(what: string, read: () => Promise<T>): Promise<T | typeof UNREAD> {
  try {
    return await read().catch(read);
  } catch (error) {
    console.error(`mock draft ${what} left out`, error);
    return UNREAD;
  }
}

/**
 * Each player's 30 day change, from the nightly trend table in the pool's own value source.
 * The change, the 2 percent that counts as flat and the check that the 30 days are covered
 * are all that table's (calculate-trends.ts), so they match the rankings page. Null when the
 * table has nothing current for the format: no rows, or a nightly job that has stopped.
 */
async function loadTrends(db: Client, formatId: string): Promise<Map<string, ValueTrend> | null> {
  const rows = await fetchAllRows("mock draft value trends", (from, to) =>
    db
      .from("player_value_trends")
      .select("player_id, change_30d, trend_30d, show_trend_30d, updated_at")
      .eq("format_config_id", formatId)
      .eq("source", FFBEACON_SOURCE_SLUG)
      .order("id", { ascending: true })
      .range(from, to),
  );
  if (rows.length === 0) return null;
  const newest = rows.reduce((latest, row) => Math.max(latest, Date.parse(row.updated_at)), 0);
  if (Date.now() - newest > TREND_MAX_AGE_MS) {
    console.error(`mock draft value trends left out: newest row is from ${new Date(newest).toISOString()}`);
    return null;
  }
  return new Map(
    rows.flatMap((row): [string, ValueTrend][] => {
      if (!row.show_trend_30d || row.change_30d === null) return [];
      const change = Math.round(Number(row.change_30d));
      const flat = change === 0 || row.trend_30d === "stable";
      return [[row.player_id, flat ? { change, flat } : { change }]];
    }),
  );
}

/**
 * Where real startup drafts took each player, this season or the last, the newer one first
 * once it has enough drafts of him. The table's picks are already set to 12 teams.
 */
async function loadRealDrafts(db: Client, formatSlug: string): Promise<Map<string, RealDrafts>> {
  const rows = await fetchAllRows("mock draft real drafts", (from, to) =>
    db
      .from("draft_market_adp")
      .select("player_id, season, picks_sampled, earliest_pick, latest_pick, adp_median")
      .eq("format_slug", formatSlug)
      .eq("player_pool", "everyone")
      .gte("season", Number(currentNflSeason()) - 1)
      .gte("picks_sampled", REAL_DRAFTS_MIN)
      .order("season", { ascending: false })
      .order("player_id", { ascending: true })
      .range(from, to),
  );
  const out = new Map<string, RealDrafts>();
  for (const row of rows) {
    if (out.has(row.player_id)) continue;
    out.set(row.player_id, [
      row.picks_sampled,
      row.earliest_pick,
      row.latest_pick,
      Math.round(Number(row.adp_median)),
      row.season,
    ]);
  }
  return out;
}

async function loadNames(db: Client, playerIds: string[]): Promise<Map<string, PlayerName>> {
  const rows = await fetchAllRowsInChunks("mock draft names", playerIds, (chunk, from, to) =>
    db
      .from("players")
      .select("id, first_name, last_name")
      .in("id", chunk)
      .order("id", { ascending: true })
      .range(from, to),
  );
  return new Map(rows.map((r) => [r.id, { firstName: r.first_name, lastName: r.last_name }]));
}

function poolBoard(db: Client, formatSlug: string) {
  return loadRankedBoard(db, { formatSlug, rookieSeason: currentNflSeason() }).then((loaded) => {
    if (loaded.status !== "ok") throw new Error(`mock draft board not loaded: ${loaded.status}`);
    return loaded;
  });
}

function poolAdpSnapshot(db: Client, formatSlug: string) {
  return resolveAdpSnapshot(db, {
    keyCandidates: adpFormatKeyCandidates(formatSlug, "everyone"),
    targetDate: null,
    completedAtMs: null,
    draftStartAtMs: null,
  });
}

/** When the ADP of the players drafted first last moved. Null with no ADP. */
async function adpDateOf(
  db: Client,
  players: { sleeperId: string | null; adp?: number | null }[],
  snapshot: AdpSnapshot,
): Promise<AdpDate | null> {
  const watched = players
    .filter((p) => typeof p.adp === "number" && p.adp < 999 && p.sleeperId !== null)
    .sort((a, b) => (a.adp as number) - (b.adp as number))
    .slice(0, ADP_SAMPLE_SIZE)
    .map((p) => p.sleeperId as string);
  return snapshot.adpKey && snapshot.snapshotDate && watched.length > 0
    ? adpLastChanged(db, snapshot.adpKey, watched, snapshot.snapshotDate)
    : null;
}

function sleeperIdOf(externalIds: unknown): string | null {
  const id = (externalIds as { sleeper?: unknown } | null)?.sleeper;
  if (typeof id === "number") return String(id);
  return typeof id === "string" && id ? id : null;
}

/**
 * The Sleeper ids of a format's ranked players in board order, which is all the
 * date needs. Kickers and defenses are never among the first players by ADP.
 */
async function rankedSleeperIds(db: Client, formatSlug: string): Promise<(string | null)[]> {
  const format = await formatRow(db, formatSlug);
  const newest = await db
    .from("rankings")
    .select("season")
    .eq("format_config_id", format.id)
    .eq("source", FFBEACON_SOURCE_SLUG)
    .is("week", null)
    .order("season", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (newest.error) throw new Error(`mock draft ADP ranking season read failed: ${newest.error.message}`);
  if (!newest.data) return [];
  const season = newest.data.season;
  const rows = await fetchAllRows("mock draft ADP rankings", (from, to) =>
    db
      .from("rankings")
      .select("players!inner(position, external_ids)")
      .eq("format_config_id", format.id)
      .eq("source", FFBEACON_SOURCE_SLUG)
      .eq("season", season)
      .is("week", null)
      .order("overall_rank")
      .order("id", { ascending: true })
      .range(from, to),
  );
  return rows.flatMap((row) => {
    const player = row.players as unknown as { position: string; external_ids: unknown };
    const position = toDraftPosition(player.position);
    return position && position !== "K" && position !== "DEF" ? [sleeperIdOf(player.external_ids)] : [];
  });
}

/** Both answers move at most once a night. */
const ADP_DATE_TTL_MS = 60 * 60_000;

/** Formats that share an ADP market read its snapshot once. */
function sharedAdpSnapshot(db: Client, formatSlug: string): Promise<AdpSnapshot> {
  const keys = adpFormatKeyCandidates(formatSlug, "everyone").join(",");
  return memoTtl(`mock-draft-adp-snapshot:${MARKET_SOURCE}:${keys}`, ADP_DATE_TTL_MS, () =>
    poolAdpSnapshot(db, formatSlug),
  );
}

/**
 * The date a new room of this format would show for its ADP (YYYY-MM-DD), for
 * the setup page. Null when the format has no ADP. Throws on a failed read.
 * Pass a service role client and a format slug the app offers: it is a cache key.
 */
export function readPoolAdpDate(db: Client, formatSlug: string): Promise<AdpDate | null> {
  const key = `mock-draft-adp-date:${FFBEACON_SOURCE_SLUG}:${MARKET_SOURCE}:${formatSlug}`;
  return memoTtl(key, ADP_DATE_TTL_MS, async () => {
    const [ids, snapshot] = await Promise.all([rankedSleeperIds(db, formatSlug), sharedAdpSnapshot(db, formatSlug)]);
    const players = ids.map((sleeperId) => ({
      sleeperId,
      adp: sleeperId === null ? null : snapshot.adpBySleeperId[sleeperId],
    }));
    return adpDateOf(db, players, snapshot);
  });
}

/**
 * Every read starts as soon as what it needs is in. All of the promises are made
 * before the first await, and the one Promise.all at the end handles a failure.
 */
export async function loadPoolPlayers(db: Client, input: PoolInput): Promise<LoadedPlayers> {
  const format = formatRow(db, input.formatSlug);
  const scoring = format.then((row) => scoringKeyForType(row.scoring_type));
  const tePremiumBonus = format.then((row) => Number(row.te_premium_bonus ?? 0));
  const statsSeason = sharedClock(db).then(drafterStatsSeason);
  const board = poolBoard(db, input.formatSlug);
  const adp = poolAdpSnapshot(db, input.formatSlug);
  const players = Promise.all([board, adp]).then(([loaded, snapshot]) =>
    attachAdpToPlayers(draftablePlayers(loaded.players, input.lineup), snapshot.adpBySleeperId),
  );
  const playerIds = players.then((list) => list.map((p) => p.playerId));

  // The pool keeps one date and no flag, so with no change found it keeps none.
  const adpAsOf = Promise.all([players, adp]).then(async ([list, snapshot]) => {
    const found = await adpDateOf(db, list, snapshot);
    return found?.changed ? found.date : null;
  });
  const finishes = Promise.all([scoring, statsSeason]).then(([key, season]) => loadFinishes(db, key, season));
  // A tight end finish is ranked against every tight end, on the board or not.
  const gameIds = Promise.all([playerIds, tePremiumBonus]).then(async ([ids, bonus]) =>
    bonus > 0
      ? [...new Set([...ids, ...(await finishes).filter((f) => f.position === "TE").map((f) => f.playerId)])]
      : ids,
  );
  const games = Promise.all([gameIds, scoring, statsSeason]).then(([ids, key, season]) =>
    loadGames(db, ids, key, season),
  );
  const weekly = Promise.all([players, scoring, statsSeason, sharedClock(db), games]).then(
    ([list, key, season, clock, gameRows]) =>
      loadWeekly(db, {
        playerIds: list
          .filter((p) => !p.isRookie)
          .sort((a, b) => a.overallRank - b.overallRank)
          .slice(0, WEEKLY_PLAYERS)
          .map((p) => p.playerId),
        scoring: key,
        source: input.projectionSource,
        season,
        liveWeek: season === clock.season ? clock.currentWeek : null,
        games: gameRows,
      }),
  );

  const trends = format.then((row) => orLeftOut("value trends", () => loadTrends(db, row.id)));
  const realDrafts = orLeftOut("real draft range", () => loadRealDrafts(db, input.formatSlug));

  const [list, names, production, finishRows, gameRows, accuracy, season, bonus, asOf, weeklyRows, trendRows, realRows] = await Promise.all([
    players,
    playerIds.then((ids) => loadNames(db, ids)),
    loadProduction(db, input.formatSlug, input.projectionSource),
    finishes,
    games,
    Promise.all([playerIds, scoring]).then(([ids, key]) => loadAccuracy(db, ids, key, input.projectionSource)),
    statsSeason,
    tePremiumBonus,
    adpAsOf,
    weekly,
    trends,
    realDrafts,
  ]);

  return {
    players: buildPlayerEntries({
      board: list,
      names,
      production,
      finishes: finishRows,
      games: gameRows,
      accuracy,
      weekly: weeklyRows,
      trends: trendRows === UNREAD ? undefined : trendRows,
      trendsUnread: trendRows === UNREAD,
      realDrafts: realRows === UNREAD ? undefined : realRows,
      realDraftsUnread: realRows === UNREAD,
      statsSeason: season,
      tePremiumBonus: bonus,
    }),
    adpAsOf: asOf,
  };
}

/** FF Beacon pick values for one class, newest capture only. */
async function loadRookieBuckets(db: Client, formatId: string, classYear: number): Promise<RookieBucketValue[]> {
  const newest = await db
    .from("draft_pick_values")
    .select("captured_at")
    .eq("format_config_id", formatId)
    .eq("source", FFBEACON_SOURCE_SLUG)
    .eq("season", classYear)
    .order("captured_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (newest.error) throw new Error(`mock draft pick value capture read failed: ${newest.error.message}`);
  if (!newest.data) return [];
  const capturedAt = newest.data.captured_at;
  const rows = await fetchAllRows("mock draft pick values", (from, to) =>
    db
      .from("draft_pick_values")
      .select("round, pick_position, value")
      .eq("format_config_id", formatId)
      .eq("source", FFBEACON_SOURCE_SLUG)
      .eq("season", classYear)
      .eq("captured_at", capturedAt)
      .order("id", { ascending: true })
      .range(from, to),
  );
  return rows.flatMap((row) => {
    const bucket = row.pick_position;
    if (bucket !== "early" && bucket !== "mid" && bucket !== "late") return [];
    return [{ round: row.round, bucket, value: Number(row.value) }];
  });
}

export async function loadPoolRookiePicks(db: Client, input: PoolInput): Promise<RookiePickEntry[]> {
  const format = await formatRow(db, input.formatSlug);
  const buckets = await loadRookieBuckets(db, format.id, input.rookieClassYear);
  return buildRookiePickEntries(
    input.rookieClassYear,
    input.teams,
    input.rookieRounds,
    estimateRookiePickValues(buckets, input.teams, input.rookieRounds),
  );
}

/** Pass a service role client. */
export function createPoolLoaders(db: Client): KindLoaders {
  return {
    async loadFormatRows() {
      const { data, error } = await db
        .from("format_configs")
        .select(
          "slug, display_name, league_type, scoring_type, is_active, is_superflex, te_premium_bonus, display_order",
        )
        .order("display_order", { ascending: true });
      if (error) throw new Error(`mock draft formats read failed: ${error.message}`);
      return (data ?? []).map((row) => ({
        slug: row.slug,
        displayName: row.display_name,
        leagueType: row.league_type,
        scoringType: row.scoring_type,
        isActive: row.is_active,
        isSuperflex: Boolean(row.is_superflex),
        tePremiumBonus: Number(row.te_premium_bonus ?? 0),
        displayOrder: row.display_order,
      }));
    },
    async loadSupportedFormatSlugs() {
      const { data, error } = await db
        .from("source_registry")
        .select("supported_format_slugs")
        .eq("slug", FFBEACON_SOURCE_SLUG)
        .maybeSingle();
      if (error) throw new Error(`mock draft source read failed: ${error.message}`);
      if (!data) throw new Error("mock draft: the FF Beacon source row is missing");
      return data.supported_format_slugs;
    },
    loadPlayers: (input) => loadPoolPlayers(db, input),
    loadRookiePicks: (input) => loadPoolRookiePicks(db, input),
  };
}
