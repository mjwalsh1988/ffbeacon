"use server";

/**
 * Save one change to a member's Game Plan choices.
 *
 * One action for both places the panel appears (the Game Plan and Trade Ideas),
 * so there is one set of checks. In order: the shape, a suspended account, the
 * league, the account's right to this team (choices-store.ts choicesAccess: signed
 * in, entitled, and the team proven to be theirs), the save limit, then the ids
 * against the league as stored. Nothing in the request is taken as proof of who
 * is asking or whose team it is.
 *
 * The choices are written with the service role client, behind all of the above.
 * The passes are written with the reader's own session client.
 */

import { z } from "zod";
import { suspendedRefusal } from "@/lib/account-tracking/reader-access";
import {
  applyChange,
  EMPTY_CHOICES,
  listLength,
  MAX_CHOICES_PER_LIST,
  MAX_PICK_KEYS_LENGTH,
  type ChoiceChange,
  type GamePlanChoices,
} from "@/lib/league-blueprint/choices";
import {
  choicesAccess,
  loadChoiceOptions,
  loadMemberChoices,
  writeChoices,
  type ChoiceLeague,
  type ChoiceOptions,
} from "@/lib/league-blueprint/choices-store";
import { BLUEPRINT_POSITIONS } from "@/lib/league-blueprint/default-settings";
import { isFrozenSeason } from "@/lib/league-blueprint/league-kind";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { clearDeclines, recordDecline } from "@/lib/trade-finder-declines";
import { isValidSuggestionKey } from "@/lib/trade-finder/fingerprint";

const SAVES_PER_MINUTE = 30;

const kind = z.enum(["add", "remove"]);
const itemSchema = z.union([
  z.object({ kind, list: z.enum(["never-trade-player", "never-target"]), id: z.string().uuid() }),
  z.object({ kind, list: z.literal("never-trade-pick"), id: z.string().regex(/^pick:\d{4}:\d{1,2}:\d{1,3}$/) }),
  z.object({ kind, list: z.literal("never-trade-with"), id: z.string().regex(/^[1-9]\d{0,2}$/) }),
  z.object({ kind, list: z.literal("want-position"), id: z.enum(BLUEPRINT_POSITIONS as [string, ...string[]]) }),
]);
const inputSchema = z.object({
  sleeperLeagueId: z.string().regex(/^\d{1,20}$/),
  rosterId: z.number().int().min(1).max(999),
  change: z.union([
    itemSchema,
    z.object({ kind: z.literal("direction"), direction: z.enum(["compete", "rebuild"]).nullable() }),
    z.object({ kind: z.literal("pass"), key: z.string().refine(isValidSuggestionKey) }),
    z.object({ kind: z.literal("restore-passes") }),
    z.object({ kind: z.literal("reset") }),
  ]),
});

export type SaveChoiceInput = { sleeperLeagueId: string; rosterId: number; change: ChoiceChange };

export type SaveChoiceResult =
  | { ok: true; choices: GamePlanChoices; passes: number }
  /** `stored` is what is saved now, when part of the change went through. */
  | { ok: false; error: string; stored?: { choices: GamePlanChoices; passes: number } };

const ACCESS_ERROR = {
  "signed-out": "Sign in to save choices for your team.",
  "not-member": "These choices are part of Beacon Plus.",
  "not-own-team": "You can set choices for your own team only.",
  "unknown-team":
    "We could not tell which team in this league is yours. Save your Sleeper username in My Beacon, then try again.",
  "access-unread": "We could not check your membership right now. Nothing was saved. Try again in a minute.",
  "team-unread": "We could not check which team is yours just now. Nothing was saved. Try again in a minute.",
} as const;

const NOT_SAVED = "That was not saved. Try again.";
const PASSES_KEPT = "Your choices were cleared, but the trade ideas you passed on were not. Try again.";
const refuse = (error: string): SaveChoiceResult => ({ ok: false, error });

/** Why an addition is not allowed in this league, or null when it is. */
function badAddition(change: ChoiceChange, options: ChoiceOptions, rosterId: number): string | null {
  if (change.kind === "direction") {
    return change.direction && !options.isDynasty ? "A direction can be set in dynasty leagues only." : null;
  }
  if (change.kind !== "add") return null;
  switch (change.list) {
    case "never-trade-player":
      return options.players.some((p) => p.id === change.id && p.rosterId === rosterId)
        ? null
        : "That player is not on your team.";
    case "never-trade-pick":
      return options.picks.some((p) => p.key === change.id) ? null : "That draft pick is not yours.";
    case "never-target":
      return options.players.some((p) => p.id === change.id && p.rosterId !== rosterId)
        ? null
        : "That player is not on another team in this league.";
    case "never-trade-with":
      return options.teams.some((t) => String(t.rosterId) === change.id) ? null : "That team is not in this league.";
    case "want-position":
      return options.positions.some((p) => p === change.id) ? null : "This league does not start that position.";
  }
}

export async function saveGamePlanChoice(raw: SaveChoiceInput): Promise<SaveChoiceResult> {
  const parsed = inputSchema.safeParse(raw);
  if (!parsed.success) return refuse(NOT_SAVED);
  const { sleeperLeagueId, rosterId } = parsed.data;
  const change = parsed.data.change as ChoiceChange;

  const suspended = await suspendedRefusal();
  if (suspended) return refuse(suspended);

  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("leagues")
      .select("id, sleeper_league_id, season, status, roster_positions, metadata")
      .eq("sleeper_league_id", sleeperLeagueId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return refuse("That league was not found.");
    const league: ChoiceLeague = data;

    const access = await choicesAccess(league.id, rosterId);
    if (!access.ok) return refuse(ACCESS_ERROR[access.reason]);
    if (isFrozenSeason(String(league.season ?? ""))) {
      return refuse("This season is over, so its plan does not change.");
    }
    if (!(await claimRateLimitSlot({ bucket: "game-plan-choices", max: SAVES_PER_MINUTE, windowSeconds: 60 }))) {
      return refuse("That is a lot of changes in one minute. Give it a moment and try again.");
    }

    const session = await createClient();
    const { userId } = access;
    if (change.kind === "add" || change.kind === "direction") {
      const bad = badAddition(change, await loadChoiceOptions(admin, league, rosterId), rosterId);
      if (bad) return refuse(bad);
    }
    // Twice, because another tab can save between the read and the write. The
    // change is then redone on what that tab stored.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      // Read before anything is written, so a failed read is a plain "not saved"
      // and the count handed back is never a guess.
      const saved = await loadMemberChoices(admin, league, rosterId, access);
      if (saved.kind !== "ready") return refuse(NOT_SAVED);
      const passes = saved.passedKeys.length;
      if (change.kind === "pass") {
        if (!(await recordDecline(session, { userId, sleeperLeagueId, suggestionKey: change.key }))) {
          return refuse(NOT_SAVED);
        }
        const again = saved.passedKeys.includes(change.key);
        return { ok: true, choices: saved.choices, passes: again ? passes : passes + 1 };
      }
      if (change.kind === "restore-passes") {
        if (!(await clearDeclines(session, { userId, sleeperLeagueId }))) return refuse(NOT_SAVED);
        return { ok: true, choices: saved.choices, passes: 0 };
      }
      const next = change.kind === "reset" ? EMPTY_CHOICES : applyChange(saved.choices, change);
      if (change.kind === "add" && listLength(next, change.list) > MAX_CHOICES_PER_LIST) {
        return refuse(`That list holds ${MAX_CHOICES_PER_LIST}. Remove one to add another.`);
      }
      if (change.kind === "add" && next.neverTradePickKeys.join(",").length > MAX_PICK_KEYS_LENGTH) {
        return refuse("Your list of draft picks is too long. Remove one, then try again.");
      }
      // A reset keeps an empty row, so last season's choices do not come back.
      if (!(await writeChoices(admin, { userId, leagueRowId: league.id, rosterId }, next, saved.version))) continue;
      if (change.kind !== "reset") return { ok: true, choices: next, passes };
      // Passes cannot be brought back, so they go only once the choices are cleared.
      if (await clearDeclines(session, { userId, sleeperLeagueId })) return { ok: true, choices: next, passes: 0 };
      return { ok: false, error: PASSES_KEPT, stored: { choices: next, passes } };
    }
    return refuse(NOT_SAVED);
  } catch (err) {
    console.error("[game-plan-choices] save failed", err instanceof Error ? err.message : err);
    return refuse(NOT_SAVED);
  }
}
