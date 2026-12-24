import "server-only";

/**
 * The full Game Plan a team review was ordered against. It lives in
 * order_admin_snapshots (service role only), never on the order row, which its
 * customer can read. Both functions take the service role client; a caller that
 * reads must have passed the admin check first.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { JsonColumn } from "@/lib/json-column";
import { currentGroups } from "@/lib/league-blueprint/choice-groups";
import {
  loadChoiceOptions,
  loadLeftoverNames,
  loadMemberChoices,
  readCustomerChoices,
  type ChoiceLeague,
} from "@/lib/league-blueprint/choices-store";
import type { GamePlanChoices } from "@/lib/league-blueprint/choices";
import type { BlueprintView } from "@/lib/league-blueprint/types";
import { insertEvent } from "./orders";

type Client = SupabaseClient<Database>;

/**
 * Called once the order row exists. A failure never fails the order: it is
 * logged and noted on the order for the admin.
 */
export async function saveOrderBlueprintView(
  admin: Client,
  orderId: string,
  view: BlueprintView | null,
): Promise<void> {
  if (!view) return;
  const { error } = await admin
    .from("order_admin_snapshots")
    .upsert(
      { order_id: orderId, blueprint_view: view as unknown as JsonColumn },
      { onConflict: "order_id" },
    );
  if (!error) return;
  console.error("[orders] game plan copy write failed", orderId, error.message);
  await insertEvent(admin, {
    orderId,
    kind: "note",
    actor: "system",
    visible: false,
    title: "Game Plan copy was not saved",
    body: "The order stands. The Game Plan as it was at order time could not be stored.",
  });
}

/** The customer's Game Plan choices as they were when they ordered, in words. */
export type OrderChoices = { title: string; items: string[] }[];

/**
 * Keeps the choices of the person ordering, read through their own session, so
 * a team that is not theirs stores nothing. Never fails the order.
 */
export async function saveOrderChoices(
  admin: Client,
  orderId: string,
  league: ChoiceLeague,
  rosterId: number,
): Promise<void> {
  await storeChoices(admin, orderId, league, rosterId, async () => {
    const member = await loadMemberChoices(admin, league, rosterId);
    if (member.kind === "failed") throw new Error("choices unreadable");
    return member.kind === "ready" ? { choices: member.choices, passes: member.passedKeys.length } : null;
  });
}

/**
 * The same, for an order the admin sets up. The admin's session says nothing
 * about the customer, so their account is named and the team proven to be
 * theirs. The caller has passed the admin check. Never fails the order.
 */
export async function saveOrderChoicesForCustomer(
  admin: Client,
  orderId: string,
  league: ChoiceLeague,
  rosterId: number,
  customerUserId: string,
): Promise<void> {
  await storeChoices(admin, orderId, league, rosterId, () => readCustomerChoices(admin, league, rosterId, customerUserId));
}

async function storeChoices(
  admin: Client,
  orderId: string,
  league: ChoiceLeague,
  rosterId: number,
  read: () => Promise<{ choices: GamePlanChoices; passes: number } | null>,
): Promise<void> {
  try {
    const saved = await read();
    if (!saved) return;
    const options = await loadChoiceOptions(admin, league, rosterId);
    const names = await loadLeftoverNames(admin, saved.choices, options);
    const choices: OrderChoices = currentGroups(saved, options, names, rosterId)
      .filter((g) => g.items.length > 0)
      .map((g) => ({ title: g.title, items: g.items.map((i) => i.label) }));
    if (choices.length === 0) return;
    const { error } = await admin
      .from("order_admin_snapshots")
      .upsert({ order_id: orderId, game_plan_choices: choices }, { onConflict: "order_id" });
    if (error) throw new Error(error.message);
  } catch (err) {
    console.error("[orders] game plan choices write failed", orderId, err instanceof Error ? err.message : err);
    await insertEvent(admin, {
      orderId,
      kind: "note",
      actor: "system",
      visible: false,
      title: "Game Plan choices were not saved",
      body: "The order stands. The customer may have set choices for this team, and they could not be stored with it.",
    });
  }
}

/** Null when the customer had none. "unavailable" when the read failed. */
export async function loadOrderChoices(admin: Client, orderId: string): Promise<OrderChoices | "unavailable" | null> {
  const { data, error } = await admin
    .from("order_admin_snapshots")
    .select("game_plan_choices")
    .eq("order_id", orderId)
    .maybeSingle();
  if (error) {
    console.error("[orders] game plan choices read failed", orderId, error.message);
    return "unavailable";
  }
  return (data?.game_plan_choices as unknown as OrderChoices | null | undefined) ?? null;
}

/**
 * `legacy` is context.blueprint.view, present only on an order the backfill has
 * not moved yet. Null when no copy was stored, "unavailable" when the read failed.
 */
export async function loadOrderBlueprintView(
  admin: Client,
  orderId: string,
  legacy?: BlueprintView | null,
): Promise<BlueprintView | "unavailable" | null> {
  const { data, error } = await admin
    .from("order_admin_snapshots")
    .select("blueprint_view")
    .eq("order_id", orderId)
    .maybeSingle();
  if (error) {
    console.error("[orders] game plan copy read failed", orderId, error.message);
    return legacy ?? "unavailable";
  }
  return (data?.blueprint_view as unknown as BlueprintView | undefined) ?? legacy ?? null;
}
