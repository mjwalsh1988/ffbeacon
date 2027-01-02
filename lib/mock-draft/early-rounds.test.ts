/**
 * When quarterbacks and tight ends go in the first rounds (plan 21.4 item 39, MD-T138).
 *
 * Whole drafts with a computer in every seat, on the real board of 2027-01-01 kept in
 * data/mock-draft. The made up pool in test-fixtures.ts has no stars in it, so it cannot
 * say anything about them. The bounds are loose on purpose: they fail when a change brings
 * back the early run on quarterbacks, or sends Brock Bowers first every time or out of
 * the first two rounds. Where a bound names the engine before, that engine fails it.
 * scripts/mock-draft-cpu-sim.ts --parts=early has the full numbers.
 */

import { describe, expect, it } from "vitest";
import board from "@/data/mock-draft/early-rounds-pool.json";
import type { DraftPosition } from "@/lib/on-the-clock/board-types";
import frozen from "@/data/mock-draft/frozen-weights-before-patience.json";
import { resolveRoomCpu } from "./cpu-plans";
import { DEFAULT_CPU_WEIGHTS, frozenCpuWeights, type RoomCpuWeights } from "./cpu-weights";
import { dynastyDefaultLineup } from "./kinds/dynasty-startup";
import { simulateDraft, syntheticFormat } from "./test-fixtures";
import { playerEntryId, type DraftOrderType, type PlayerEntry, type PoolEntry, type RoomPick } from "./types";

const TIMEOUT = 60_000;
const TEAMS = 12;
type Slug = keyof typeof board.pools;
type Row = [
  name: string, position: DraftPosition, nflTeam: string | null, age: number | null, isRookie: boolean, value: number,
  overallRank: number, positionRank: number, tier: number, adp: number | null, points: number | null,
];

function poolOf(slug: Slug): PoolEntry[] {
  return (board.pools[slug] as unknown as Row[]).map(
    ([name, position, nflTeam, ageDecimal, isRookie, value, overallRank, positionRank, tier, adp, points]): PlayerEntry => ({
      kind: "player", entryId: playerEntryId(name), playerId: name, sleeperId: null, name, sortName: name, position,
      nflTeam, ageDecimal, isRookie, value, overallRank, positionRank, tier, adp,
      production: points === null ? null : { season: 2026, pointsAboveReplacement: points }, stats: null, injury: null,
    }),
  );
}

interface Change {
  until?: number;
  draftOrder?: DraftOrderType;
  weights?: RoomCpuWeights;
  name?: string;
}

function drafts(slug: Slug, count: number, { until, draftOrder, weights: own, name = "early" }: Change = {}): RoomPick[][] {
  const superflex = slug.endsWith("sflex");
  const pool = poolOf(slug);
  const teams = Array.from({ length: TEAMS }, (_, i) => ({ seat: i + 1, plan: "mix" as const }));
  return Array.from({ length: count }, (_, draft) => {
    const roomId = `${name}-${slug}-${draft}`;
    const { plans, weights } = resolveRoomCpu({ roomId, override: null, teams });
    return simulateDraft({
      roomId, pool, weights: own ?? weights, until, draftOrder,
      format: syntheticFormat(superflex, slug.includes("-tep")),
      lineup: dynastyDefaultLineup({ isSuperflex: superflex }),
      planForSeat: (seat) => plans.get(seat)!,
    });
  });
}

const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const shareOf = (values: readonly number[], test: (value: number) => boolean) => values.filter(test).length / values.length;
const at = (picks: readonly RoomPick[], position: DraftPosition) =>
  picks.filter((pick) => pick.kind === "player" && pick.position === position);
/** Where each draft took him. 99 when not in the picks played. */
const spotOf = (played: readonly RoomPick[][], name: string) =>
  played.map((picks) => picks.find((pick) => pick.entryId === playerEntryId(name))?.pickNo ?? 99);

describe.each(["dynasty-ppr-sflex", "dynasty-ppr-tep-sflex"] as const)("the first two rounds of %s", (slug) => {
  const played = drafts(slug, 40, { until: 24 });
  const quarterbacks = played.map((picks) => at(picks, "QB").length);

  it("have 3 to 5 quarterbacks in most drafts, and not always as many", () => {
    expect(shareOf(quarterbacks, (count) => count >= 3 && count <= 5)).toBeGreaterThanOrEqual(0.8);
    expect(Math.min(...quarterbacks)).toBeGreaterThanOrEqual(2);
    expect(Math.max(...quarterbacks)).toBeLessThanOrEqual(7);
    expect(new Set(quarterbacks).size).toBeGreaterThan(1);
  });

  it("spread them out", () => {
    const bunched = played.filter((picks) => {
      const spots = at(picks, "QB").map((pick) => pick.pickNo);
      return spots.some((spot) => spots.filter((other) => other >= spot && other < spot + 6).length >= 5);
    });
    expect(bunched).toEqual([]);
  });

  it("take the stars, and leave the next ones for later", () => {
    expect(mean(spotOf(played, "Josh Allen"))).toBeLessThanOrEqual(8);
    expect(mean(spotOf(played, "Joe Burrow"))).toBeLessThanOrEqual(12);
    expect(shareOf(spotOf(played, "Trevor Lawrence"), (spot) => spot <= 24)).toBeLessThanOrEqual(0.25);
  });

  it("have 1 to 3 tight ends", () => {
    for (const picks of played) {
      expect(at(picks, "TE").length).toBeGreaterThanOrEqual(1);
      expect(at(picks, "TE").length).toBeLessThanOrEqual(3);
    }
  });
});

describe.each(["dynasty-ppr-tep", "dynasty-ppr-tep-sflex"] as const)("Brock Bowers in %s", (slug) => {
  it("goes in round 1 or early in round 2, and seldom first", () => {
    const spots = spotOf(drafts(slug, 80, { until: 24 }), "Brock Bowers");
    // Over 400 drafts: first in 8 to 11 percent, in the top 3 in 28 to 31. Before, up to 21 and 55.
    expect(shareOf(spots, (spot) => spot === 1)).toBeLessThanOrEqual(0.2);
    expect(shareOf(spots, (spot) => spot <= 3)).toBeLessThanOrEqual(0.45);
    expect(shareOf(spots, (spot) => spot <= 12)).toBeGreaterThanOrEqual(0.7);
    expect(Math.max(...spots)).toBeLessThanOrEqual(18);
    // And he is not pinned to the pick where nobody may pass on him any more.
    for (const at of new Set(spots)) expect(shareOf(spots, (spot) => spot === at)).toBeLessThanOrEqual(0.3);
    expect(Math.max(...spots)).toBeGreaterThan(12);
  });
});

describe("the rest of the draft", () => {
  it(
    "gives every superflex team a second quarterback, most of them by round 8",
    () => {
      const rounds = drafts("dynasty-ppr-sflex", 6).flatMap((picks) =>
        Array.from({ length: TEAMS }, (_, i) => at(picks, "QB").filter((pick) => pick.seat === i + 1)[1]?.round ?? 99),
      );
      expect(Math.max(...rounds)).toBeLessThanOrEqual(16);
      expect(shareOf(rounds, (round) => round <= 8)).toBeGreaterThanOrEqual(0.6);
    },
    TIMEOUT,
  );

  it("takes more tight ends early in tight end premium", () => {
    const early = (slug: Slug) => mean(drafts(slug, 40, { until: 24 }).map((picks) => at(picks, "TE").length));
    expect(early("dynasty-ppr-tep-sflex")).toBeGreaterThan(early("dynasty-ppr-sflex"));
  });

  it("waits longer with one quarterback spot", () => {
    const first = (slug: Slug) => mean(drafts(slug, 10, { until: 24 }).map((picks) => at(picks, "QB").length));
    expect(first("dynasty-ppr-tep")).toBeLessThan(first("dynasty-ppr-tep-sflex") - 1);
  });
});

/** The most quarterbacks in a row in these picks. */
function longestRun(picks: readonly RoomPick[]): number {
  let run = 0;
  let longest = 0;
  for (const pick of picks) {
    run = pick.kind === "player" && pick.position === "QB" ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  return longest;
}

describe.each([
  { slug: "dynasty-ppr-sflex", draftOrder: "snake" },
  { slug: "dynasty-ppr-tep-sflex", draftOrder: "snake" },
  { slug: "dynasty-ppr-sflex", draftOrder: "linear" },
  { slug: "dynasty-ppr-tep-sflex", draftOrder: "snake_3rr" },
] as const)("runs on quarterbacks, $slug, $draftOrder", ({ slug, draftOrder }) => {
  it(
    "are short, and not always in the same round",
    () => {
      const played = drafts(slug, 40, { until: 10 * TEAMS, draftOrder });
      const runs = played.map(longestRun);
      // Over 400 snake drafts 6 or more in a row came in under 1 percent. With nothing to end a run it was 19 to 23.
      expect(shareOf(runs, (run) => run >= 6)).toBeLessThanOrEqual(0.1);
      // People do run on quarterbacks.
      expect(shareOf(runs, (run) => run >= 3)).toBeGreaterThanOrEqual(0.4);
      const heaviest = played.map((picks) => {
        const counts = Array.from({ length: 10 }, (_, i) => at(picks, "QB").filter((pick) => pick.round === i + 1).length);
        return counts.indexOf(Math.max(...counts)) + 1;
      });
      for (const round of new Set(heaviest)) expect(shareOf(heaviest, (one) => one === round)).toBeLessThanOrEqual(0.6);
      const early = played.map((picks) => at(picks, "QB").filter((pick) => pick.round <= 2).length);
      expect(shareOf(early, (count) => count >= 3 && count <= 5)).toBeGreaterThanOrEqual(0.8);
    },
    TIMEOUT,
  );
});

describe("a room that was under way when teams began to wait", () => {
  // Played by the engine at commit 0c64217e in this room, as FF Beacon ranks.
  const BEFORE = [
    6, 5, 2, 1, 8, 4, 7, 3, 12, 10, 15, 9, 25, 20, 14, 11, 19, 22, 23, 16, 26, 13, 18, 17,
    39, 35, 21, 34, 27, 48, 28, 32, 36, 24, 46, 37, 31, 33, 41, 50, 29, 38, 40, 30, 52, 62, 42, 43,
    44, 60, 56, 51, 61, 53, 45, 63, 55, 47, 67, 58, 57, 65, 68, 64, 70, 66, 77, 49, 54, 84, 71, 59,
    73, 76, 79, 72, 74, 88, 75, 92, 83, 87, 97, 90, 80, 103, 85, 102, 98, 82, 116, 86, 99, 69, 81, 94,
    106, 89, 110, 93, 78, 123, 91, 96, 111, 105, 113, 95, 100, 114, 109, 115, 112, 126, 132, 117, 124, 128, 118, 140,
    135, 101, 120, 107, 130, 136, 108, 131, 119, 104, 149, 134, 122, 121, 147, 142, 137, 133, 161, 125, 143, 154, 168, 129,
    141, 127, 165, 138, 151, 189, 148, 139, 153, 159, 152, 145, 146, 170, 164, 191, 162, 150, 173, 197, 156, 192, 144, 157,
    160, 179, 175, 155, 166, 174, 167, 163, 181, 178, 188, 184, 172, 194, 158, 199, 204, 171, 205, 195, 182, 214, 180, 202,
    177, 187, 176, 203, 183, 200, 186, 210, 217, 185, 211, 198, 193, 201, 209, 239, 190, 208, 235, 244, 196, 229, 224, 207,
    219, 226, 240, 225, 169, 206, 213, 215, 232, 218, 222, 216, 223, 238, 231, 236, 233, 245, 253, 220, 237, 246, 227, 212,
  ];
  const played = (weights: RoomCpuWeights) =>
    drafts("dynasty-ppr-tep-sflex", 1, { weights, name: "frozen" })[0].map((pick) => (pick.kind === "player" ? pick.overallRank : 0));

  it("drafts on as it began, to the last pick", () => {
    expect(played(frozenCpuWeights(DEFAULT_CPU_WEIGHTS, frozen))).toEqual(BEFORE);
  });

  it("is not taken for an admin change, which gets the numbers of today", () => {
    expect(frozenCpuWeights(DEFAULT_CPU_WEIGHTS, { superflexQbNudge: 1.1 })).toEqual({ ...DEFAULT_CPU_WEIGHTS, superflexQbNudge: 1.1 });
    expect(played(DEFAULT_CPU_WEIGHTS)).not.toEqual(BEFORE);
  });
});
