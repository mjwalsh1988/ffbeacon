import { describe, expect, it } from "vitest";
import { computeDraftResults } from "@/lib/mock-draft/draft-results";
import { buildSyntheticPool, simulateDraft, syntheticFormat } from "@/lib/mock-draft/test-fixtures";
import type { LineupSlots } from "@/lib/mock-draft/types";
import { DEFAULT_ON_THE_CLOCK_SETTINGS } from "@/lib/on-the-clock/default-settings";
import { withRoomWords, type DraftGrade, type GradeComponentKey } from "@/lib/on-the-clock/draft-grade";
import type { PlayerProjection, ProjectionBoard } from "@/lib/on-the-clock/projection-board";
import {
  averageSentence,
  futurePicksSentence,
  placeContradicts,
  tradesSentence,
  valueSentence,
  withoutRawValue,
} from "./room-words";

const LINEUP: LineupSlots = { QB: 1, RB: 2, WR: 3, TE: 1, FLEX: 1, SUPER_FLEX: 1, K: 0, DEF: 0 };

/** One simulated room. `n` moves the ADP and the computer's choices. */
function simulate(n: number, projected: boolean, rookieRounds: number): DraftGrade[] {
  const pool = buildSyntheticPool({ rookieRounds, kickersAndDefenses: false }).map((entry) =>
    entry.kind === "player" ? { ...entry, adp: entry.overallRank + ((entry.overallRank * (7 + n)) % (11 + n)) } : entry,
  );
  const players = pool.flatMap((entry): PlayerProjection[] => {
    if (entry.kind !== "player") return [];
    const points = Math.max(1, 22 - entry.positionRank / (3 + (n % 3)));
    return [{
      playerId: entry.playerId, position: entry.position, seasonPoints: points * 2, pointsPerWeek: points,
      weeks: [1, 2].map((week) => ({ week, points, sigma: 1, opponent: null, oppMult: 1 })),
      beatRate: 0.3 + ((entry.overallRank + n) % 9) / 20, reliability: 1, availability: null,
      shownAvailability: null, weeksRuledOut: 0, ratioStdev: null, weeksPlayed: 10,
    }];
  });
  const board: ProjectionBoard = {
    version: "test", scoringSignature: "", season: 2027, fromWeek: 1, weeks: [1, 2], scoringBase: "pts_ppr",
    projectionSource: "test-source", players: Object.fromEntries(players.map((player) => [player.playerId, player])),
  };
  return computeDraftResults({
    teams: 12, lineup: LINEUP, pool, board: projected ? board : null, throughWeek: 14,
    picks: simulateDraft({ roomId: `room-${n}`, pool, format: syntheticFormat(true), lineup: LINEUP }),
    display: { min: 1, max: 99, sharpness: 1 }, gradeSettings: DEFAULT_ON_THE_CLOCK_SETTINGS.grades,
    awardSettings: DEFAULT_ON_THE_CLOCK_SETTINGS, now: new Date("2026-12-31T12:00:00Z"), projectionWindow: null,
    builtFrom: {
      valueSourceName: "FF Beacon", formatSlug: "dynasty-ppr-sflex", formatName: "Superflex",
      poolProjectionSource: "test-source", poolCapturedAt: "2026-12-31T00:00:00Z",
    },
  }).grades!;
}

describe("a written review against the room", () => {
  const rooms = Array.from({ length: 6 }, (_, n) => [
    simulate(n, false, 0), simulate(n, true, 0), simulate(n, true, 4),
  ]).flat();

  it("always takes the side of the grade's place in the room, in every simulated room", () => {
    const seen = { above: 0, below: 0 };
    for (const grades of rooms) {
      const average = grades.reduce((sum, grade) => sum + grade.score, 0) / grades.length;
      for (const { review, rank, score } of grades) {
        // A draft that is close or takes no side keeps every part, high or low.
        if (!/^[^.]*\. This draft scored \d+% (above|below) the room/.test(review)) continue;
        if (/\babove\b|\bahead\b/.test(review)) {
          seen.above += 1;
          expect(rank, review).toBeLessThanOrEqual(6);
          expect(score, review).toBeGreaterThan(average);
        }
        if (/\bbelow\b|\bbehind\b/.test(review)) {
          seen.below += 1;
          expect(rank, review).toBeGreaterThan(6);
          expect(score, review).toBeLessThan(average);
        }
      }
      for (const { review } of grades) {
        expect(review).toMatch(/ in the room\. (This draft scored \d+%|This draft is close to|\d+ teams? scored higher)/);
      }
      expect(grades[0].review).not.toContain("below");
      expect(grades[11].review).not.toContain("above");
    }
    expect(seen.above).toBeGreaterThan(30);
    expect(seen.below).toBeGreaterThan(30);
  });

  it("never states a place in the other half from the review's side, in every simulated room", () => {
    let seen = 0;
    for (const grades of rooms) {
      for (const { review } of grades) {
        const side = /^[^.]*\. This draft scored \d+% (above|below) the room/.exec(review)?.[1];
        if (!side) continue;
        for (const [, place] of review.matchAll(/(\d+)(?:st|nd|rd|th) (?:in the league|of 12 for)/g)) {
          seen += 1;
          if (side === "above") expect(Number(place), review).toBeLessThanOrEqual(6);
          else expect(Number(place), review).toBeGreaterThanOrEqual(7);
        }
      }
    }
    expect(seen).toBeGreaterThan(30);
  });

  it("prints no raw value anywhere a reader sees it", () => {
    const text = JSON.stringify(rooms.flat().map((grade) => [grade.review, grade.components.map((part) => part.evidence)]));
    for (const wrong of ["points of value", "market price", "going rate", "usually costs", "worth 1", "everything they own"]) {
      expect(text).not.toContain(wrong);
    }
    expect(text).not.toMatch(/\d,\d{3}/);
  });

  it("gives the same words when a new grade is read back", () => {
    for (const grades of rooms) expect(withRoomWords(grades)).toEqual(grades);
  });

  it("rewords a grade stored with the old sentences, from its stored scores", () => {
    const now = rooms[2];
    const old = now.map((grade) => {
      const components = grade.components.map((part) =>
        part.key === "market"
          ? { ...part, evidence: "Picked up 25,564 points of value over the market price of their 20 priced picks. Graded on 20 of 21 picks; 1 other pick could not be priced." }
          : part.key === "future" && !part.evidence.includes("no future")
            ? { ...part, evidence: "Holds 2 future picks worth 3,129, 5% of everything they own." }
            : part,
      );
      return { ...grade, components, review: `D-, 12th of 12 in the room. ${components[0].evidence}` };
    });
    const read = withRoomWords(old);
    const text = JSON.stringify(read);
    for (const wrong of ["25,564", "3,129", "market price"]) expect(text).not.toContain(wrong);
    expect(text).toContain("Graded on 20 of 21 picks; 1 other pick could not be priced.");
    read.forEach((grade, i) => expect(grade.review).toContain(averageSentence(now[i].score, now.map((row) => row.score))));
    // Reading never changes the numbers.
    expect(read.map(({ score, rank }) => [score, rank])).toEqual(now.map(({ score, rank }) => [score, rank]));
  });
});

describe("the sentences", () => {
  const scores = [80, 70, 60, 60, 50, 40];

  it("says how far above or below the average a draft is", () => {
    expect(averageSentence(80, scores)).toBe("This draft scored 33% above the room average.");
    expect(averageSentence(60, scores)).toBe("This draft is close to the room average.");
    expect(averageSentence(40, scores)).toBe("This draft scored 33% below the room average.");
    expect(averageSentence(40, [40])).toBe("");
  });

  it("takes no side when one very bad draft pulls the average under the bottom half", () => {
    const pulled = [64, 63, 62, 61, 60, 0];
    expect(averageSentence(60, pulled)).toBe("4 teams scored higher and 1 team scored lower.");
    expect(valueSentence(60, pulled)).toBe("Ranks 5th of 6 for the value of their picks.");
  });

  it("takes no side for two teams tied across the middle", () => {
    expect(averageSentence(60, [70, 60, 60, 30])).toBe(
      "1 team scored higher, 1 team scored the same and 1 team scored lower.",
    );
  });

  it("ranks the value of the picks", () => {
    expect(valueSentence(70, scores)).toBe("Ranks 2nd of 6 for the value of their picks, above the room average.");
    expect(valueSentence(60, scores)).toBe("The value of their picks is close to the room average.");
    expect(valueSentence(40, scores)).toBe("Ranks 6th of 6 for the value of their picks, below the room average.");
    expect(valueSentence(40, [40])).toBe("No other team has a pick to compare for value.");
  });

  it("says future picks and trades without a raw value, old or new", () => {
    expect(futurePicksSentence(1, 7)).toBe("Holds 1 future pick, 7% of the value of their whole team.");
    expect(tradesSentence(-500, 2)).toBe("Came out behind on value across 2 trades.");
    expect(withoutRawValue("Holds 4 future picks worth 12,373, 17% of everything they own.")).toBe(futurePicksSentence(4, 17));
    expect(withoutRawValue("Came out 1,500 points ahead across 1 trade.")).toBe("Came out ahead on value across 1 trade.");
    expect(withoutRawValue("Came out 0 points ahead across 1 trade.")).toBe("Came out even on value across 1 trade.");
    expect(withoutRawValue("Holds no future picks.")).toBe("Holds no future picks.");
  });
});

/** A grade with the given parts. Rank is the order given, as the engine's split of a tie is. */
function team(
  rosterId: number,
  score: number,
  parts: [GradeComponentKey, number, string?][],
): DraftGrade {
  return {
    rosterId, ownerName: `Team ${rosterId}`, teamName: null, isYou: false, score, letter: "C", rank: rosterId,
    components: parts.map(([key, partScore, evidence]) => ({
      key, label: key, score: partScore, weight: key === "lineup" ? 0.6 : 0.4, evidence: evidence ?? "",
    })),
    omitted: [], review: "", bestPick: null, worstPick: null, biggestHole: null,
  };
}

const lineup = (place: number) => `Projects 80.0 points a week from their starting lineup, ${place}th in the league.`;

describe("a part that would contradict the grade", () => {
  it("leaves a weak lineup out of a top team's review and a strong one out of a bottom team's", () => {
    // The 1st place team has the worst lineup and the last place team the best.
    const read = withRoomWords(
      [90, 70, 65, 40, 35, 30].map((score, i) => {
        const part = [20, 60, 65, 40, 45, 90][i];
        return team(i + 1, score, [["lineup", part, lineup([6, 3, 2, 5, 4, 1][i])]]);
      }),
    );
    expect(read[0].review).toContain("above the room average");
    expect(read[0].review).not.toContain("in the league");
    expect(read[5].review).toContain("below the room average");
    expect(read[5].review).not.toContain("in the league");
    // The list of parts still says it.
    expect(read[0].components[0].evidence).toBe(lineup(6));
    // A lineup on the grade's own side stays.
    expect(read[1].review).toContain(lineup(3));
  });

  it("leaves out a part on the other side even when it states no place", () => {
    const blame = "Leans on the waiver wire for 30% of their weekly points.";
    const read = withRoomWords([
      team(1, 90, [["construction", 20, blame]]),
      team(2, 70, [["construction", 80, "a"]]),
      team(3, 40, [["construction", 90, "b"]]),
      team(4, 30, [["construction", 95, "c"]]),
    ]);
    expect(read[0].review).not.toContain(blame);
  });

  it("leaves out a lineup place in the bottom half when its score is close to average", () => {
    const read = withRoomWords(
      [90, 70, 40, 30].map((score, i) => team(i + 1, score, [["lineup", [60, 61, 60, 59][i], lineup([3, 1, 2, 4][i])]])),
    );
    expect(read[0].review).not.toContain("in the league");
    expect(read[1].review).toContain(lineup(1));
  });

  it("leaves nothing out of a draft that is close to the average", () => {
    const read = withRoomWords(
      [80, 60, 60, 40].map((score, i) => team(i + 1, score, [["lineup", [50, 20, 90, 40][i], lineup([2, 4, 1, 3][i])]])),
    );
    expect(read[1].review).toContain(lineup(4));
    expect(read[2].review).toContain(lineup(1));
  });

  it("reads the place from a stored mock draft sentence and a value sentence", () => {
    expect(placeContradicts("from their starting lineup, 12th in the room.", "above", 12)).toBe(true);
    expect(placeContradicts("Ranks 2nd of 12 for the value of their picks.", "below", 12)).toBe(true);
    expect(placeContradicts("Ranks 2nd of 12 for the value of their picks.", "above", 12)).toBe(false);
    expect(placeContradicts("Holds no future picks.", "above", 12)).toBe(false);
  });
});

describe("a draft with teams that have nothing graded", () => {
  const live = (score: number) =>
    withRoomWords([team(1, score, [["market", score]]), team(2, 50, []), team(3, 50, [])], true);

  it("compares nobody with a placeholder score while one team has picked", () => {
    for (const score of [80, 20]) {
      const [picked, waiting] = live(score);
      expect(picked.review).not.toMatch(/average|scored higher/);
      expect(picked.review).toContain("No other team has a pick to compare for value.");
      expect(waiting.review).toContain("with the draft still running. Nothing to grade yet.");
      expect(waiting.review).not.toMatch(/average|scored higher/);
    }
    expect(live(80)[0].review).toContain("1st of 3 in the room");
  });

  it("averages only the teams that have graded parts", () => {
    const [first] = withRoomWords([team(1, 80, [["market", 80]]), team(2, 40, [["market", 40]]), team(3, 50, [])], true);
    expect(first.review).toContain("This draft scored 33% above the room average.");
  });

  it("never says yet in a finished draft", () => {
    const read = withRoomWords([team(1, 80, [["market", 80]]), team(2, 50, [])]);
    expect(read[1].review).toContain("Nothing to grade.");
    expect(read.map((grade) => grade.review + grade.components.map((part) => part.evidence)).join(" ")).not.toContain("yet");
  });
});

describe("tied teams", () => {
  const read = withRoomWords([70, 60, 60, 30].map((score, i) => team(i + 1, score, [["market", score]])));

  it("share one place in the rank, the opening and the value sentence", () => {
    expect(read.map((grade) => grade.rank)).toEqual([1, 2, 2, 4]);
    for (const grade of [read[1], read[2]]) {
      expect(grade.review).toMatch(/^C, tied for 2nd of 4 in the room\. 1 team scored higher, 1 team scored the same and 1 team scored lower\./);
    }
    expect(read[0].review).toMatch(/^C, 1st of 4 in the room\./);
  });

  it("say the place once when value is the only part", () => {
    const [first] = withRoomWords([90, 90, 30].map((score, i) => team(i + 1, score, [["market", score]])));
    expect(first.review).toBe("C, tied for 1st of 3 in the room. This draft scored 29% above the room average.");
    expect(first.components[0].evidence).toContain("Tied for 1st of 3");
  });

  it("say tied where the value place is shared", () => {
    expect(valueSentence(80, [80, 80, 50, 30])).toBe("Tied for 1st of 4 for the value of their picks, above the room average.");
  });
});

it("leaves a stored grade with no parts alone", () => {
  const bare = [{ rosterId: 1, score: 50, letter: "C", rank: 1, review: "C, 1st of 2 in the room. More." }] as unknown as DraftGrade[];
  expect(withRoomWords(bare)).toEqual(bare);
});
