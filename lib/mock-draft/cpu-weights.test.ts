import { describe, expect, it } from "vitest";
import frozen from "@/data/mock-draft/frozen-weights-before-patience.json";
import { CPU_MODES } from "./cpu-modes";
import {
  CPU_WEIGHT_RULES,
  DEFAULT_CPU_WEIGHTS,
  frozenCpuWeights,
  mergeCpuWeights,
  readWeight,
  SHARED_GROUPS,
  validateCpuWeights,
  withWeight,
} from "./cpu-weights";

/** Every number in the weights, by path. */
function paths(value: object, prefix = ""): string[] {
  return Object.entries(value).flatMap(([key, child]) =>
    typeof child === "object" && child !== null ? paths(child, `${prefix}${key}.`) : [`${prefix}${key}`],
  );
}

function errorsFor(override: unknown): string[] {
  const result = validateCpuWeights(override);
  return result.ok ? [] : result.errors.map((error) => error.message);
}

describe("cpu weights", () => {
  it("has one rule for every weight and accepts its own defaults", () => {
    const ruled = CPU_WEIGHT_RULES.map((rule) => rule.path);
    expect(new Set(ruled).size).toBe(ruled.length);
    expect(paths(DEFAULT_CPU_WEIGHTS).filter((path) => !ruled.includes(path))).toEqual([]);
    expect(validateCpuWeights(DEFAULT_CPU_WEIGHTS)).toEqual({ ok: true, weights: DEFAULT_CPU_WEIGHTS });
  });

  it.each(CPU_WEIGHT_RULES.map((rule) => [rule.path, rule] as const))("%s has words and an admin heading", (_, rule) => {
    const groups = [...SHARED_GROUPS.map(({ id }) => id as string), ...CPU_MODES.map(({ slug }) => `modes.${slug}`)];
    expect(rule.label).toBeTruthy();
    expect(rule.help).toBeTruthy();
    expect(groups).toContain(rule.group);
    const standard = readWeight(DEFAULT_CPU_WEIGHTS, rule.path);
    expect(standard).toBeGreaterThanOrEqual(rule.min);
    expect(standard).toBeLessThanOrEqual(rule.max);
  });

  it("changes one number of one mode, keeps the rest and ignores keys it does not know", () => {
    const stored = {
      modes: { balanced: { fallBonus: 0.4, luck: 9 }, retired_mode: { fallBonus: 99 } },
      topPickOdds: [50, 30, 20],
      mood: "good",
    };
    const changed = withWeight(DEFAULT_CPU_WEIGHTS, "modes.balanced.fallBonus", 0.4);
    expect(validateCpuWeights(stored)).toEqual({ ok: true, weights: { ...changed, topPickOdds: [50, 30, 20] } });
    expect(DEFAULT_CPU_WEIGHTS.modes.balanced.fallBonus).not.toBe(0.4);
    expect(changed.modes.rebuild).toEqual(DEFAULT_CPU_WEIGHTS.modes.rebuild);
    expect(mergeCpuWeights(DEFAULT_CPU_WEIGHTS, null)).toEqual(DEFAULT_CPU_WEIGHTS);
  });

  it("stores a weight a mode leaves out", () => {
    const path = "modes.win_now.scoring.open.youth";
    expect(readWeight(DEFAULT_CPU_WEIGHTS, path)).toBe(0);
    const result = validateCpuWeights({ modes: { win_now: { scoring: { open: { youth: 0.1 } } } } });
    expect(result.ok && readWeight(result.weights, path)).toBe(0.1);
  });

  it("refuses values out of range in plain words, all at once", () => {
    expect(errorsFor({ maxTe: 2.5, modes: { balanced: { fallBonus: -1 }, rebuild: { taste: "15" } } })).toEqual([
      "Most tight ends must be a whole number from 1 to 10.",
      "Balanced: extra worth of a player who falls must be a number from 0 to 1.",
      "Rebuilder: how much teams differ on a player must be a number from 0 to 0.3.",
    ]);
    expect(errorsFor({ maxTe: Number.NaN })).toHaveLength(1);
    expect(errorsFor({ topPickOdds: [0, 0, 0] })).toEqual(["At least one of the three chances must be above 0."]);
  });

  it("refuses the wrong shape once per group", () => {
    expect(errorsFor([])).toHaveLength(1);
    expect(errorsFor({ modes: 3 })).toEqual(["Computer team modes must be a group of numbers."]);
    expect(errorsFor({ modes: { win_now: 1, rebuild: null }, topPickOdds: 70 })).toEqual([
      "Chances of the top three options must be a group of numbers.",
      "Competitor numbers must be a group of numbers.",
      "Rebuilder numbers must be a group of numbers.",
    ]);
    expect(errorsFor({ topPickOdds: { 0: 70 } })).toHaveLength(1);
    expect(errorsFor({ rules: 4 })).toEqual(["Draft length and season must be a group of numbers."]);
  });

  it("falls back to the base when a stored override is bad", () => {
    const base = { ...DEFAULT_CPU_WEIGHTS, maxTe: 3 };
    expect(mergeCpuWeights(base, { maxTe: 99 })).toEqual(base);
    expect(mergeCpuWeights(base, { maxQbOneQb: 2 })).toEqual({ ...base, maxQbOneQb: 2 });
  });
});

describe("the weights a started room froze", () => {
  it("keep the old numbers and never wait, for a room frozen before teams did", () => {
    const weights = frozenCpuWeights(DEFAULT_CPU_WEIGHTS, frozen);
    expect(weights).toMatchObject({
      superflexQbNudge: 1.25, tePremiumTeNudge: 1.15, tePremiumStarShare: 1, topFallSpread: 0,
    });
    for (const mode of Object.values(weights.modes)) expect(mode.patience).toBe(0);
  });

  it("are used as they are for a room frozen since", () => {
    const own = withWeight(withWeight(DEFAULT_CPU_WEIGHTS, "starLead", 2), "modes.balanced.patience", 0.3);
    expect(frozenCpuWeights(DEFAULT_CPU_WEIGHTS, { ...own, takeoverMode: "balanced" })).toEqual(own);
  });

  it("are the standard ones for a room with none, and for what an admin may store", () => {
    for (const stored of [null, undefined, {}]) expect(frozenCpuWeights(DEFAULT_CPU_WEIGHTS, stored)).toEqual(DEFAULT_CPU_WEIGHTS);
    expect(frozenCpuWeights(DEFAULT_CPU_WEIGHTS, { maxTe: 3 })).toEqual({ ...DEFAULT_CPU_WEIGHTS, maxTe: 3 });
  });
});
