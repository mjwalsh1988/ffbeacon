/**
 * Starting a mock draft (plan sections 6.3, 9 and 12.15).
 *
 * Owns building the player pool once, adding injuries, and freezing the computer
 * drafter's weights and modes, after a last check that computer teams can fill the
 * lineup with those weights. The room's lease is held throughout, so two presses
 * cannot write two pools, and none is written after the draft has started. The
 * database function then shuffles the teams if asked and starts the clock. If the
 * lobby settings changed while the pool was being built, it is built once more.
 *
 * Call advanceRoom after an ok answer: pick 1 may belong to a computer team.
 */

import "server-only";
import type { Json } from "@/lib/database.types";
import { readPlayerInjuries } from "@/lib/injury-history/read";
import { addInjuries } from "../availability";
import { offeredCpuModes, RANDOM_CPU_PLAN, takeoverCpuMode } from "../cpu-modes";
import { resolveRoomCpu } from "../cpu-plans";
import { mergeCpuWeights } from "../cpu-weights";
import { getKind } from "../kinds";
import { totalPicks } from "../order";
import { createPoolLoaders, readShortInjuriesHeal, resolvePoolProjectionSource } from "../pool-loader";
import { lineupProblem } from "../settings";
import type { MockDraftSettings } from "../settings-rules";
import type { DraftKindSlug, PoolEntry, PoolSnapshot } from "../types";
import { actorName, openOwnRoom, refuseUnless, type RoomAccess, type RoomCaller } from "./access";
import { releaseLease, takeLease } from "./lease";
import { claimSlot } from "./limits";
import { attempt, callRoom, refuse, type AdminClient, type RoomChange, type RoomRefusal, type RoomResult } from "./results";
import { deletePool, savePool } from "./room-pool";
import { readRoomFormat, readRoomRow, readSeatRows, toSettings, type RoomRow, type SeatRow } from "./rows";

/** Longer than a pool ever takes to build. */
const START_LEASE_SECONDS = 120;

async function buildPool(admin: AdminClient, room: RoomRow, settings: MockDraftSettings): Promise<PoolSnapshot> {
  const kind = getKind(room.draft_kind);
  if (!kind) throw new Error(`mock draft kind not found: ${room.draft_kind}`);
  const { formatSlug, teams, rounds, lineup, rookiePicks, rookieRounds } = toSettings(room);
  const now = new Date();
  const snapshot = await kind.buildPool(
    {
      formatSlug,
      teams,
      lineup,
      rookiePicks,
      rookieRounds,
      // Only read when rookie picks are on, and the table needs it set then.
      rookieClassYear: room.rookie_class_year ?? 0,
      projectionSource: await resolvePoolProjectionSource(admin),
    },
    createPoolLoaders(admin),
    now,
  );
  if (snapshot.entries.length < totalPicks(teams, rounds)) {
    throw new Error(`mock draft pool is too small: ${snapshot.entries.length} entries`);
  }
  // Either read failing throws, so no room starts without injuries.
  const ids = snapshot.entries.flatMap((entry) => (entry.kind === "player" ? [entry.playerId] : []));
  const [injuries, shortHeal] = await Promise.all([
    readPlayerInjuries(admin, ids),
    readShortInjuriesHeal(admin, now, mergeCpuWeights(kind.cpuProfile, settings.cpuWeights).rules.lateSeasonWeek),
  ]);
  return { ...snapshot, entries: addInjuries(snapshot.entries, injuries, shortHeal) };
}

/**
 * The lineup was checked against the admin's numbers of the day the room was made. The
 * start freezes the numbers of now, and with those a computer team could be unable to
 * fill it, so it is checked again. The owner can change the lineup in the lobby.
 */
async function refuseLineup(admin: AdminClient, room: RoomRow, settings: MockDraftSettings): Promise<RoomRefusal | null> {
  const kind = getKind(room.draft_kind);
  if (!kind) throw new Error(`mock draft kind not found: ${room.draft_kind}`);
  const { isSuperflex } = await readRoomFormat(admin, room);
  const { lineup, rounds } = toSettings(room);
  const message = lineupProblem(lineup, rounds, isSuperflex, mergeCpuWeights(kind.cpuProfile, settings.cpuWeights));
  return message ? refuse("invalid_input", { message, errors: [{ field: "lineup", message }] }) : null;
}

/**
 * A team can hold a mode the room does not offer, after a change of format or when a
 * mode is taken out of the app. The lobby shows such a team as Random, so it starts as
 * one. Null when there is nothing more to do.
 */
async function dropUnofferedModes(
  access: RoomAccess,
  room: RoomRow,
  seats: readonly SeatRow[],
): Promise<RoomResult<RoomChange> | null> {
  const offered = offeredCpuModes(room.draft_kind as DraftKindSlug, room.format_slug).map((mode) => mode.slug);
  const lost = seats.filter(
    ({ member_id, cpu_plan }) =>
      member_id === null && cpu_plan !== null && cpu_plan !== RANDOM_CPU_PLAN && !offered.includes(cpu_plan),
  );
  for (const { seat } of lost) {
    const changed = await callRoom(access.admin, "mock_draft_edit_seat", {
      p_room_id: room.id,
      p_seat: seat,
      p_changes: { cpuPlan: RANDOM_CPU_PLAN },
      p_actor_id: access.userId,
      p_actor_name: await actorName(access),
    });
    // Someone sat down there in the meantime, so it has no mode to drop.
    if (!changed.ok && changed.code !== "seat_taken") return changed;
  }
  return null;
}

function startOptions(
  room: RoomRow,
  settings: MockDraftSettings,
  entries: readonly PoolEntry[],
  seats: readonly SeatRow[],
): NonNullable<Json> {
  const kind = getKind(room.draft_kind);
  if (!kind) throw new Error(`mock draft kind not found: ${room.draft_kind}`);
  // Dealt for the computer teams there are now, so the fewest and most a mode declares
  // hold. The function gives the first mode to the first random team in seat order
  // once the teams are shuffled, the second to the second and so on.
  const computers = seats
    .filter((seat) => seat.is_computer)
    .map(({ seat, cpu_plan }) => ({ seat, plan: cpu_plan ?? RANDOM_CPU_PLAN }))
    .sort((a, b) => a.seat - b.seat);
  const { weights, plans } = resolveRoomCpu({
    roomId: room.id,
    kind: kind.slug,
    formatSlug: room.format_slug,
    base: kind.cpuProfile,
    override: settings.cpuWeights,
    teams: computers,
  });
  const dealt = computers
    .filter(({ plan }) => plan === RANDOM_CPU_PLAN)
    .map(({ seat }, turn) => [turn + 1, plans.get(seat)!] as const);
  const computerPlans: Record<string, number> = {};
  for (const { plan } of computers) computerPlans[plan] = (computerPlans[plan] ?? 0) + 1;
  const options = {
    // The function reads takeoverMode for a team the computer takes over later.
    cpuWeights: { ...weights, takeoverMode: takeoverCpuMode(kind.slug).slug },
    cpuPlans: Object.fromEntries(dealt),
    // The function compares this with the seats, and answers settings_moved if they differ.
    computerPlans,
    ...(room.rookie_picks
      ? { rookiePickValues: entries.flatMap((e) => (e.kind === "rookie_pick" ? [e.estimatedValue] : [])) }
      : {}),
    // What the pool was built from. The function compares it with the room.
    poolFor: {
      formatSlug: room.format_slug,
      teams: room.teams,
      lineup: room.lineup,
      rookiePicks: room.rookie_picks,
      rookieRounds: room.rookie_rounds,
      rookieClassYear: room.rookie_class_year,
    },
  };
  return options as unknown as NonNullable<Json>;
}

async function buildAndStart(access: RoomAccess): Promise<RoomResult<RoomChange>> {
  const { admin, userId, settings } = access;
  // Read again: another request may have started or changed it before the lease was won.
  const room = await readRoomRow(admin, { id: access.room.id });
  if (!room || room.closed_at !== null) return refuse("room_closed");
  const refusal = refuseUnless(room, ["lobby"]);
  if (refusal) return refusal;
  const badLineup = await refuseLineup(admin, room, settings);
  if (badLineup) return badLineup;
  const snapshot = await buildPool(admin, room, settings);
  // The teams as they are now, which may not be how they were when the request came in.
  const failed = await dropUnofferedModes(access, room, await readSeatRows(admin, room.id));
  if (failed) return failed;
  await savePool(admin, room.id, snapshot);
  // Read now: seats can be taken or left while the pool is built.
  const seats = await readSeatRows(admin, room.id);
  const started = await callRoom(admin, "mock_draft_set_state", {
    p_room_id: room.id,
    p_action: "start",
    p_actor_id: userId,
    p_actor_name: await actorName(access),
    p_options: startOptions(room, settings, snapshot.entries, seats),
  });
  // Closed while the pool was being built: nothing else would remove it.
  if (!started.ok && started.code === "room_closed") await deletePool(admin, room.id);
  return started;
}

export function startRoom(caller: RoomCaller, code: unknown): Promise<RoomResult<RoomChange>> {
  return attempt("start room", async () => {
    const access = await openOwnRoom(caller, code);
    if (!access.ok) return access;
    const { admin, room } = access.data;
    const refusal = refuseUnless(room, ["lobby"]) ?? (await claimSlot("start", caller.userId));
    if (refusal) return refusal;

    const lease = await takeLease(admin, room.id, START_LEASE_SECONDS);
    if (!lease) return refuse("starting");
    try {
      const first = await buildAndStart(access.data);
      return !first.ok && first.code === "settings_moved" ? await buildAndStart(access.data) : first;
    } finally {
      await releaseLease(admin, room.id, lease);
    }
  });
}
