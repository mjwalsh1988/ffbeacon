import "server-only";

/**
 * One member's own Game Plan advice, beside the shared plan.
 *
 * The shared row (league_blueprint_cache) is read by every reader, the grade
 * teaser, the share picture and the review snapshot, so nothing personal is
 * ever written there. This file keeps the advice parts alone in
 * game_plan_personal_results (service role only) and lays them over the shared
 * view at read time. The grade, standing, ranks and values on the page are
 * always the shared row's.
 *
 * COST. A member with no choices, and no pass on a deal their plan shows, gets
 * the shared view and no read here. Otherwise two small reads: the stored
 * result is used while its fingerprint matches, and one build runs when it does
 * not. A failed read builds and stores nothing. A build claims the same per-reader slot a shared rebuild does.
 */

import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { JsonColumn } from "@/lib/json-column";
import type { LeagueContext } from "@/lib/league-format-resolution";
import { coalesce } from "@/lib/request-coalesce";
import { adviceFor, choicesKey, isEmptyChoices, type GamePlanChoices } from "./choices";
import { isDynastyLeague } from "./choices-store";
import { buildPersonalView, type LoadBlueprintArgs } from "./data";
import { claimBlueprintBuildSlot } from "./rate-limit";
import type { BlueprintView } from "./types";

type Client = SupabaseClient<Database>;

/** Bump when a stored personal result should be rebuilt. */
export const PERSONAL_MODEL_VERSION = 2;

type AdviceKey = "calls" | "activity" | "buys" | "priorities" | "strategy" | "partners" | "directionNotInDeals";

/** The parts of a plan a choice may change, and the players those parts name. */
export type PersonalAdvice = Pick<BlueprintView, AdviceKey | "players">;

export function adviceOf(view: BlueprintView): PersonalAdvice {
  return {
    calls: view.calls,
    activity: view.activity,
    buys: view.buys,
    priorities: view.priorities,
    strategy: view.strategy,
    partners: view.partners,
    players: view.players,
    ...(view.directionNotInDeals ? { directionNotInDeals: true } : {}),
  };
}

/** Pure: the shared plan with the member's advice laid over it. */
export function withAdvice(shared: BlueprintView, advice: PersonalAdvice): BlueprintView {
  // The shared row's own player entries win, so a value never differs.
  return { ...shared, ...advice, players: { ...advice.players, ...shared.players } };
}

/** Pure: changes when the shared row, the choices or the passes change. */
export function personalFingerprint(
  shared: { fingerprint: string; generatedAt: string },
  choices: GamePlanChoices,
  passedKeys: readonly string[],
): string {
  return createHash("sha1")
    .update(
      JSON.stringify([
        PERSONAL_MODEL_VERSION,
        shared.fingerprint,
        shared.generatedAt,
        choicesKey(choices),
        [...passedKeys].sort(),
      ]),
    )
    .digest("hex");
}

/** Pure: does the shared plan show a deal this member passed on? */
export function showsPassedDeal(view: BlueprintView, passedKeys: readonly string[]): boolean {
  const passed = new Set(passedKeys);
  return view.strategy.some((e) => e.card?.key !== undefined && passed.has(e.card.key));
}

type Key = { userId: string; leagueRowId: string; rosterId: number; source: string };

/** Which shared row this is, without its view: the page has read that already. */
async function readSharedStamp(
  admin: Client,
  key: Key,
  season: string,
): Promise<{ fingerprint: string; generatedAt: string } | null> {
  const { data, error } = await admin
    .from("league_blueprint_cache")
    .select("fingerprint, generated_at")
    .eq("league_id", key.leagueRowId)
    .eq("roster_id", key.rosterId)
    .eq("season", season)
    .eq("source", key.source)
    .maybeSingle();
  if (error) throw new Error(`league_blueprint_cache stamp read failed: ${error.message}`);
  return data ? { fingerprint: data.fingerprint, generatedAt: data.generated_at } : null;
}

/** Null when nothing is stored. A failed read throws, so a good row is never built over. */
async function readPersonal(admin: Client, key: Key): Promise<{ fingerprint: string; advice: PersonalAdvice } | null> {
  const { data, error } = await admin
    .from("game_plan_personal_results")
    .select("fingerprint, advice")
    .eq("user_id", key.userId)
    .eq("league_id", key.leagueRowId)
    .eq("roster_id", key.rosterId)
    .eq("source", key.source)
    .maybeSingle();
  if (error) throw new Error(`game_plan_personal_results read failed: ${error.message}`);
  if (!data) return null;
  return { fingerprint: data.fingerprint, advice: data.advice as unknown as PersonalAdvice };
}

async function writePersonal(admin: Client, key: Key, fingerprint: string, advice: PersonalAdvice): Promise<void> {
  const { error } = await admin.from("game_plan_personal_results").upsert(
    {
      user_id: key.userId,
      league_id: key.leagueRowId,
      roster_id: key.rosterId,
      source: key.source,
      fingerprint,
      advice: advice as unknown as JsonColumn,
      generated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,league_id,roster_id,source" },
  );
  // The member still gets the plan that was just built.
  if (error) console.error("[game-plan-personal] write failed", key.leagueRowId, key.rosterId, error.message);
}

export type PersonalPlan =
  /** Nothing of theirs changes this plan. */
  | { kind: "standard" }
  | { kind: "personal"; view: BlueprintView }
  /** They have choices, and this is the standard plan because the build did not run. */
  | { kind: "unavailable"; reason: "rate-limited" | "failed" };

/**
 * The member's own version of a plan the page has just loaded.
 *
 * The caller has proven the team is the member's (choices-store.ts). `shared`
 * is the view the page holds, and `current` is false when that view is an old
 * one shown because a rebuild was refused: nothing is built or stored on top
 * of it then.
 */
export async function loadPersonalPlan(args: {
  admin: Client;
  league: LoadBlueprintArgs["league"];
  rosterId: number;
  season: string;
  context: LeagueContext;
  shared: BlueprintView;
  current: boolean;
  userId: string;
  choices: GamePlanChoices;
  passedKeys: string[];
}): Promise<PersonalPlan> {
  const { admin, league, rosterId, season, context, shared, userId, choices, passedKeys } = args;
  if (isEmptyChoices(choices) && !showsPassedDeal(shared, passedKeys)) return { kind: "standard" };
  const key = { userId, leagueRowId: league.id, rosterId, source: context.sourceSlug };
  try {
    const row = await readSharedStamp(admin, key, season);
    if (!row) return { kind: "unavailable", reason: "failed" };
    const fingerprint = personalFingerprint(row, choices, passedKeys);
    const stored = await readPersonal(admin, key);
    if (stored?.fingerprint === fingerprint) return { kind: "personal", view: withAdvice(shared, stored.advice) };
    if (!args.current) return { kind: "unavailable", reason: "failed" };

    if (!(await claimBlueprintBuildSlot())) return { kind: "unavailable", reason: "rate-limited" };
    // The member's id is in the key: two readers never share one of these.
    const advice = await coalesce(`game-plan-personal:${userId}:${league.id}:${rosterId}:${fingerprint}`, async () => {
      const built = await buildPersonalView(
        { admin, league, rosterId, context, season, now: new Date() },
        { advice: adviceFor(choices, isDynastyLeague(league)), passedKeys },
      );
      const parts = adviceOf(built);
      await writePersonal(admin, key, fingerprint, parts);
      return parts;
    });
    return { kind: "personal", view: withAdvice(shared, advice) };
  } catch (err) {
    console.error("[game-plan-personal] build failed", league.id, rosterId, err instanceof Error ? err.message : err);
    return { kind: "unavailable", reason: "failed" };
  }
}
