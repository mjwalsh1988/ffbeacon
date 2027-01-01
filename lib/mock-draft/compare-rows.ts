/**
 * The rows of the compare table: two or three players side by side (design spec 3, part 3
 * item 2).
 *
 * Owns which figures are compared, their words, and which cell is the best of a row. Every
 * figure comes from the frozen pool, and a missing one is said in words. A row that no
 * player in the pool could have (an older room, a format with no real drafts) is left out.
 * Pure and safe in the browser.
 */

import { nflTeamName } from "@/lib/nfl-teams";
import { INJURY_LEVEL_NAMES, currentInjuryText } from "./injury-words";
import { previewLineup } from "./lineup-preview";
import { REAL_DRAFTS_MIN, realDraftsShort, roomPicks, trendShort } from "./market-words";
import {
  NA,
  NOT_AVAILABLE,
  NO_MARKET_VALUE,
  adpStat,
  beatRateNote,
  beatRateStat,
  finishStat,
  pointsPerGameStat,
  statText,
  totalPointsStat,
} from "./stat-words";
import type { LineupSlots, PlayerEntry, RoomPick } from "./types";

export const MAX_COMPARE = 3;

export interface CompareCell {
  text: string;
  /** The reason behind an "N/A". */
  note?: string;
  /** True for the best figure of a row that has one. */
  best: boolean;
}

export interface CompareRow {
  key: string;
  label: string;
  cells: CompareCell[];
}

export interface CompareInput {
  entries: readonly PlayerEntry[];
  sourceName: string;
  /** The room's team count, which the real draft picks are set to. */
  teams: number;
  /** The reader's own team. Null for a watcher. */
  team: { lineup: LineupSlots; picks: readonly RoomPick[] } | null;
  /** "Drafted by Team 7, pick 18", or null while he is available. */
  draftedWords: (entryId: string) => string | null;
}

/** The index of every best figure. Nobody, when they are level or only one has a figure. */
function bestOf(figures: readonly (number | null | undefined)[]): Set<number> {
  const known = figures.filter((figure): figure is number => typeof figure === "number");
  const top = Math.max(...known);
  if (known.length < 2 || known.every((figure) => figure === top)) return new Set();
  return new Set(figures.flatMap((figure, index) => (figure === top ? [index] : [])));
}

function injuryText(entry: PlayerEntry): string {
  const { injury } = entry;
  if (injury === null || entry.injuryUnknown) return NOT_AVAILABLE;
  const level = injury?.level ? `${INJURY_LEVEL_NAMES[injury.level]}.` : "";
  const current = injury ? (currentInjuryText(injury) ?? "") : "";
  return [level, current].filter(Boolean).join(" ") || "None reported";
}

export function compareRows({ entries, sourceName, teams, team, draftedWords }: CompareInput): CompareRow[] {
  const rows: CompareRow[] = [];
  const add = (
    key: string,
    label: string,
    text: (entry: PlayerEntry) => string,
    /** Higher is better. */
    figure?: (entry: PlayerEntry) => number | null | undefined,
    note?: (entry: PlayerEntry) => string | null,
  ) => {
    const best = figure ? bestOf(entries.map(figure)) : new Set<number>();
    const cells = entries.map((entry, index) => {
      const why = note?.(entry);
      return { text: text(entry), best: best.has(index), ...(why ? { note: why } : {}) };
    });
    rows.push({ key, label, cells });
  };
  const season = entries[0]?.stats?.season ?? null;
  const samePosition = new Set(entries.map((entry) => entry.position)).size === 1;

  if (entries.some((entry) => draftedWords(entry.entryId) !== null)) {
    add("status", "Status", (entry) => draftedWords(entry.entryId) ?? "Available");
  }
  add("position", "Position", (entry) => `${entry.position}${entry.positionRank}`);
  add("team", "NFL team", (entry) => nflTeamName(entry.nflTeam) ?? entry.nflTeam ?? "Free agent");
  add(
    "value",
    `${sourceName} value`,
    (entry) => (entry.value === null ? NO_MARKET_VALUE : Math.round(entry.value).toLocaleString("en-US")),
    (entry) => entry.value,
  );
  if (entries.some((entry) => entry.trend30 !== undefined)) {
    add("trend", "30 day change", (entry) => trendShort(entry.trend30 ?? null));
  }
  add("adp", "ADP", (entry) => statText(adpStat(entry.adp)));
  if (entries.some((entry) => entry.realDrafts)) {
    add("drafts", "Real drafts", (entry) =>
      entry.realDrafts
        ? realDraftsShort(roomPicks(entry.realDrafts, teams))
        : `Fewer than ${REAL_DRAFTS_MIN} drafts`,
    );
  }
  add(
    "finish",
    season === null ? "Finish" : `${season} finish`,
    (entry) => statText(finishStat(entry.stats, entry.position)),
    // QB3 and WR5 are places in two different lists.
    samePosition ? (entry) => (entry.stats?.positionFinish == null ? null : -entry.stats.positionFinish) : undefined,
  );
  add(
    "ppg",
    "Points per game",
    (entry) => statText(pointsPerGameStat(entry.stats)),
    (entry) => entry.stats?.pointsPerGame,
  );
  add(
    "points",
    "Total points",
    (entry) => statText(totalPointsStat(entry.stats)),
    (entry) => entry.stats?.totalPoints,
  );
  add(
    "beat",
    "Beat rate",
    (entry) => (beatRateNote(entry.stats) ? NA : statText(beatRateStat(entry.stats))),
    (entry) => entry.stats?.beatRate,
    (entry) => beatRateNote(entry.stats),
  );
  add("age", "Age", (entry) => (entry.ageDecimal === null ? NOT_AVAILABLE : String(Math.floor(entry.ageDecimal))));
  add("injuries", "Injuries", injuryText);
  if (team) {
    add("lineup", "Your lineup", (entry) => {
      if (team.picks.some((pick) => pick.entryId === entry.entryId)) return "Already on your team";
      // The reader cannot have him, so there is no lineup to show him in.
      if (draftedWords(entry.entryId) !== null) return "Already drafted";
      return previewLineup(team.lineup, team.picks, entry).words;
    });
  }
  return rows;
}
