"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { LookupResult } from "@/components/admin/lookup-form";
import { requireAdmin } from "@/lib/admin-auth";
import {
  extendAccess,
  findAccountByEmail,
  grantFreeAccess,
  removeAccess,
  setCardBlock,
  setMemberRenewal,
  setMemberRenewalPlan,
  type AdminResult,
} from "@/lib/membership/admin";
import { CANCEL_SCOPES } from "@/lib/membership/waiting-renewal";
import { createAdminClient } from "@/lib/supabase/server";

/**
 * Every admin membership action. Each calls requireAdmin first, then validates,
 * then acts. None of them moves money.
 */

const BASE = "/admin/membership";

const userId = z.string().uuid("That account was not found.");
const note = z
  .string()
  .trim()
  .max(2000, "Keep the note under 2,000 characters.")
  .optional()
  .transform((value) => value || null);

const date = z
  .string()
  .regex(/^20\d{2}-\d{2}-\d{2}$/, "Enter a date.")
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
  }, "Enter a real date.");

const lengthSchema = z.discriminatedUnion("length", [
  z.object({ length: z.literal("month") }),
  z.object({ length: z.literal("year") }),
  z.object({
    length: z.literal("season"),
    seasonYear: z.number({ message: "Choose a season." }).int().min(2026).max(2099),
  }),
  z.object({ length: z.literal("until"), endsOn: date }),
  z.object({ length: z.literal("custom"), startsOn: date, endsOn: date }),
]);

const whoSchema = z.union([
  z.object({ userId }),
  z.object({ email: z.string().trim().email("Enter the account's full email address.").max(254) }),
]);

const extendSchema = z.discriminatedUnion("by", [
  z.object({
    by: z.literal("days"),
    days: z
      .number({ message: "Enter a number of days." })
      .int("Enter whole days.")
      .min(1, "Enter at least 1 day.")
      .max(1100, "Enter 1,100 days or fewer."),
  }),
  z.object({ by: z.literal("date"), endsOn: date }),
]);

const removeSchema = z.object({
  userId,
  periodId: z.union([z.literal("all"), z.string().uuid("That period was not found.")]),
  note,
});
const renewalSchema = z.object({
  userId,
  on: z.boolean(),
  /** Which renewal to turn off, when a season pass renewal waits beside monthly. */
  scope: z.enum(CANCEL_SCOPES).default("current"),
  note,
});
const cardBlockSchema = z.object({
  userId,
  allowed: z.boolean(),
  /** The lost chargebacks the page showed. */
  disputes: z.array(z.string().max(255)).max(100),
  note,
});
const planSchema = z.object({ userId, plan: z.enum(["monthly", "season", "yearly"]), note });

const invalid = (error: z.ZodError): AdminResult => ({
  ok: false,
  error: error.issues[0]?.message ?? "Check the form and try again.",
});

/** Run one change, turn a thrown failure into words and refresh the pages. */
async function act(id: string, work: () => Promise<AdminResult>): Promise<AdminResult> {
  let result: AdminResult;
  try {
    result = await work();
  } catch (err) {
    console.error("[membership] admin action failed", id, err instanceof Error ? err.message : err);
    result = { ok: false, error: "Something failed. Reload the page to see where this member stands." };
  }
  revalidatePath(BASE);
  revalidatePath(`${BASE}/${id}`);
  return result;
}

/** The member's page for an email address (components/admin/lookup-form.tsx). */
export async function findMemberAction(raw: unknown): Promise<LookupResult> {
  await requireAdmin(BASE);
  const email = z.string().trim().email().max(254).safeParse(raw);
  if (!email.success) return { error: "Enter the account's full email address." };
  const found = await findAccountByEmail(createAdminClient(), email.data);
  if (found.ok) return { href: `${BASE}/${found.userId}` };
  return {
    error:
      found.reason === "none"
        ? "No member found. No account has that email address."
        : found.error,
  };
}

export async function grantMembershipAction(raw: unknown): Promise<AdminResult> {
  const { userId: adminId } = await requireAdmin(BASE);
  const who = whoSchema.safeParse(raw);
  if (!who.success) return { ok: false, error: "Enter the account's full email address." };
  const length = lengthSchema.safeParse(raw);
  if (!length.success) return invalid(length.error);
  const text = z.object({ note }).safeParse(raw);
  if (!text.success) return invalid(text.error);

  const admin = createAdminClient();
  let target: string;
  if ("userId" in who.data) {
    target = who.data.userId;
  } else {
    const found = await findAccountByEmail(admin, who.data.email);
    if (!found.ok) return { ok: false, error: found.error };
    target = found.userId;
  }
  return act(target, () =>
    grantFreeAccess(admin, { userId: target, adminId, note: text.data.note }, length.data),
  );
}

export async function extendMembershipAction(raw: unknown): Promise<AdminResult> {
  const { userId: adminId } = await requireAdmin(BASE);
  const who = z.object({ userId, note }).safeParse(raw);
  if (!who.success) return invalid(who.error);
  const how = extendSchema.safeParse(raw);
  if (!how.success) return invalid(how.error);
  return act(who.data.userId, () =>
    extendAccess(createAdminClient(), { ...who.data, adminId }, how.data),
  );
}

export async function removeMembershipAction(raw: unknown): Promise<AdminResult> {
  const { userId: adminId } = await requireAdmin(BASE);
  const parsed = removeSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error);
  const { periodId, ...change } = parsed.data;
  return act(change.userId, () =>
    removeAccess(createAdminClient(), { ...change, adminId }, periodId),
  );
}

export async function setMembershipRenewalAction(raw: unknown): Promise<AdminResult> {
  const { userId: adminId } = await requireAdmin(BASE);
  const parsed = renewalSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error);
  const { on, scope, ...change } = parsed.data;
  return act(change.userId, () =>
    setMemberRenewal(createAdminClient(), { ...change, adminId }, on, scope),
  );
}

/** Allow card payments after a lost chargeback, or turn them back off. */
export async function setMembershipCardBlockAction(raw: unknown): Promise<AdminResult> {
  const { userId: adminId } = await requireAdmin(BASE);
  const parsed = cardBlockSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error);
  const { allowed, disputes, ...change } = parsed.data;
  return act(change.userId, () =>
    setCardBlock(createAdminClient(), { ...change, adminId }, allowed, disputes),
  );
}

export async function changeMembershipPlanAction(raw: unknown): Promise<AdminResult> {
  const { userId: adminId } = await requireAdmin(BASE);
  const parsed = planSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error);
  const { plan, ...change } = parsed.data;
  return act(change.userId, () =>
    setMemberRenewalPlan(createAdminClient(), { ...change, adminId }, plan),
  );
}
