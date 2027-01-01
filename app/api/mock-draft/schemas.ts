/**
 * What each mock draft route accepts in its body.
 *
 * Every object is strict, so a field that is not listed refuses the request. The
 * limits here are wide: they stop junk before any work. The room service checks the
 * exact rules and answers in words that name the setting.
 */

import { z } from "zod";
import { TRAY_STOPS } from "@/lib/mock-draft/server/member-view";
import { isCpuPlan } from "@/lib/mock-draft/cpu-modes";
import { LINEUP_SLOT_KEYS } from "@/lib/mock-draft/types";

const text = (max: number) => z.string().max(max);
const count = (max: number) => z.number().int().min(0).max(max);
const boardId = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);

/** 16 teams, 30 rounds. */
const pickNo = z.number().int().min(1).max(480);
const seat = z.number().int().min(1).max(16);
const entryId = text(38);
const personName = text(200);
const teamName = text(200).nullable();
const cpuPlan = text(32).refine(isCpuPlan);

export const nothing = z.strictObject({});

const lineup = z.strictObject(
  Object.fromEntries(LINEUP_SLOT_KEYS.map((key) => [key, count(20)])) as Record<
    (typeof LINEUP_SLOT_KEYS)[number],
    ReturnType<typeof count>
  >,
);

const liveSettings = {
  pickTimerSeconds: count(3600).nullable().optional(),
  cpuAutopick: z.boolean().optional(),
  cpuPickSpeedSeconds: count(60).optional(),
};
export const liveSettingsBody = z.strictObject(liveSettings);

/** A setting left out keeps its default, or in the lobby what it is now. */
export const roomSettingsBody = z.strictObject({
  ...liveSettings,
  roomName: text(200).optional(),
  draftKind: text(40).optional(),
  formatSlug: text(64).optional(),
  teams: count(100).optional(),
  rounds: count(100).optional(),
  lineup: lineup.optional(),
  draftOrder: text(20).optional(),
  seatOrder: text(20).optional(),
  rookiePicks: z.boolean().optional(),
  rookieRounds: count(20).optional(),
  watch: text(20).optional(),
  chat: z.boolean().optional(),
});

/**
 * A new room. cpuPlans holds a mode for each team in order, from "Run it again". Any
 * text is let in: a mode that is gone gives a random one, not a refusal.
 */
export const newRoomBody = roomSettingsBody.extend({ cpuPlans: z.array(text(40)).max(16).optional() });

export const pickBody = z.strictObject({ pickNo, entryId });
export const pickNoBody = z.strictObject({ pickNo });

export const takeSeatBody = z.strictObject({
  seat,
  displayName: personName.optional(),
  teamName: teamName.optional(),
});
export const renameSeatBody = z.strictObject({
  displayName: personName.optional(),
  teamName: teamName.optional(),
});
/** The name on the member's public draft card. */
export const shareBody = z.strictObject({ name: personName });
/** A seat and the name the owner's screen showed in it. */
export const namedSeatBody = z.strictObject({ seat, displayName: personName.min(1) });
export const autopickBody = z.strictObject({ seat, autopick: z.boolean() });
export const planBody = z.strictObject({ seat, plan: cpuPlan });
export const seatOrderBody = z.strictObject({ from: z.array(seat).min(1).max(16) });

export const queueBody = z.strictObject({ queue: z.array(entryId).max(500) });

export const listOrderBody = z.discriminatedUnion("id", [
  z.strictObject({ id: z.literal("values"), formatSlug: text(64).nullable() }),
  z.strictObject({ id: z.literal("adp") }),
  z.strictObject({ id: z.literal("name") }),
  z.strictObject({ id: z.literal("my_board"), boardId }),
  z.strictObject({ id: z.literal("staff_board"), boardId }),
]);

export const viewSettingsBody = z.strictObject({
  picks: z.enum(["all", "before_mine", "off"]).optional(),
  chat: z.enum(["all", "when_closed", "off"]).optional(),
  clock: z.boolean().optional(),
  shortcut: z.boolean().optional(),
  confirmDraft: z.boolean().optional(),
  trayStop: z.enum(TRAY_STOPS).optional(),
});
