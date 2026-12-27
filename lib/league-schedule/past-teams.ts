/**
 * The team each player was on, and who it played, in a week already played.
 *
 * The profile game log's rule, run through its own code
 * (lib/player-profile/game-log.ts and team-weeks.ts): a week with a stat row
 * keeps that row's team and opponent, and any other week takes the team he was
 * on that week, so a bye row left over from an old team is dropped. Two batched
 * reads, on past weeks only.
 */

import { buildPendingWeeks } from "@/lib/player-profile/game-log";
import { loadProjections, type ProjectionRow } from "@/lib/power-pulse/load";
import { MIN_COMPLETE_SLATE_TEAMS } from "@/lib/nfl-opponent";
import { kickoffKey, type SeasonSchedule } from "@/lib/season-schedule";

const LAST_WEEK = 18;
const PAGE = 1000;
const CHUNK = 150;

/** Both null when nothing on record says where he was that week. */
export type PastWeek = { team: string | null; opponent: string | null };

export type PastWeeks = {
  /** One entry per player asked about, by player id. */
  weeks: Map<string, PastWeek>;
  /** A read failed: every entry is unknown, and the result is not to be kept. */
  failed: boolean;
};

type StatRow = { week: number; team: string | null; opponent: string | null };
type ByTeam = ReadonlyMap<string, { opponent: string; isHome: boolean }>;

/** The season as the game log reads it, from the games already in hand. */
function seasonSchedule(
  week: number,
  byTeam: ByTeam,
  seasonGames: ReadonlyMap<string, boolean> | null,
): SeasonSchedule {
  const teams = new Map<number, string[]>();
  for (const key of seasonGames?.keys() ?? []) {
    const [w, team] = key.split("|");
    const list = teams.get(Number(w));
    if (list) list.push(team);
    else teams.set(Number(w), [team]);
  }
  if (byTeam.size >= MIN_COMPLETE_SLATE_TEAMS) teams.set(week, [...byTeam.keys()]);

  const schedule: SeasonSchedule = { kickoffs: {}, weeksCovered: [], opponents: {} };
  for (const [w, list] of teams) {
    if (list.length < MIN_COMPLETE_SLATE_TEAMS) continue;
    schedule.weeksCovered.push(w);
    // Only that the team plays is read here, not when.
    for (const team of list) schedule.kickoffs[kickoffKey(w, team)!] = "scheduled";
  }
  for (const [team, game] of byTeam) schedule.opponents![kickoffKey(week, team)!] = game.opponent;
  return schedule;
}

async function loadStatRows(
  admin: Parameters<typeof loadProjections>[0],
  playerIds: string[],
  season: number,
): Promise<Map<string, StatRow[]>> {
  const out = new Map<string, StatRow[]>();
  for (let i = 0; i < playerIds.length; i += CHUNK) {
    const chunk = playerIds.slice(i, i + CHUNK);
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await admin
        .from("player_stats")
        .select("player_id, week, opponent, team:metadata->>team")
        .eq("season", season)
        .eq("season_type", "regular")
        .in("player_id", chunk)
        .order("id")
        .range(from, from + PAGE - 1);
      if (error || !data) throw new Error(`past weeks: stat read failed: ${error?.message}`);
      for (const row of data as unknown as Array<StatRow & { player_id: string }>) {
        const list = out.get(row.player_id) ?? [];
        list.push({ week: Number(row.week), team: row.team, opponent: row.opponent });
        out.set(row.player_id, list);
      }
      if (data.length < PAGE) break;
    }
  }
  return out;
}

export async function loadPastWeeks(
  admin: Parameters<typeof loadProjections>[0],
  params: {
    players: Iterable<{ playerId: string; team: string | null }>;
    season: number;
    week: number;
    /** A finished season, where today's team says nothing. */
    seasonOver: boolean;
    source: string;
    /** That week's stored games. */
    byTeam: ByTeam;
    /** The season schedule, keyed `${week}|${TEAM}`. Null when unread. */
    seasonGames: ReadonlyMap<string, boolean> | null;
  },
): Promise<PastWeeks> {
  const { season, week, seasonOver, source, byTeam, seasonGames } = params;
  const players = [...params.players];
  const weeks = new Map<string, PastWeek>(
    players.map((p) => [p.playerId, { team: null, opponent: null }]),
  );
  if (players.length === 0) return { weeks, failed: false };
  const ids = players.map((p) => p.playerId);

  let rows: ProjectionRow[];
  let stats: Map<string, StatRow[]>;
  try {
    [rows, stats] = await Promise.all([
      loadProjections(admin, ids, season, 1, LAST_WEEK, source),
      loadStatRows(admin, ids, season),
    ]);
  } catch (error) {
    console.error("[past-weeks] read failed", error);
    return { weeks, failed: true };
  }
  const projections = new Map<string, ProjectionRow[]>();
  for (const row of rows) {
    const list = projections.get(row.playerId);
    if (list) list.push(row);
    else projections.set(row.playerId, [row]);
  }

  const schedule = seasonSchedule(week, byTeam, seasonGames);
  for (const player of players) {
    const statRows = stats.get(player.playerId) ?? [];
    const played = statRows.find((r) => r.week === week);
    // With the week's own stat row left out, the game log's code names the
    // team for a week with no stats; with it, the row speaks for itself.
    const pending = buildPendingWeeks({
      statRows: statRows.filter((r) => r.week !== week),
      projectionWeeks: (projections.get(player.playerId) ?? []).map((r) => ({
        week: r.week,
        team: r.team ?? null,
        opponent: r.opponent,
      })),
      schedule,
      currentTeam: seasonOver ? null : player.team,
    }).find((r) => r.week === week);

    if (played) {
      weeks.set(player.playerId, {
        team: played.team ?? pending?.team ?? null,
        opponent: played.opponent,
      });
    } else if (pending) {
      weeks.set(player.playerId, { team: pending.team, opponent: pending.opponent });
    }
  }
  return { weeks, failed: false };
}
