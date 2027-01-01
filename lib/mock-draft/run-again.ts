/**
 * Owns "Run it again": the setup page address that names a finished room, the
 * path sign in returns to, and what of that room's settings goes into the form.
 * Settings only, with the mode of each computer team by its place in the order:
 * never a room name, a person, a team name, a code or an id. Every
 * value is checked again against what a new room would accept today, because a
 * limit or a format can change after a draft finishes. Pure. The room itself is
 * read in server/run-again.ts.
 */

import { safeRedirectPath } from "@/lib/safe-redirect";
import { offeredCpuModes, RANDOM_CPU_PLAN } from "./cpu-modes";
import { validateRoomSettings, type ValidateRoomSettingsOptions } from "./settings";
import type { CpuPlan, DraftKindSlug, RoomSettings, Seat } from "./types";

type Carried = Omit<RoomSettings, "roomName" | "draftKind">;

export type RunAgainSettings = Partial<Carried> & {
  /** The finished room's format is not offered now. */
  formatMissing?: true;
  /** Other settings that are not allowed now, so they take the usual value. */
  notAllowed?: (keyof Carried)[];
  /** Each team's computer mode, first team first. Left out when every one is random. */
  cpuPlans?: CpuPlan[];
  /** The finished room could not be read just now. */
  unread?: true;
};

type Query = Readonly<Record<string, string | string[] | undefined>>;

/** The same shape as a room code on the server. */
const CODE = /^[0-9a-z]{10}$/;

/** The setup address for the sign in return path, with a well formed code only. */
export function runAgainReturnPath(query: Query): string {
  const from = query.from;
  const search = typeof from === "string" && CODE.test(from) ? `?from=${from}` : "";
  return safeRedirectPath(`/mock-draft/new${search}`, "/mock-draft/new");
}

export function runAgainHref(code: string): string {
  return `/mock-draft/new?from=${encodeURIComponent(code)}`;
}

/** How the computer drafts, as a room stores it today. */
export function carriedComputerSettings({ cpuAutopick, cpuPickSpeedSeconds }: RoomSettings) {
  return { cpuAutopick, cpuPickSpeedSeconds };
}

/** The mode of each computer team by place. A person's place holds random, so it says nothing. */
export function seatCpuPlans(seats: readonly Pick<Seat, "seat" | "occupant" | "cpuPlan">[]): CpuPlan[] {
  return [...seats]
    .sort((a, b) => a.seat - b.seat)
    .map(({ occupant, cpuPlan }) => (occupant === "computer" && cpuPlan ? cpuPlan : RANDOM_CPU_PLAN));
}

type PlanRoom = { draftKind: DraftKindSlug; formatSlug: string; teams: number };

/** One mode for each team of a new room. Anything not offered there is random. Takes untrusted input. */
export function fillCpuPlans(plans: unknown, { draftKind, formatSlug, teams }: PlanRoom): CpuPlan[] {
  const offered = offeredCpuModes(draftKind, formatSlug);
  return Array.from({ length: teams }, (_, i) => {
    const plan: unknown = Array.isArray(plans) ? plans[i] : undefined;
    return offered.find((mode) => mode.slug === plan)?.slug ?? RANDOM_CPU_PLAN;
  });
}

/** Modes from the finished draft that the new room cannot use, and why. */
export interface LostCpuPlans {
  /** The room does not offer it, so that team is random. */
  notOffered: number;
  /** It was set on a team past the new team count. */
  noTeam: number;
}

export function lostCpuPlans(plans: readonly CpuPlan[], room: PlanRoom): LostCpuPlans {
  const filled = fillCpuPlans(plans, room);
  const lost = plans.flatMap((plan, i) => (plan !== RANDOM_CPU_PLAN && filled[i] !== plan ? [i] : []));
  const notOffered = lost.filter((i) => i < room.teams).length;
  return { notOffered, noTeam: lost.length - notOffered };
}

export function runAgainPrefill(
  room: RoomSettings,
  cpuPlans: readonly CpuPlan[],
  {
    kind,
    formats,
    savedFormatSlug,
  }: Pick<ValidateRoomSettingsOptions, "kind" | "formats"> & { savedFormatSlug: string | null },
): RunAgainSettings {
  const kept: Partial<Carried> = {
    formatSlug: room.formatSlug,
    teams: room.teams,
    rounds: room.rounds,
    lineup: room.lineup,
    draftOrder: room.draftOrder,
    // The choice of random or by hand. The order of the teams is never carried.
    seatOrder: room.seatOrder,
    pickTimerSeconds: room.pickTimerSeconds,
    ...carriedComputerSettings(room),
    rookiePicks: room.rookiePicks,
    rookieRounds: room.rookieRounds,
    watch: room.watch,
    chat: room.chat,
  };
  const offered = (slug: string | null) => formats.find((format) => format.slug === slug)?.slug;
  // The format the form chooses when none is carried, so the lineup is checked against it.
  const usual = offered(savedFormatSlug) ?? offered(kind.defaults.formatSlug) ?? formats[0]?.slug;
  const dropped = new Set<keyof Carried>();
  // One setting falling back can make another one fail, so it is checked until nothing changes.
  for (;;) {
    const checked = validateRoomSettings(
      { ...kept, formatSlug: kept.formatSlug ?? usual },
      { kind, formats, memberName: "" },
    );
    if (checked.ok) break;
    const bad = checked.errors.flatMap(({ field }) => (field !== null && field in kept ? [field as keyof Carried] : []));
    if (bad.length === 0) break;
    for (const field of bad) {
      delete kept[field];
      dropped.add(field);
    }
  }
  // With no format list at all, nothing is known to be gone.
  const formatMissing = dropped.delete("formatSlug") && formats.length > 0;
  return {
    ...kept,
    ...(cpuPlans.some((plan) => plan !== RANDOM_CPU_PLAN) ? { cpuPlans: [...cpuPlans] } : {}),
    ...(formatMissing ? { formatMissing: true as const } : {}),
    ...(dropped.size > 0 ? { notAllowed: [...dropped] } : {}),
  };
}
