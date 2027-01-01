/**
 * Everything the app asks about computer team modes.
 *
 * The modes themselves are in list.ts. To add one: write its file in this folder and
 * add it to that list. The engine, the lobby, the API check, the admin page and the
 * words on the site read the list.
 * The database takes any slug of the right shape. modes-guard.test.ts fails when
 * another file names a mode by hand.
 *
 * "Random" is a choice for a team, not a mode: the start of the draft turns it into
 * one (dealCpuModes in cpu-plans.ts). Pure and safe in the browser.
 */

import type { DraftKindSlug } from "../types";
import { CPU_MODES } from "./list";
import type { CpuMode, CpuModeLook, CpuModeProfile } from "./types";

export { CPU_MODES };

/** The stored word for a team that gets a mode at random when the draft starts. */
export const RANDOM_CPU_PLAN = "mix";
export const RANDOM_CPU_LABEL = "Random";
const RANDOM_LOOK: CpuModeLook = "dashed";

/** Checked by the database too (migration 0476). */
export const CPU_MODE_SLUG = /^[a-z][a-z0-9_-]{0,31}$/;

/** For the room setup page. */
export const RANDOM_MODE_NOTE =
  "Each computer team gets a random mode when the draft starts. You can choose a mode for any of them in the lobby.";

/** What random does with the modes that declare a fewest or most. Empty when none does. */
export function dealLimitNote(modes: readonly CpuMode[] = CPU_MODES): string {
  return modes
    .flatMap(({ label, inRandomDeal, dealLimits: { min, max } = {} }) => {
      if (!inRandomDeal) return [];
      const parts = [
        ...(min ? [`makes at least ${min} of them ${label}`] : []),
        ...(max === undefined ? [] : [`never takes the ${label} count past ${max}`]),
      ];
      return parts.length ? [`With two or more computer teams, random ${parts.join(" and ")}.`] : [];
    })
    .join(" ");
}

export function getCpuMode(slug: string | null | undefined): CpuMode | null {
  return CPU_MODES.find((mode) => mode.slug === slug) ?? null;
}

/** The modes a room may give its computer teams. No format means every format. */
export function offeredCpuModes(
  kind: DraftKindSlug,
  formatSlug?: string,
  modes: readonly CpuMode[] = CPU_MODES,
): CpuMode[] {
  return modes.filter(
    ({ offeredIn }) =>
      offeredIn.kinds.includes(kind) &&
      (formatSlug === undefined || offeredIn.formats === "all" || offeredIn.formats.includes(formatSlug)),
  );
}

/**
 * The mode for a team the computer takes over mid-draft, and for a timeout pick. Pass
 * the room's draft kind: kind-calls.test.ts fails when app code leaves it out.
 */
export function takeoverCpuMode(kind: DraftKindSlug = "dynasty-startup"): CpuMode {
  const offered = offeredCpuModes(kind);
  const mode = offered.find((candidate) => candidate.takeover) ?? offered[0];
  if (!mode) throw new Error(`no computer mode for draft kind ${kind}`);
  return mode;
}

/** Random or any registered mode. offeredCpuModes says which ones a room may use. */
export function isCpuPlan(value: unknown): value is string {
  return value === RANDOM_CPU_PLAN || (typeof value === "string" && getCpuMode(value) !== null);
}

/** The words for a stored choice. A mode that no longer exists has no name to show. */
export function cpuPlanLabel(plan: string): string {
  return plan === RANDOM_CPU_PLAN ? RANDOM_CPU_LABEL : (getCpuMode(plan)?.label ?? "Computer");
}

export function cpuPlanLook(plan: string): CpuModeLook {
  return plan === RANDOM_CPU_PLAN ? RANDOM_LOOK : (getCpuMode(plan)?.look ?? "plain");
}

/**
 * Every registered profile by slug, as a room freezes them. Each is its own copy: a mode
 * written by spreading another one shares its groups of numbers, and a change to one
 * would move both.
 */
export function cpuModeProfiles(modes: readonly CpuMode[] = CPU_MODES): Record<string, CpuModeProfile> {
  return Object.fromEntries(modes.map((mode) => [mode.slug, structuredClone(mode.profile)]));
}

export type { CpuMode, CpuModeLook, CpuModeProfile, LineupStage } from "./types";
