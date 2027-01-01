/**
 * The rules for past seasons' injury reports (mock draft plan 12.16 and 21.3).
 * Pure: no network, no database, no clock. Owns what a reserve list code means,
 * which weeks count as unavailable through injury, how the two files join into
 * one row per player and week, and how a file's player maps to ours.
 *
 * Two files are needed. The injury report mostly leaves out players who are on a
 * reserve list, and the weekly roster does not say who was ruled out.
 *
 * A week is missed through injury when the player was on an injury reserve list,
 * was listed Out, or was listed Questionable or Doubtful and then made inactive
 * on game day (roster status INA). A report that gives only personal or other
 * non-injury reasons never counts. The build drops any week the player played.
 *
 * The publisher gives no key to the numbered codes. Each meaning below was read
 * from the players who carry it in 2024 and 2025, and is listed with its
 * evidence in docs/mock-draft/reports/MD-T104-build.md. A code not listed is
 * "other_reserve" and never counts as an injury.
 */

/** The seasons read from injury reports. Our own weekly statuses are real from 2026. */
export const REPORT_SEASONS: readonly number[] = [2024, 2025];

/**
 * The stored rows' flag for a load that finished. The backfill sets it on one row
 * per season after its last write, and the build refuses reports without it.
 */
export const LOAD_COMPLETE_COLUMN = "metadata->load->>complete";

export type RosterStatus =
  | "injured_reserve"
  | "physically_unable_to_perform"
  | "non_football_injury"
  | "designated_to_return"
  | "non_football_illness"
  | "non_football_illness_designated_to_return"
  | "suspended"
  | "suspended_by_club"
  | "did_not_report"
  | "left_team"
  | "retired"
  | "other_reserve";

const RESERVE_CODES: Readonly<Record<string, RosterStatus>> = {
  // The week a player goes on injured reserve, before the code becomes R01.
  A01: "injured_reserve",
  R01: "injured_reserve",
  R02: "retired",
  R03: "did_not_report",
  R04: "physically_unable_to_perform",
  R05: "non_football_injury",
  R06: "left_team",
  R27: "non_football_illness",
  R33: "suspended_by_club",
  R40: "suspended",
  R47: "non_football_illness_designated_to_return",
  R48: "designated_to_return",
  R49: "non_football_illness_designated_to_return",
};

const INJURY_RESERVE: ReadonlySet<RosterStatus> = new Set([
  "injured_reserve",
  "physically_unable_to_perform",
  "non_football_injury",
  "designated_to_return",
]);

const REPORT_STATUSES: ReadonlySet<string> = new Set(["Out", "Doubtful", "Questionable"]);

const NOT_INJURY = /^(not injury related|personal)/i;

export type FileRow = Record<string, string>;

/**
 * The reserve list a player was on that week, or null. Only a RES status is a
 * reserve list: a released or activated player keeps the old code for a week
 * (CUT with R01, ACT with R48).
 */
export function rosterStatusOf(row: FileRow | null | undefined): RosterStatus | null {
  if (row?.status !== "RES") return null;
  return RESERVE_CODES[row.status_description_abbr] ?? "other_reserve";
}

export function reportStatusOf(row: FileRow | null | undefined): string | null {
  return row && REPORT_STATUSES.has(row.report_status) ? row.report_status : null;
}

/** True unless every reason given is a personal matter, rest or similar. */
function hasInjuryReason(row: FileRow | null | undefined): boolean {
  const reasons = [row?.report_primary_injury, row?.report_secondary_injury].filter(
    (reason): reason is string => Boolean(reason?.trim()),
  );
  return reasons.length === 0 || reasons.some((reason) => !NOT_INJURY.test(reason.trim()));
}

/** A suspended or retired player listed Out is still away for the other reason. */
export function isMissedThroughInjury(
  report: FileRow | null | undefined,
  roster: FileRow | null | undefined,
): boolean {
  const reserve = rosterStatusOf(roster);
  if (reserve && INJURY_RESERVE.has(reserve)) return true;
  if (reserve === "suspended" || reserve === "suspended_by_club" || reserve === "retired") return false;
  const status = reportStatusOf(report);
  if (!status || !hasInjuryReason(report)) return false;
  return status === "Out" || roster?.status === "INA";
}

/** One player's week in the files' own ids. */
export interface ReportWeek {
  gsisId: string;
  sleeperId: string | null;
  name: string;
  birthDate: string | null;
  position: string;
  week: number;
  reportStatus: string | null;
  rosterStatus: RosterStatus | null;
  missedThroughInjury: boolean;
  metadata: { injury_report?: FileRow; weekly_roster?: FileRow };
}

function isRegular(row: FileRow): boolean {
  return row.game_type === "REG" && Boolean(row.gsis_id);
}

/**
 * One entry per player and regular season week with an injury report entry or a
 * reserve list spell. A report corrected on game day appears twice in the file,
 * and the later correction is kept.
 */
export function joinWeeks(reports: readonly FileRow[], rosters: readonly FileRow[]): ReportWeek[] {
  const key = (row: FileRow) => `${row.gsis_id}:${Number(row.week)}`;
  const reportByKey = new Map<string, FileRow>();
  for (const row of reports) {
    if (!isRegular(row)) continue;
    const held = reportByKey.get(key(row));
    if (!held || (row.date_modified ?? "") > (held.date_modified ?? "")) reportByKey.set(key(row), row);
  }
  const rosterByKey = new Map<string, FileRow>();
  for (const row of rosters) if (isRegular(row)) rosterByKey.set(key(row), row);

  const keys = new Set(reportByKey.keys());
  for (const [k, row] of rosterByKey) if (row.status === "RES") keys.add(k);

  return [...keys].sort().map((k) => {
    const report = reportByKey.get(k);
    const roster = rosterByKey.get(k);
    const either = (roster ?? report)!;
    return {
      gsisId: either.gsis_id,
      sleeperId: roster?.sleeper_id || null,
      name: either.full_name,
      birthDate: roster?.birth_date || null,
      position: either.position,
      week: Number(either.week),
      reportStatus: reportStatusOf(report),
      rosterStatus: rosterStatusOf(roster),
      missedThroughInjury: isMissedThroughInjury(report, roster),
      metadata: {
        ...(report ? { injury_report: report } : {}),
        ...(roster ? { weekly_roster: roster } : {}),
      },
    };
  });
}

export interface Person {
  name: string;
  birthDate: string | null;
}

export interface PlayerLinks {
  /** League id to players.id, from the player history table. */
  history: ReadonlyMap<string, string>;
  /** Sleeper id to players.id. */
  sleeper: ReadonlyMap<string, string>;
  /** League id to players.id, from the stored Sleeper player object. */
  metadata: ReadonlyMap<string, string>;
  /** Our players by players.id, to check a link against. */
  people: ReadonlyMap<string, Person>;
}

const NAME_SUFFIXES: ReadonlySet<string> = new Set(["jr", "sr", "ii", "iii", "iv"]);

function nameParts(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/[^a-z\s-]/g, "")
    .split(/[\s-]+/)
    .filter((part) => part.length > 1 && !NAME_SUFFIXES.has(part));
}

/** Same birth date, or a name in common. Guards against a wrong id in the files. */
function isSamePerson(a: Person, b: Person | undefined): boolean {
  if (!b) return false;
  if (a.birthDate && a.birthDate === b.birthDate) return true;
  const parts = new Set(nameParts(b.name));
  return nameParts(a.name).some((part) => parts.has(part));
}

/**
 * Our id for a file's player: player history first, then the ids we hold
 * ourselves. A link to someone with another name and birth date is passed over.
 */
export function playerIdFor(
  who: Person & { gsisId: string; sleeperId: string | null },
  links: PlayerLinks,
): string | null {
  const candidates = [
    links.history.get(who.gsisId),
    who.sleeperId ? links.sleeper.get(who.sleeperId) : undefined,
    links.metadata.get(who.gsisId),
  ];
  return candidates.find((id) => id && isSamePerson(who, links.people.get(id))) ?? null;
}
