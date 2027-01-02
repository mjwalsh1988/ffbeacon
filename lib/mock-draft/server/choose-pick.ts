/**
 * What the computer takes for the team on the clock.
 *
 * Owns turning a room's frozen figures into one chooseCpuPick call. A computer team
 * drafts by its mode. A person who ran out of time gets the first player left in
 * their queue, then the best one left in the ranking they drafted from. A to Z is
 * not a ranking, and the room's own FF Beacon order is what the computer drafter
 * already uses, so both leave the choice to it.
 *
 * A ranking alone would happily take a sixth quarterback. So it skips a position the
 * team has enough of, leaves kickers, defenses and rookie picks to the computer
 * drafter, and hands over to it once the picks left are needed for the lineup.
 */

import "server-only";
import { memoTtl } from "@/lib/memo-ttl";
import { currentNflSeason } from "@/lib/nfl-season";
import { loadRankedBoard } from "@/lib/on-the-clock/board-loader";
import { tallyPositions } from "@/lib/on-the-clock/recommend";
import { chooseCpuPick, type CpuPick } from "../cpu";
import { takeoverCpuMode } from "../cpu-modes";
import { frozenCpuWeights, type RoomCpuWeights } from "../cpu-weights";
import { getKind } from "../kinds";
import { orderPool } from "../orderings";
import { countRookiePicks } from "../rookie-picks";
import { buildTeamRoster } from "../roster";
import { maxAtPosition } from "../settings";
import {
  parseEntryId,
  type FormatChoice,
  type OrderingSelection,
  type PoolEntry,
  type RoomPick,
} from "../types";
import { readView, type MemberView } from "./member-view";
import type { AdminClient } from "./results";
import { readRoomFormat, toSettings, type RoomRow, type SeatRow } from "./rows";

export interface TurnInput {
  room: RoomRow;
  /** The team on the clock. */
  seat: SeatRow;
  pickNo: number;
  picks: readonly RoomPick[];
  /** The whole frozen pool, in its stored order. */
  pool: readonly PoolEntry[];
}

interface Rules {
  format: FormatChoice;
  weights: RoomCpuWeights;
}

const RANKS_TTL_MS = 30 * 60_000;

/** FF Beacon ranks in another format, by player id. The slug was checked when it was saved. */
export function readFormatRanks(admin: AdminClient, formatSlug: string): Promise<Map<string, number>> {
  return memoTtl(`mock-draft-ranks:${formatSlug}`, RANKS_TTL_MS, async () => {
    const board = await loadRankedBoard(admin, { formatSlug, rookieSeason: currentNflSeason() });
    if (board.status !== "ok") throw new Error(`mock draft ranks not loaded: ${board.status}`);
    return new Map(board.players.map((player) => [player.playerId, player.overallRank]));
  });
}

/** Null when the computer drafter should choose by itself. */
function rankingOf(view: MemberView): OrderingSelection | null {
  if (view.orderId === "adp") return { id: "adp" };
  if (view.orderId === "values" && view.orderFormatSlug) return { id: "values", formatSlug: view.orderFormatSlug };
  if ((view.orderId === "my_board" || view.orderId === "staff_board") && view.imported) {
    // The copy is used, so the board itself may be gone.
    return { id: view.orderId, boardId: view.orderBoardId ?? "" };
  }
  return null;
}

async function rankedEntryIds(
  admin: AdminClient,
  view: MemberView,
  { room, seat, picks, pool }: TurnInput,
  { format, weights }: Rules,
): Promise<string[]> {
  const ranking = rankingOf(view);
  if (!ranking) return [];
  const { rounds, lineup, teams } = toSettings(room);
  const teamPicks = picks.filter((pick) => pick.seat === seat.seat);
  if (rounds - teamPicks.length <= buildTeamRoster(lineup, teamPicks).openStarterCount) return [];

  const have = tallyPositions(teamPicks.flatMap((pick) => (pick.kind === "player" ? [pick.position] : [])));
  const { rows } = orderPool(pool, ranking, {
    teams,
    takenEntryIds: new Set(picks.map((pick) => pick.entryId)),
    rookiePicksTaken: countRookiePicks(picks),
    board: view.imported,
    formatRanks:
      ranking.id === "values" && ranking.formatSlug ? await readFormatRanks(admin, ranking.formatSlug) : null,
  });
  return rows.flatMap(({ entry }) => {
    if (entry.kind !== "player" || entry.position === "K" || entry.position === "DEF") return [];
    return have[entry.position] < maxAtPosition(entry.position, rounds, format.isSuperflex, weights, lineup) ? [entry.entryId] : [];
  });
}

/** A person's queue, then their ranking. Empty for a computer team. */
async function wishList(admin: AdminClient, input: TurnInput, rules: Rules): Promise<string[]> {
  if (input.seat.member_id === null) return [];
  const view = await readView(admin, input.room.id, input.seat.member_id);
  if (!view) return [];
  const inPool = new Set(input.pool.map((entry) => entry.entryId));
  const taken = new Set(input.picks.flatMap((pick) => (pick.kind === "player" ? [pick.entryId] : [])));
  const queued = view.queue.filter((id) => inPool.has(id) && !taken.has(id));
  // A player still in the queue decides it, so the ranking is not needed.
  if (queued.some((id) => parseEntryId(id)?.kind === "player")) return queued;
  try {
    return [...queued, ...(await rankedEntryIds(admin, view, input, rules))];
  } catch (error) {
    // A ranking that cannot be read must not stop the draft.
    console.error("[mock draft] ranking not read for an automatic pick", error);
    return queued;
  }
}

/** Null when nothing is left that the team may take. */
export async function chooseForTurn(admin: AdminClient, input: TurnInput): Promise<CpuPick | null> {
  const { room, seat, pickNo, picks, pool } = input;
  const kind = getKind(room.draft_kind);
  if (!kind) throw new Error(`mock draft kind not found: ${room.draft_kind}`);
  const format = await readRoomFormat(admin, room);
  const weights = frozenCpuWeights(kind.cpuProfile, room.cpu_weights);
  return chooseCpuPick({
    roomId: room.id,
    kind: kind.slug,
    pickNo,
    seat: seat.seat,
    settings: toSettings(room),
    format,
    pool,
    picks,
    weights,
    plan: seat.resolved_cpu_plan ?? takeoverCpuMode(kind.slug).slug,
    queue: await wishList(admin, input, { format, weights }),
  });
}
