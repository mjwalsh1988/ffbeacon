/**
 * Reading stored strength of schedule. Pure.
 *
 * Rows written before pp-13 hold 0 points and a shared 1st place rank for a
 * team with no game left, and finished seasons are never rescored, so every
 * read of `sos_points` goes through here.
 */

export type Sos = { points: number | null; rank: number | null };

/**
 * Whether a stored row's playoff object says the regular season is over. Rows
 * written before pp-13 can hold a schedule figure built from one bracket game.
 * A row with no playoff object (chopped, or older still) says nothing.
 */
export function regularSeasonOver(playoff: { phase?: string } | null | undefined): boolean {
  return Boolean(playoff?.phase) && playoff?.phase !== "regular";
}

export function readSos(points: unknown, rank: unknown, seasonOver = false): Sos {
  const value = toNumber(points);
  if (seasonOver || value === null || value <= 0) return { points: null, rank: null };
  return { points: value, rank: toNumber(rank) };
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** The stored driver sentence that the same zero wrote. */
const EMPTY_SOS_DETAIL = "Opponents average 0.0 points per week";

/** The two driver labels the engine writes about the games still to come. */
const SCHEDULE_DRIVER_LABELS = ["Easy remaining schedule", "Brutal remaining schedule"];

export function withoutEmptySosDrivers<T extends { label: string; detail: string }>(
  drivers: T[],
  seasonOver = false,
): T[] {
  return drivers.filter(
    (driver) =>
      !driver.detail.startsWith(EMPTY_SOS_DETAIL) &&
      !(seasonOver && SCHEDULE_DRIVER_LABELS.includes(driver.label)),
  );
}
