/**
 * The one grading system guard (owner rule, 2027-01-01): On The Clock and mock
 * drafts are graded by one function on one scale, and never show different grades
 * for the same inputs.
 *
 * IF THIS TEST JUST FAILED ON YOUR CHANGE:
 *   1. You want to grade a draft -> gradeDraft in lib/draft-grading/grade-draft.ts.
 *   2. You want a letter, or a grade to show -> letterFor and gradeText in
 *      lib/draft-grading/scale.ts. On a page, render
 *      components/draft-grading/grade-letter.tsx.
 *   3. You are reading a stored grade -> withCurrentLetter, same file.
 */

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { computeDraftResults } from "@/lib/mock-draft/draft-results";
import { LINEUP_SLOT_KEYS, type LineupSlots } from "@/lib/mock-draft/types";
import { buildSyntheticPool, simulateDraft, syntheticFormat } from "@/lib/mock-draft/test-fixtures";
import type { RankedPlayer } from "@/lib/on-the-clock/board-types";
import { DEFAULT_ON_THE_CLOCK_SETTINGS } from "@/lib/on-the-clock/default-settings";
import { computeDraftPulse } from "@/lib/on-the-clock/draft-pulse";
import type { PlayerProjection, ProjectionBoard } from "@/lib/on-the-clock/projection-board";
import { buildTeamRollups } from "@/lib/on-the-clock/rosters";
import type { ShapedPick } from "@/lib/on-the-clock/types";
import { gradeDraft } from "./grade-draft";
import { letterFor } from "./scale";

const ROOT = path.resolve(__dirname, "..", "..");
const SCALE = "lib/draft-grading/scale.ts";

/** Every source file but the tests, comments removed. */
const FILES = ["app", "components", "lib", "scripts"].flatMap((root) =>
  readdirSync(path.join(ROOT, root), { recursive: true, encoding: "utf8" })
    .filter((rel) => /\.(ts|tsx|js|mjs|cjs)$/.test(rel) && !/\.test\.tsx?$/.test(rel) && !rel.includes("node_modules"))
    .map((rel) => ({
      rel: `${root}/${rel.split(path.sep).join("/")}`,
      code: readFileSync(path.join(ROOT, root, rel), "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/(^|[^:])\/\/.*$/gm, "$1"),
    })),
);
const filesWhere = (test: (code: string) => boolean) =>
  FILES.filter(({ code }) => test(code)).map(({ rel }) => rel);

/** Letters only a grading scale would list, as "B-" or as "B minus". */
const SIGNED_LETTER = /["'`]([A-D])(\+|-| plus| minus)["'`]/g;
const signedLetters = (code: string) =>
  new Set([...code.matchAll(SIGNED_LETTER)].map(([, letter, sign]) => letter + (/[+p]/.test(sign) ? "+" : "-"))).size;

/** A comparison, then a bare letter: `if (s >= 80) return "A"` or `s >= 80 ? "A"`. */
const THRESHOLD_LETTER = /[<>]=?\s*[\w.]+\s*\)?\s*\{?\s*(return\b|\?)\s*["'`][ABCDF]["'`]/g;
/** A table with letter keys, { A: 90, B: 80 }, or with letter values, [90, "A"] or letter: "A". */
const LETTER_TABLE = [
  /\bA["']?\s*:\s*\d+\s*,\s*["']?B["']?\s*:\s*\d+/,
  /\b(letter|grade):\s*["'`][ABCDF]["'`][\s\S]{0,80}?\b(letter|grade):\s*["'`][ABCDF]["'`]/,
  /\[\s*\d+\s*,\s*["']A["']\s*\]\s*,\s*\[\s*\d+\s*,\s*["']B["']/,
];
const isPlainScale = (code: string) =>
  [...code.matchAll(THRESHOLD_LETTER)].length >= 2 || LETTER_TABLE.some((table) => table.test(code));
/**
 * A grade with its sign spelled out, which is never shown (plan 21.4 item 17): written
 * out as "B minus", swapped in by a replace, or put after a letter or grade value.
 */
const SPELLED_GRADE = [
  /["'`>][A-F] (plus|minus|PLUS|MINUS)(?=["'`,.:<]| so far)/,
  /\breplace(All)?\(.*,\s*["'`] ?(plus|minus|PLUS|MINUS)["'`]\s*\)/,
  /\b(letter|grade)(\.letter)?\s*(\}|\+\s*["'`]) (plus|minus|PLUS|MINUS)\b/,
];
const spellsGrade = (code: string) => SPELLED_GRADE.some((pattern) => pattern.test(code));

/** The stored mock draft results column, named in a column list, a filter or a write of "*". */
const namesResultsColumn = (code: string) =>
  code.includes("mock_draft_rooms") &&
  (/(["'`])(?:[^"'\`,]*,)*\s*results\s*(?:,[^"'`]*)?\1/.test(code) ||
    /from\(\s*["']mock_draft_rooms["']\s*\)\s*\.select\(\s*(["']\*["'])?\s*\)/.test(code));
/** A read or write of the saved On The Clock drafts, straight or through a join. */
const USES_SNAPSHOTS = /from\(\s*["'`]on_the_clock_draft_snapshots["'`]|\bon_the_clock_draft_snapshots\s*[!(]/;
const READS_LETTER = /\??\.letter\b|\[["']letter["']\]/;

describe("one grading system", () => {
  it("reads the source tree", () => {
    expect(FILES.length).toBeGreaterThan(1000);
    expect(FILES.map(({ rel }) => rel)).toContain(SCALE);
  });

  it("calls the scoring engine from one place only", () => {
    expect(filesWhere((code) => /(?<!function )\bcomputeDraftGrades\s*\(/.test(code))).toEqual([
      "lib/draft-grading/grade-draft.ts",
    ]);
    // Imported under another name it would get past the check above.
    expect(filesWhere((code) => /\bcomputeDraftGrades\b/.test(code)).sort()).toEqual([
      "lib/draft-grading/grade-draft.ts",
      "lib/on-the-clock/draft-grade.ts",
    ]);
  });

  it("grades every kind of draft with gradeDraft", () => {
    expect(filesWhere((code) => /(?<!function )\bgradeDraft\(/.test(code)).sort()).toEqual([
      "app/tools/on-the-clock/on-the-clock-client.tsx",
      "lib/mock-draft/draft-results.ts",
      "lib/on-the-clock/draft-snapshot.ts",
      "scripts/repair-draft-snapshot-grades.ts",
    ]);
  });

  it("maps a score to a letter, and shows a grade, in scale.ts alone", () => {
    for (const name of ["letterFor", "gradeText", "spokenGrade"]) {
      expect(filesWhere((code) => new RegExp(`(function|const|let) ${name}\\b`).test(code))).toEqual([SCALE]);
    }
    // Three signed letters is a scale. A stray one is not.
    expect(filesWhere((code) => signedLetters(code) >= 3)).toEqual([SCALE]);
    expect(filesWhere(spellsGrade)).toEqual([SCALE]);
    // The spoken form is for accessible names: the one component, and the pictures' alt text.
    expect(filesWhere((code) => /\bspokenGrade\b/.test(code)).sort()).toEqual([
      "components/draft-grading/grade-letter.tsx",
      "lib/draft-grading/scale.ts",
      "lib/mock-draft/draft-card.ts",
    ]);
    // A scale of plain letters, with no plus or minus to count.
    expect(filesWhere((code) => isPlainScale(code)).filter((rel) => rel !== SCALE)).toEqual([]);
  });

  it("catches the ways a second scale could be written", () => {
    for (const sample of [
      'if (s >= 80) return "A"; if (s >= 70) return "B"; return "F";',
      'const g = s >= 80 ? "A" : s >= 70 ? "B" : "F";',
      "const CUTS = { A: 90, B: 80, C: 48 };",
      'const CUTS = [{ letter: "A", from: 90 }, { letter: "B", from: 80 }];',
      'const CUTS = [[90, "A"], [80, "B"]];',
    ]) {
      expect(isPlainScale(sample), sample).toBe(true);
    }
    for (const sample of [
      'letter.replace(/-/, " minus")',
      "letter.replace('-', ' minus')",
      'letter.replace("+", " PLUS")',
      'const shown = "B minus";',
      "<p>C PLUS</p>",
      "`${grade.letter} minus`",
      'grade.letter + " plus"',
    ]) {
      expect(spellsGrade(sample), sample).toBe(true);
    }
    expect(spellsGrade('const word = diff >= 0 ? "plus" : "minus";')).toBe(false);
    expect(namesResultsColumn('from("mock_draft_rooms").select("id, results")')).toBe(true);
    expect(namesResultsColumn('from("mock_draft_rooms").select("*")')).toBe(true);
    expect(namesResultsColumn('from("mock_draft_rooms").select("id")')).toBe(false);
    expect(USES_SNAPSHOTS.test('.select("id, on_the_clock_draft_snapshots(grades)")')).toBe(true);
    expect(READS_LETTER.test("grade?.letter")).toBe(true);
  });

  it("reads a stored grade through the current scale in both features", () => {
    expect(filesWhere((code) => /(?<!function )\bwithCurrentLetter\)/.test(code)).sort()).toEqual([
      "lib/mock-draft/server/finish-room.ts",
      "lib/on-the-clock/draft-snapshot.ts",
    ]);
  });

  // The three lists below are every place a stored letter can come from or be shown.
  // A new file here must get its grades through withCurrentLetter before it is added.
  it("reads stored mock draft results in one place", () => {
    // cleanup.ts only asks which rooms have none.
    expect(filesWhere(namesResultsColumn).sort()).toEqual([
      "lib/mock-draft/server/cleanup.ts",
      "lib/mock-draft/server/finish-room.ts",
    ]);
  });

  it("reads saved On The Clock drafts only where the letter is safe", () => {
    expect(filesWhere((code) => USES_SNAPSHOTS.test(code)).sort()).toEqual([
      "app/admin/on-the-clock/draft-snapshots-panel.tsx", // No grades.
      "app/api/on-the-clock/draft/snapshot/route.ts", // The id only.
      "lib/manager-pulse/load.ts", // The score only.
      "lib/on-the-clock/draft-snapshot.ts", // withCurrentLetter.
      "scripts/repair-draft-snapshot-grades.ts", // Rewrites stored grades.
    ]);
  });

  it("shows a grade letter only in the files known to get a current one", () => {
    expect(filesWhere((code) => READS_LETTER.test(code)).sort()).toEqual([
      // The public draft card. Its data comes from readStoredResults.
      "app/draft-card/[token]/page.tsx",
      "app/tools/on-the-clock/draft-complete.tsx",
      "app/tools/on-the-clock/draft-grades.tsx",
      "components/mock-draft/results/grade-list.tsx",
      "components/mock-draft/results/results-view.tsx",
      "components/mock-draft/share/draft-card-image.tsx",
      "components/mock-draft/share/draft-card-page.tsx",
      SCALE, // letterFor reads the table itself.
      "lib/mock-draft/draft-card.ts",
      "lib/on-the-clock/draft-grade.ts",
      "lib/on-the-clock/draft-recap.ts",
      "scripts/repair-draft-snapshot-grades.ts",
    ]);
  });
});

describe("the same draft in both features", () => {
  const TEAMS = 12;
  const LINEUP: LineupSlots = { QB: 1, RB: 2, WR: 3, TE: 1, FLEX: 1, SUPER_FLEX: 1, K: 0, DEF: 0 };
  // Sleeper ADP near our own rank, so some picks beat it and some do not.
  const pool = buildSyntheticPool({ rookieRounds: 0, kickersAndDefenses: false }).map((entry) =>
    entry.kind === "player" ? { ...entry, adp: entry.overallRank + ((entry.overallRank * 7) % 11) } : entry,
  );
  const picks = simulateDraft({ roomId: "guard", pool, format: syntheticFormat(true), lineup: LINEUP });
  const settings = DEFAULT_ON_THE_CLOCK_SETTINGS.grades;
  const display = { min: 1, max: 99, sharpness: 1 };

  const projections: ProjectionBoard = {
    version: "test",
    scoringSignature: "",
    season: 2027,
    fromWeek: 1,
    weeks: [1, 2],
    scoringBase: "pts_ppr",
    projectionSource: "test-source",
    players: Object.fromEntries(
      pool.flatMap((entry): [string, PlayerProjection][] => {
        if (entry.kind !== "player") return [];
        const points = Math.max(1, 22 - entry.positionRank / 4);
        return [
          [
            entry.playerId,
            {
              playerId: entry.playerId,
              position: entry.position,
              weeks: [1, 2].map((week) => ({ week, points, sigma: 1, opponent: null, oppMult: 1 })),
              seasonPoints: points * 2,
              pointsPerWeek: points,
              beatRate: 0.3 + (entry.overallRank % 9) / 20,
              reliability: 1,
              availability: null,
              shownAvailability: null,
              weeksRuledOut: 0,
              ratioStdev: null,
              weeksPlayed: 10,
            },
          ],
        ];
      }),
    ),
  };

  /** The inputs draft-snapshot.ts puts together, for the same picks and board. */
  function asOnTheClock(board: ProjectionBoard | null) {
    const seats = Array.from({ length: TEAMS }, (_, i) => i + 1);
    const players = pool.flatMap((entry): RankedPlayer[] =>
      entry.kind === "player" && entry.value !== null
        ? [
            {
              playerId: entry.playerId,
              sleeperId: entry.sleeperId,
              name: entry.name,
              position: entry.position,
              team: entry.nflTeam,
              overallRank: entry.overallRank,
              positionRank: entry.positionRank,
              tier: entry.tier,
              value: entry.value,
              isRookie: entry.isRookie,
              adp: entry.adp,
            },
          ]
        : [],
    );
    const shaped = picks.flatMap((pick): ShapedPick[] =>
      pick.kind === "player"
        ? [
            {
              pickNo: pick.pickNo,
              round: pick.round,
              draftSlot: pick.seat,
              rosterId: pick.seat,
              pickedBy: `user-${pick.seat}`,
              sleeperPlayerId: null,
              playerId: pick.playerId,
              isKeeper: false,
              firstName: pick.name,
              lastName: null,
              position: pick.position,
              team: pick.nflTeam,
            },
          ]
        : [],
    );
    const pulse =
      board &&
      computeDraftPulse({
        teams: seats.map((seat) => ({
          rosterId: seat,
          playerIds: shaped.flatMap((pick) => (pick.rosterId === seat && pick.playerId ? [pick.playerId] : [])),
        })),
        rosterPositions: LINEUP_SLOT_KEYS.flatMap((slot) => Array<string>(LINEUP[slot]).fill(slot)),
        fallbackSlots: [],
        board,
        display,
        throughWeek: 14,
        rosteredPlayerIds: new Set(shaped.flatMap((pick) => (pick.playerId ? [pick.playerId] : []))),
      });
    return gradeDraft({
      rollups: buildTeamRollups({
        rosters: seats.map((seat) => ({ rosterId: seat, ownerId: `user-${seat}`, coOwners: [], players: [] })),
        picks: shaped,
        tradedPicks: [],
        valueBoard: players,
        futurePickValues: [],
        ownerNameByRosterId: {},
        teamNameByRosterId: {},
        myRosterId: null,
        draftSettings: { teams: TEAMS, rounds: picks.length / TEAMS },
        draftSeason: 2027,
      }),
      pulse: { teams: pulse?.teams ?? [], slotCount: pulse?.slots.length ?? 0 },
      picks: shaped,
      board: players,
      tradeMarginByRoster: new Map(),
      isDynasty: true,
      // A Sleeper dynasty team always holds future picks and a mock draft team
      // never does. That part is a different input, so it is left out here.
      settings: { ...settings, weights: { ...settings.weights, future: 0 } },
      inProgress: false,
    }).grades;
  }

  it.each([
    ["with projections", projections],
    ["without projections", null],
  ])("gives every team the same score, letter and rank, %s", (_label, board) => {
    const mock = computeDraftResults({
      teams: TEAMS,
      lineup: LINEUP,
      picks,
      pool,
      board,
      throughWeek: 14,
      display,
      gradeSettings: settings,
      projectionWindow: null,
      builtFrom: {
        valueSourceName: "FF Beacon",
        formatSlug: "dynasty-ppr-sflex",
        formatName: "Superflex",
        poolProjectionSource: "test-source",
        poolCapturedAt: "2026-12-31T00:00:00Z",
      },
      now: new Date("2026-12-31T12:00:00Z"),
    }).grades;
    const shown = (grades: typeof mock) =>
      grades?.map(({ rosterId, score, letter, rank }) => ({ rosterId, score, letter, rank }));
    expect(mock).toHaveLength(TEAMS);
    expect(new Set(mock?.map((grade) => grade.score)).size).toBeGreaterThan(1);
    expect(mock?.[0].components.length).toBe(board ? 4 : 1);
    expect(shown(asOnTheClock(board))).toEqual(shown(mock));
    for (const grade of mock ?? []) expect(grade.letter).toBe(letterFor(grade.score));
  });
});
