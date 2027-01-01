/**
 * Owns the two things a saved pick does not keep and the results page needs: the
 * player slug for the profile link and the Sleeper id for the photo.
 *
 * A failed read leaves both empty. Names are then plain text with no photo, which
 * says nothing false about the draft.
 */

import "server-only";
import type { PoolEntry, RoomPick } from "@/lib/mock-draft/types";
import { createAdminClient } from "@/lib/supabase/server";

const CHUNK = 200;

export interface ResultPlayers {
  playerSlugs: Record<string, string>;
  entries: PoolEntry[];
}

function sleeperIdOf(externalIds: unknown): string | null {
  const id = (externalIds as { sleeper?: unknown } | null | undefined)?.sleeper;
  return typeof id === "string" ? id : null;
}

export async function loadResultPlayers(picks: readonly RoomPick[]): Promise<ResultPlayers> {
  const made = picks.flatMap((pick) => (pick.kind === "player" ? [pick] : []));
  const admin = createAdminClient();
  const found = new Map<string, { slug: string; external_ids: unknown }>();
  for (let from = 0; from < made.length; from += CHUNK) {
    const ids = made.slice(from, from + CHUNK).map((pick) => pick.playerId);
    const { data, error } = await admin.from("players").select("id, slug, external_ids").in("id", ids);
    if (error) {
      console.error("[mock draft] players not read for results", error.message);
      return { playerSlugs: {}, entries: [] };
    }
    for (const row of data ?? []) found.set(row.id, row);
  }

  const playerSlugs: Record<string, string> = {};
  const entries = made.map((pick): PoolEntry => {
    const player = found.get(pick.playerId);
    if (player?.slug) playerSlugs[pick.playerId] = player.slug;
    // Only the photo is read from these. The rest says nothing, so nothing is shown.
    return {
      kind: "player",
      entryId: pick.entryId,
      playerId: pick.playerId,
      sleeperId: sleeperIdOf(player?.external_ids),
      name: pick.name,
      sortName: pick.name,
      position: pick.position,
      nflTeam: pick.nflTeam,
      ageDecimal: null,
      isRookie: false,
      value: pick.value,
      overallRank: pick.overallRank,
      positionRank: 0,
      tier: 0,
      adp: null,
      production: null,
      stats: null,
    };
  });
  return { playerSlugs, entries };
}
