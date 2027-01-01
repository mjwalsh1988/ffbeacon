/**
 * What the player card adds to a pool entry (plan section 12.11, MD-T065).
 *
 * Owns the last three seasons, the number of weeks behind the beat rate, his season
 * number and his profile slug. The seasons end at the one the frozen pool describes,
 * and use the pool's own arithmetic (seasonLines), so the card and the list agree. The
 * weeks are the ones frozen in the pool beside the beat rate.
 *
 * Read only for a player in the room's pool, so only while a draft is on.
 */

import "server-only";
import type { PlayerCardData, PlayerCardSeason } from "@/components/mock-draft/player-card";
import { memoTtl } from "@/lib/memo-ttl";
import { currentNflSeason } from "@/lib/nfl-season";
import { scoringKeyForType, type ScoringKey } from "@/lib/player-profile";
import { fetchAllRows, fetchAllRowsInChunks } from "@/lib/supabase/fetch-all";
import { seasonLines, type FinishRow } from "../pool-build";
import { parseEntryId, type FormatChoice, type PlayerEntry } from "../types";
import { openRoom, refuseUnless, type RoomCaller } from "./access";
import { claimSlot } from "./limits";
import { attempt, ok, refuse, type AdminClient, type RoomResult } from "./results";
import { readFrozenPool } from "./room-pool";
import { readRoomFormat } from "./rows";

const SEASONS = 3;
/** The figures change with the nightly jobs. */
const CARD_TTL_MS = 10 * 60_000;
const TIGHT_ENDS_TTL_MS = 60 * 60_000;

const oneDecimal = (value: number) => Number(value.toFixed(1));

const FINISH_COLUMNS = "player_id, season, position, finish, total_points";

function toFinish(row: {
  player_id: string;
  season: number;
  position: string;
  finish: number;
  total_points: number;
}): FinishRow {
  return {
    playerId: row.player_id,
    season: Number(row.season),
    position: row.position,
    finish: Number(row.finish),
    totalPoints: Number(row.total_points),
  };
}

/**
 * Every tight end's season with the premium per catch, ranked again among
 * themselves. The same for every player and room, so it is kept.
 */
function tightEndLines(admin: AdminClient, scoring: ScoringKey, season: number, bonus: number) {
  return memoTtl(`mock-draft-te-lines:${scoring}:${season}:${bonus}`, TIGHT_ENDS_TTL_MS, async () => {
    const finishes = await fetchAllRows("mock draft card tight ends", (from, to) =>
      admin
        .from("player_positional_finishes")
        .select(FINISH_COLUMNS)
        .eq("scoring", scoring)
        .eq("season", season)
        .eq("position", "TE")
        .order("player_id", { ascending: true })
        .range(from, to),
    );
    const games = await fetchAllRowsInChunks(
      "mock draft card catches",
      finishes.map((row) => row.player_id),
      (chunk, from, to) =>
        admin
          .from("player_stats")
          .select("player_id, season, gp, rec")
          .in("player_id", chunk)
          .eq("season", season)
          .eq("season_type", "regular")
          .gt("gp", 0)
          .order("id", { ascending: true })
          .range(from, to),
      50,
    );
    const catches = games.flatMap((row) =>
      row.player_id
        ? [{ playerId: row.player_id, season: Number(row.season), gp: Number(row.gp), rec: Number(row.rec ?? 0) }]
        : [],
    );
    return seasonLines(finishes.map(toFinish), catches, bonus);
  });
}

async function readPastSeasons(
  admin: AdminClient,
  { playerId, position }: PlayerEntry,
  format: FormatChoice,
  newest: number,
  firstSeason: number | null,
): Promise<PlayerCardSeason[]> {
  const scoring = scoringKeyForType(format.scoringType);
  const bonus = format.tePremiumBonus;
  const years = Array.from({ length: SEASONS }, (_, i) => newest - i);
  // Three seasons of one player, far under the row cap.
  const [finishes, stats] = await Promise.all([
    admin
      .from("player_positional_finishes")
      .select(FINISH_COLUMNS)
      .eq("player_id", playerId)
      .eq("scoring", scoring)
      .in("season", years)
      .order("season", { ascending: false }),
    admin
      .from("player_stats")
      .select("season, gp, rec, pts_ppr, pts_half_ppr, pts_std")
      .eq("player_id", playerId)
      .eq("season_type", "regular")
      .in("season", years)
      .gt("gp", 0)
      .order("id", { ascending: true }),
  ]);
  const error = finishes.error ?? stats.error;
  if (error) throw new Error(`mock draft past seasons read failed: ${error.message}`);
  const finishRows = (finishes.data ?? []).map(toFinish);

  const rows = await Promise.all(
    years.map(async (season): Promise<PlayerCardSeason[]> => {
      const played = (stats.data ?? []).filter((row) => Number(row.season) === season);
      const games = played.reduce((sum, row) => sum + Number(row.gp), 0);
      if (games === 0) {
        // Before his first season there is nothing to say.
        if (firstSeason === null || season < firstSeason) return [];
        return [{ season, games: 0, points: null, pointsPerGame: null, finish: null }];
      }
      const row = finishRows.find((finish) => finish.season === season);
      const lines =
        row && row.position === "TE" && bonus > 0
          ? await tightEndLines(admin, scoring, season, bonus)
          : seasonLines(row ? [row] : [], [], 0);
      const line = lines.get(`${playerId}|${season}`);
      // A played game with no points is stored as null, which is zero.
      const points =
        line?.totalPoints ??
        played.reduce(
          (sum, game) => sum + Number(game[scoring] ?? 0) + (position === "TE" ? bonus * Number(game.rec ?? 0) : 0),
          0,
        );
      return [
        {
          season,
          games,
          points: oneDecimal(points),
          pointsPerGame: oneDecimal(points / games),
          finish: line?.finish ?? null,
        },
      ];
    }),
  );
  return rows.flat();
}

async function loadCard(
  admin: AdminClient,
  entry: PlayerEntry,
  format: FormatChoice,
): Promise<Omit<PlayerCardData, "projectedWeeks">> {
  const { playerId } = entry;
  const player = await admin.from("players").select("slug, years_experience").eq("id", playerId).maybeSingle();
  if (player.error) throw new Error(`mock draft player read failed: ${player.error.message}`);
  const experience = player.data?.years_experience ?? null;
  const newest = entry.stats?.season ?? null;
  const firstSeason = experience === null ? null : Number(currentNflSeason()) - experience;
  return {
    slug: player.data?.slug ?? null,
    seasonNumber: experience === null ? null : experience + 1,
    pastSeasons:
      newest === null
        ? []
        : await readPastSeasons(admin, entry, format, newest, entry.isRookie ? null : firstSeason),
  };
}

export function readPlayerCard(
  caller: RoomCaller,
  code: unknown,
  playerId: unknown,
): Promise<RoomResult<PlayerCardData>> {
  return attempt("read player card", async () => {
    const wanted = parseEntryId(`p:${playerId}`);
    if (wanted?.kind !== "player") return refuse("invalid_input");
    const access = await openRoom(caller, code);
    if (!access.ok) return access;
    const { admin, room } = access.data;
    const refusal =
      refuseUnless(room, ["live", "paused"], {
        room_complete: "The draft is finished, so there is no player card.",
      }) ?? (await claimSlot("read", caller.userId));
    if (refusal) return refusal;

    const pool = await readFrozenPool(admin, room.id);
    // The draft may have ended since the room row was read.
    if (!pool) return refuse("failed");
    const entry = pool.entries.find(
      (e): e is PlayerEntry => e.kind === "player" && e.playerId === wanted.playerId,
    );
    if (!entry) return refuse("entry_not_in_room");
    const format = await readRoomFormat(admin, room);
    const key = [format.slug, entry.stats?.season ?? "none", entry.playerId].join(":");
    const card = await memoTtl(`mock-draft-player-card:${key}`, CARD_TTL_MS, () => loadCard(admin, entry, format));
    // Frozen with the beat rate, so the two always agree. It is the room's own, never the kept card's.
    return ok({ ...card, projectedWeeks: entry.stats?.gradedWeeks ?? null });
  });
}
