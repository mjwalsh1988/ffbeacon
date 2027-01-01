import { describe, expect, it } from "vitest";
import { addInjuries, availabilityShare, injuryClass, isOutNow, pointsWhenHealthy, shortInjuriesHeal } from "./availability";
import { CPU_MODES } from "./cpu-modes";
import { buildSyntheticPool } from "./test-fixtures";
import type { InjuryInfo, PlayerEntry } from "./types";

const player = buildSyntheticPool()[20] as PlayerEntry;
const info = (more: Partial<InjuryInfo>): InjuryInfo => ({
  status: null, bodyPart: null, startedOn: null, level: null,
  missedBySeason: null, seasonsMissed: 0, limitedHistory: false, ...more,
});
const withInjury = (more: Partial<InjuryInfo>, shortHeal: boolean, entry = player) =>
  addInjuries([entry], new Map([[entry.playerId, info(more)]]), shortHeal)[0] as PlayerEntry;

describe("shortInjuriesHeal", () => {
  it.each([
    ["in January, with the season over", { season: 2026, currentWeek: 19 }, "2027-01-15T12:00:00Z", true],
    ["in week 15", { season: 2026, currentWeek: 15 }, "2026-12-20T12:00:00Z", true],
    ["in week 14", { season: 2026, currentWeek: 14 }, "2026-12-12T12:00:00Z", false],
    ["in October", { season: 2026, currentWeek: 5 }, "2026-10-10T12:00:00Z", false],
    ["in June, before the next season", { season: 2027, currentWeek: 1 }, "2027-06-15T12:00:00Z", true],
    ["on the first Sunday", { season: 2026, currentWeek: 1 }, "2026-09-13T18:00:00Z", false],
    ["with no season known", { season: null, currentWeek: 1 }, "2027-06-15T12:00:00Z", false],
  ])("%s", (_, clock, now, heals) => {
    expect(shortInjuriesHeal(clock, new Date(now), 15)).toBe(heals);
  });

  it("follows the draft kind: one held for the season being played never forgives them in January", () => {
    expect(shortInjuriesHeal({ season: 2026, currentWeek: 19 }, new Date("2027-01-15T12:00:00Z"), 30)).toBe(false);
  });
});

describe("an injury listing", () => {
  it.each(["Personal", "Illness", "Rest", "Coach's Decision", "Suspension"])("%s is not an injury", (bodyPart) => {
    expect(injuryClass(withInjury({ status: "Out", bodyPart }, false))).toBeNull();
  });

  it("counts a wrist or a chest as an injury", () => {
    for (const bodyPart of ["Wrist", "Chest", null]) expect(injuryClass(withInjury({ status: "Out", bodyPart }, false))).toBe("out");
  });

  it("counts an ankle on IR as small in January and as out in October", () => {
    const january = withInjury({ status: "IR", bodyPart: "Ankle" }, true);
    const october = withInjury({ status: "IR", bodyPart: "Ankle" }, false);
    expect([injuryClass(january), isOutNow(january)]).toEqual(["minor", false]);
    expect([injuryClass(october), isOutNow(october)]).toEqual(["out", true]);
    // A torn ACL is long whenever it is listed.
    expect(injuryClass(withInjury({ status: "IR", bodyPart: "Knee - ACL" }, true))).toBe("severe");
  });

  it("counts a neck as out in January, not as small and not as a long injury", () => {
    for (const heal of [true, false]) {
      const neck = withInjury({ status: "IR", bodyPart: "Neck" }, heal);
      expect([injuryClass(neck), isOutNow(neck), neck.injury?.shortTerm]).toEqual(["out", true, undefined]);
    }
    for (const bodyPart of ["Spine", "Achilles", "Knee - Patellar Tendon", "Foot - Lisfranc"]) {
      expect(injuryClass(withInjury({ status: "IR", bodyPart }, true))).toBe("severe");
    }
  });

  it("says unknown for a player the read left out, and nothing for a healthy one", () => {
    const [left] = addInjuries([player], new Map(), true);
    expect(left).toMatchObject({ injuryUnknown: true });
    expect(withInjury({}, true)).toBe(player);
  });
});

describe("the share of worth left", () => {
  const acl = (ageDecimal: number | null, position: PlayerEntry["position"] = "WR") =>
    withInjury({ status: "IR", bodyPart: "Knee - ACL" }, true, { ...player, ageDecimal, position });

  it.each(CPU_MODES.map((mode) => [mode.label, mode] as const))("%s marks an older player with an ACL down more", (_, mode) => {
    expect(availabilityShare(acl(29), mode.profile)).toBeLessThan(availabilityShare(acl(23), mode.profile));
    expect(availabilityShare(acl(25.5, "RB"), mode.profile)).toBeLessThan(availabilityShare(acl(25.5), mode.profile));
    expect(availabilityShare(acl(null), mode.profile)).toBe(mode.profile.availability.severe);
    // A sprain in the offseason costs next to nothing.
    expect(availabilityShare(withInjury({ status: "IR", bodyPart: "Ankle" }, true), mode.profile)).toBeGreaterThanOrEqual(0.95);
  });
});

describe("pointsWhenHealthy", () => {
  const starter: PlayerEntry = {
    ...player,
    production: { season: 2026, pointsAboveReplacement: -58 },
    stats: { season: 2026, positionFinish: 20, totalPoints: 193, pointsPerGame: 19, beatRate: null, gradedWeeks: 0, missingReason: null },
  };
  const missed = { status: "Out", bodyPart: "Ankle", missedBySeason: [{ season: 2025, gamesMissed: 2 }, { season: 2026, gamesMissed: 5 }] };

  it("adds back the games a healed player missed, and nobody else's", () => {
    expect(pointsWhenHealthy(withInjury(missed, true, starter))).toBe(-58 + 5 * 19);
    expect(pointsWhenHealthy(withInjury(missed, false, starter))).toBe(-58);
    expect(pointsWhenHealthy(withInjury({ ...missed, bodyPart: "Achilles" }, true, starter))).toBe(-58);
  });

  it("never makes up a figure", () => {
    expect(pointsWhenHealthy(withInjury(missed, true, { ...starter, production: null }))).toBeNull();
    expect(pointsWhenHealthy(withInjury(missed, true, { ...starter, stats: null }))).toBe(-58);
  });
});
