/**
 * The projections a finished mock draft is ranked with.
 *
 * Owns choosing the season and the weeks, and getting the board from the On The
 * Clock cache, which is shared by every draft that scores the same way. The engine
 * is the one the room's pool was built with, never chosen again. The weeks are the
 * ones On The Clock averages, counted from the week the draft finished, so a late
 * retry covers the same weeks: from that week to the end of the fantasy regular
 * season. After that a dynasty draft is about next season, so there are no
 * projections until next season's are out.
 *
 * Null means there are none. A read that breaks throws, so the two never mix.
 */

import "server-only";
import { scoringSettingsForFormat } from "@/lib/league-scoring";
import { liveWeekFromKickoffs, readLastKickoffByWeek } from "@/lib/nfl-week";
import { getProjectionBoard, type ProjectionBoard } from "@/lib/on-the-clock/projection-board";
import { regularSeasonThroughWeek } from "@/lib/on-the-clock/pulse-service";
import { readPowerPulseSettingsForEdit } from "@/lib/power-pulse/settings";
import { resolveSeasonClockStrict } from "@/lib/start-sit/clock";
import type { ProjectionWindow } from "../draft-results";
import type { FormatChoice } from "../types";
import type { AdminClient } from "./results";

export interface RoomProjections {
  board: ProjectionBoard | null;
  throughWeek: number;
  display: { min: number; max: number; sharpness: number };
  /** Null with no board. */
  projectionWindow: ProjectionWindow | null;
}

export async function loadRoomProjections(
  admin: AdminClient,
  format: Pick<FormatChoice, "scoringType" | "tePremiumBonus">,
  { source, finishedAt }: { source: string; finishedAt: string | null },
): Promise<RoomProjections> {
  const finished = Date.parse(finishedAt ?? "");
  if (Number.isNaN(finished)) throw new Error("mock draft has no finish time");
  const throughWeek = regularSeasonThroughWeek(null);
  const [clock, read] = await Promise.all([resolveSeasonClockStrict(admin), readPowerPulseSettingsForEdit(admin)]);
  // Not loadPowerPulseSettings: it answers with the defaults when the read fails.
  if (!read.ok || read.invalid) throw new Error("mock draft projection settings read failed");
  const { settings } = read;
  const { season } = clock;
  const none = { board: null, throughWeek, display: settings.display, projectionWindow: null };
  if (season === null) return none;

  // With no kickoff calendar, the clock's own week is the best there is.
  const fromWeek = liveWeekFromKickoffs(await readLastKickoffByWeek(admin, season), finished) ?? clock.currentWeek;
  if (fromWeek > throughWeek) return none;
  const board = await getProjectionBoard(admin, {
    scoringSettings: scoringSettingsForFormat({
      scoring_type: format.scoringType,
      te_premium_bonus: format.tePremiumBonus,
    }),
    season,
    fromWeek,
    settings,
    source,
  });
  // The cache row is not keyed on the source, and a failed fingerprint read can
  // match a row the other engine wrote.
  if (board.projectionSource !== source) throw new Error("mock draft projections are from another source");
  return { board, throughWeek, display: settings.display, projectionWindow: { season, fromWeek, throughWeek } };
}
