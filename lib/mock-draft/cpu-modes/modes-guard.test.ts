/**
 * A mode is named in one place. Any file outside this folder that writes a mode's slug
 * or label by hand fails here: read CPU_MODES instead. Tests may name them.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { chooseCpuPick } from "../cpu";
import { resolveRoomCpu } from "../cpu-plans";
import { dynastyDefaultLineup } from "../kinds/dynasty-startup";
import { buildSyntheticPool, simulateDraft, syntheticFormat } from "../test-fixtures";
import { CPU_MODE_SLUG, CPU_MODES, cpuModeProfiles, offeredCpuModes, RANDOM_CPU_PLAN, takeoverCpuMode } from ".";
import { DEFAULT_CPU_WEIGHTS } from "../cpu-weights";
import { modeRules } from "./tuning";
import type { CpuMode } from "./types";

const ROOTS = ["lib/mock-draft", "app/mock-draft", "app/admin/mock-draft", "app/api/mock-draft", "app/tools/mock-draft", "components/mock-draft"];
const HOME = join("lib", "mock-draft", "cpu-modes") + sep;
const words = [...CPU_MODES.flatMap((mode) => [mode.slug, mode.label]), RANDOM_CPU_PLAN];
/** Quoted, or used as an object key. */
const NAMED = new RegExp(`["'\`](?:${words.join("|")})["'\`]|\\b(?:${words.join("|")}|winNow)\\s*:`);

function sources(root: string): string[] {
  return readdirSync(join(process.cwd(), root), { recursive: true, withFileTypes: true })
    .filter((file) => file.isFile() && /\.tsx?$/.test(file.name) && !/\.test\.tsx?$|fixtures\.ts$/.test(file.name))
    .map((file) => relative(process.cwd(), join(file.parentPath, file.name)));
}

describe("the list of modes", () => {
  it("is the only place that names a mode", () => {
    const files = ROOTS.flatMap(sources).filter((file) => !file.startsWith(HOME));
    expect(files.length).toBeGreaterThan(100);
    expect(files.filter((file) => NAMED.test(readFileSync(file, "utf8")))).toEqual([]);
  });

  it("has slugs the database takes, each once, and one takeover mode", () => {
    expect(new Set(words).size).toBe(words.length);
    for (const { slug } of CPU_MODES) expect(slug).toMatch(CPU_MODE_SLUG);
    expect(CPU_MODES.filter((mode) => mode.takeover)).toEqual([takeoverCpuMode()]);
  });
});

describe("a mode nobody has written yet", () => {
  // Only what a new file in this folder would hold.
  const kickOff: CpuMode = {
    ...CPU_MODES[0],
    slug: "tight-ends-first",
    label: "Tight ends first",
    offeredIn: { kinds: ["dynasty-startup"], formats: ["dynasty-ppr-tep"] },
    takeover: false,
    profile: { ...CPU_MODES[0].profile, rookiePicks: { factor: 5, maxShare: 0.5, maxWhileOpen: 9 } },
  };
  const modes = [...CPU_MODES, kickOff];

  it("is offered only where it says", () => {
    expect(offeredCpuModes("dynasty-startup", "dynasty-ppr-tep", modes)).toContain(kickOff);
    expect(offeredCpuModes("dynasty-startup", "dynasty-ppr-std", modes)).not.toContain(kickOff);
    const teams = Array.from({ length: 12 }, (_, i) => ({ seat: i + 1, plan: RANDOM_CPU_PLAN }));
    const dealt = (formatSlug: string) =>
      [...resolveRoomCpu({ roomId: "room", formatSlug, override: null, teams, modes }).plans.values()];
    expect(dealt("dynasty-ppr-tep").filter((slug) => slug === kickOff.slug)).toHaveLength(3);
    expect(dealt("dynasty-ppr-std")).not.toContain(kickOff.slug);
  });

  it("drafts by its own profile with no change to the engine", () => {
    const picks = simulateDraft({
      roomId: "new-mode",
      pool: buildSyntheticPool({ rookieRounds: 4 }),
      format: syntheticFormat(true),
      lineup: dynastyDefaultLineup({ isSuperflex: true }),
      weights: { ...DEFAULT_CPU_WEIGHTS, modes: cpuModeProfiles(modes) },
      planForSeat: (seat) => (seat === 6 ? kickOff.slug : takeoverCpuMode().slug),
    });
    const rookies = (seat: number) => picks.filter((pick) => pick.seat === seat && pick.kind === "rookie_pick").length;
    expect(rookies(6)).toBeGreaterThan(Math.max(rookies(5), rookies(7)));
  });

  it("gets its own admin numbers", () => {
    const paths = modeRules(kickOff).map((rule) => rule.path);
    expect(paths).toHaveLength(modeRules(CPU_MODES[0]).length);
    expect(paths.every((path) => path.startsWith("modes.tight-ends-first."))).toBe(true);
  });

  it("drafts as the takeover mode when a room holds no profile for it", () => {
    const choice = chooseCpuPick({
      roomId: "room", pickNo: 1, seat: 1, pool: buildSyntheticPool(), picks: [], plan: "retired_mode",
      settings: { teams: 12, rounds: 20, lineup: dynastyDefaultLineup({ isSuperflex: true }) },
      format: syntheticFormat(true), weights: DEFAULT_CPU_WEIGHTS,
    });
    expect(choice?.explanation.plan).toBe(takeoverCpuMode().slug);
  });
});
