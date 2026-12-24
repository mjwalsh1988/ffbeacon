import "server-only";

/**
 * Who may set Game Plan choices, and reading and writing them.
 *
 * Owner rules 2026-12-23 (docs/beacon-plus-plan.md, "Game Plan customizations"):
 * a choice is set, read and applied for the account's OWN team only. Every
 * caller goes through choicesAccess, which asks three things on the server:
 * signed in, entitled (a member or an admin, or anyone signed in while the Game
 * Plan is free), and the roster is proven to be theirs (lib/membership/own-team.ts).
 * A team that cannot be proven is refused.
 *
 * A member's rows are READ with their own session client, so the select policy on
 * game_plan_choices is a second line behind that check. They are WRITTEN with the
 * service role client only: a signed-in account has no write access to the table,
 * so nothing can be stored without passing the checks here and in the save action.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { suspendedRefusal } from "@/lib/account-tracking/reader-access";
import type { Database, Json } from "@/lib/database.types";
import { isPickSeasonSpent } from "@/lib/league-pick-position";
import { getMembershipAccess } from "@/lib/membership/access";
import { loadGamePlanReader } from "@/lib/membership/game-plan-reader";
import { rosterOwnedBy } from "@/lib/league-viewer";
import { loadOwnTeam, ownsRoster } from "@/lib/membership/own-team";
import { loadPlayers, loadRosters } from "@/lib/power-pulse/load";
import { loadSleeperHandleForUser } from "@/lib/sleeper-handle/resolve";
import { startingSlots } from "@/lib/power-pulse/lineup";
import { PULSE_SLOT_ELIGIBILITY } from "@/lib/power-pulse/types";
import { createClient } from "@/lib/supabase/server";
import { formatTeamLabel } from "@/lib/team-label";
import { readDeclinedKeys } from "@/lib/trade-finder-declines";
import { pickRoundLabel } from "@/lib/trade-ideas/pick-label";
import type { TradeFinderLeague } from "@/lib/trade-finder-data";
import type { TradeLimits } from "@/lib/trade-finder/types";
import { dealLimits, EMPTY_CHOICES, hasDealLimits, isEmptyChoices, type GamePlanChoices } from "./choices";
import { BLUEPRINT_POSITIONS, type BlueprintPosition } from "./default-settings";
import { isFrozenSeason, leagueKindOf } from "./league-kind";

type Client = SupabaseClient<Database>;
type SessionClient = Awaited<ReturnType<typeof createClient>>;

/** What this module reads off a stored league row. */
export type ChoiceLeague = {
  id: string;
  sleeper_league_id: string;
  season: number | string | null;
  status: string | null;
  roster_positions: unknown;
  metadata: unknown;
};

export const isDynastyLeague = (league: Pick<ChoiceLeague, "metadata">): boolean =>
  leagueKindOf(league.metadata).kind === "dynasty";

export type ChoicesAccess =
  /** `rosterIds` is every team this account runs in the league. */
  | { ok: true; userId: string; rosterIds: readonly number[] }
  | {
      ok: false;
      /**
       * "unknown-team" is no saved Sleeper account. "team-unread" and
       * "access-unread" are reads that failed: the team, or the membership.
       */
      reason: "signed-out" | "not-member" | "not-own-team" | "unknown-team" | "team-unread" | "access-unread";
    };

/** May this account set choices for this roster? `leagueRowId` is leagues.id. */
export async function choicesAccess(leagueRowId: string, rosterId: number): Promise<ChoicesAccess> {
  const reader = await loadGamePlanReader(leagueRowId);
  // The reader names the account it has proven. Asking for it again would repeat
  // those reads in a server action, where React's cache() keeps nothing.
  const { userId, checkFailed } =
    reader.kind === "member" || reader.kind === "admin"
      ? { userId: reader.userId, checkFailed: undefined }
      : await getMembershipAccess();
  if (!userId) return { ok: false, reason: checkFailed ? "access-unread" : "signed-out" };
  if (reader.kind === "not-member") return { ok: false, reason: reader.checkFailed ? "access-unread" : "not-member" };
  const team = reader.kind === "free" ? await loadOwnTeam(leagueRowId) : reader.team;
  if (team.status === "unknown") {
    return { ok: false, reason: team.reason === "failed" ? "team-unread" : "unknown-team" };
  }
  return ownsRoster(team, rosterId)
    ? { ok: true, userId, rosterIds: team.rosterIds }
    : { ok: false, reason: "not-own-team" };
}

// ---- rows -------------------------------------------------------------------

const COLUMNS =
  "never_trade_player_ids, never_trade_pick_keys, never_target_player_ids, never_trade_with_roster_ids, direction, want_positions";

type ChoiceRow = Pick<
  Database["public"]["Tables"]["game_plan_choices"]["Row"],
  | "never_trade_player_ids"
  | "never_trade_pick_keys"
  | "never_target_player_ids"
  | "never_trade_with_roster_ids"
  | "direction"
  | "want_positions"
>;

function fromRow(row: ChoiceRow): GamePlanChoices {
  return {
    neverTradePlayerIds: row.never_trade_player_ids,
    neverTradePickKeys: row.never_trade_pick_keys,
    neverTargetPlayerIds: row.never_target_player_ids,
    neverTradeWithRosterIds: row.never_trade_with_roster_ids,
    direction: row.direction === "compete" || row.direction === "rebuild" ? row.direction : null,
    wantPositions: BLUEPRINT_POSITIONS.filter((p) => row.want_positions.includes(p)),
  };
}

const toRow = (c: GamePlanChoices): ChoiceRow => ({
  never_trade_player_ids: c.neverTradePlayerIds,
  never_trade_pick_keys: c.neverTradePickKeys,
  never_target_player_ids: c.neverTargetPlayerIds,
  never_trade_with_roster_ids: c.neverTradeWithRosterIds,
  direction: c.direction,
  want_positions: c.wantPositions,
});

type RowKey = { userId: string; leagueRowId: string; rosterId: number };

/** A stored row and when it was last written, which a later write is checked against. */
type StoredChoices = { choices: GamePlanChoices; version: string };

/** The stored row, or null when there is none. A failed read throws. */
export async function readChoices(client: SessionClient | Client, key: RowKey): Promise<StoredChoices | null> {
  const { data, error } = await (client as Client)
    .from("game_plan_choices")
    .select(`${COLUMNS}, updated_at`)
    .eq("user_id", key.userId)
    .eq("league_id", key.leagueRowId)
    .eq("roster_id", key.rosterId)
    .maybeSingle();
  if (error) throw new Error(`game_plan_choices read failed: ${error.message}`);
  return data ? { choices: fromRow(data), version: data.updated_at } : null;
}

/**
 * Writes the whole row, but only over the version it was worked out from (null
 * when there was no row). False when another tab saved in between: read again
 * and redo the change.
 *
 * Service role, so nothing in the database checks who is asking. The caller must
 * hold an ok choicesAccess for this very account, league and roster.
 */
export async function writeChoices(
  admin: Client,
  key: RowKey,
  choices: GamePlanChoices,
  version: string | null,
): Promise<boolean> {
  const row = { ...toRow(choices), updated_at: new Date().toISOString() };
  const { data, error } =
    version === null
      ? await admin
          .from("game_plan_choices")
          .upsert(
            { user_id: key.userId, league_id: key.leagueRowId, roster_id: key.rosterId, ...row },
            { onConflict: "user_id,league_id,roster_id", ignoreDuplicates: true },
          )
          .select("id")
      : await admin
          .from("game_plan_choices")
          .update(row)
          .eq("user_id", key.userId)
          .eq("league_id", key.leagueRowId)
          .eq("roster_id", key.rosterId)
          .eq("updated_at", version)
          .select("id");
  if (error) throw new Error(`game_plan_choices write failed: ${error.message}`);
  return data.length > 0;
}

// ---- what can be chosen -----------------------------------------------------

export type ChoicePlayer = { id: string; label: string; rosterId: number; teamName: string };

export type ChoiceOptions = {
  isDynasty: boolean;
  /** Every rostered player a deal can hold: the offensive positions, kickers and defenses. */
  players: ChoicePlayer[];
  /** This roster's own draft picks. Dynasty only. */
  picks: { key: string; label: string }[];
  /** Every other team. */
  teams: { rosterId: number; label: string }[];
  /** The positions this league starts. */
  positions: BlueprintPosition[];
};

type PickAsset = { season?: unknown; round?: unknown; original_roster_id?: unknown };

/**
 * Everything the panel offers and the save action checks against. Four small
 * reads, no engine. A failed read throws: an empty list would read as "nobody
 * is on this roster".
 */
export async function loadChoiceOptions(admin: Client, league: ChoiceLeague, rosterId: number): Promise<ChoiceOptions> {
  const isDynasty = isDynastyLeague(league);
  const [rosters, mine] = await Promise.all([
    loadRosters(admin, league.id),
    isDynasty
      ? admin
          .from("rosters")
          .select("draft_pick_assets")
          .eq("league_id", league.id)
          .eq("sleeper_roster_id", rosterId)
          .maybeSingle()
      : null,
  ]);
  if (mine?.error) throw new Error(`rosters picks: ${mine.error.message}`);

  const labelOf = new Map(
    rosters.map((r) => [
      r.sleeperRosterId,
      formatTeamLabel({ teamName: r.teamName, username: r.ownerHandle, sleeperRosterId: r.sleeperRosterId }),
    ]),
  );
  // The default six positions: the trade finder deals in kickers and defenses too.
  const bySleeper = await loadPlayers(admin, [...new Set(rosters.flatMap((r) => r.playerSleeperIds))]);
  const players = rosters
    .flatMap((r) =>
      r.playerSleeperIds.flatMap((sid) => {
        const p = bySleeper.get(sid);
        if (!p) return [];
        return [
          {
            id: p.playerId,
            label: `${p.name} (${p.position}${p.team ? `, ${p.team}` : ""})`,
            rosterId: r.sleeperRosterId,
            teamName: labelOf.get(r.sleeperRosterId)!,
          },
        ];
      }),
    )
    .sort((a, b) => a.label.localeCompare(b.label));

  const picks = pickRows(mine?.data?.draft_pick_assets)
    .filter((p) => !isPickSeasonSpent(p.season, { season: league.season, status: league.status }))
    .sort((a, b) => a.season - b.season || a.round - b.round || a.original - b.original)
    .map((p) => ({
      key: `pick:${p.season}:${p.round}:${p.original}`,
      label:
        p.original === rosterId
          ? `${pickRoundLabel(p.season, p.round)} (own pick)`
          : `${pickRoundLabel(p.season, p.round)} (from ${labelOf.get(p.original) ?? `Team ${p.original}`})`,
    }));

  const slots = startingSlots(
    Array.isArray(league.roster_positions)
      ? league.roster_positions.filter((x): x is string => typeof x === "string")
      : [],
  );
  const started = new Set<string>(slots.flatMap((s) => PULSE_SLOT_ELIGIBILITY[s] ?? []));

  return {
    isDynasty,
    players,
    picks,
    teams: rosters
      .filter((r) => r.sleeperRosterId !== rosterId)
      .map((r) => ({ rosterId: r.sleeperRosterId, label: labelOf.get(r.sleeperRosterId)! })),
    positions: BLUEPRINT_POSITIONS.filter((p) => started.has(p)),
  };
}

function pickRows(value: Json | null | undefined): { season: number; round: number; original: number }[] {
  if (!Array.isArray(value)) return [];
  return (value as PickAsset[])
    .map((p) => ({ season: Number(p?.season), round: Number(p?.round), original: Number(p?.original_roster_id) }))
    .filter((p) => [p.season, p.round, p.original].every((n) => Number.isInteger(n) && n > 0));
}

/** Names for chosen players who are on no roster now, so the list never shows an id. */
export async function loadLeftoverNames(
  admin: Client,
  choices: GamePlanChoices,
  options: ChoiceOptions,
): Promise<Record<string, string>> {
  const known = new Set(options.players.map((p) => p.id));
  const missing = [...choices.neverTradePlayerIds, ...choices.neverTargetPlayerIds].filter((id) => !known.has(id));
  if (missing.length === 0) return {};
  // At most two lists of 25.
  const { data, error } = await admin.from("players").select("id, full_name, position").in("id", missing);
  if (error) {
    console.error("[game-plan-choices] player names read failed", error.message);
    return {};
  }
  return Object.fromEntries(data.map((p) => [p.id, `${p.full_name} (${p.position})`]));
}

// ---- last season's choices --------------------------------------------------

function previousLeagueId(metadata: unknown): string | null {
  const id = (metadata as { previous_league_id?: unknown } | null)?.previous_league_id;
  return typeof id === "string" && /^[1-9]\d{0,19}$/.test(id) ? id : null;
}

type ManagedRoster = { sleeper_roster_id: number; owner_user_id: string | null };

/**
 * Pure: last season's roster ids, each with the id the same manager has now. A
 * renewed league can renumber its rosters, so a number alone proves nothing. A
 * manager who left, or a team with no owner, is absent.
 */
export function rostersByManager(then: readonly ManagedRoster[], now: readonly ManagedRoster[]): Map<number, number> {
  const out = new Map<number, number>();
  for (const { sleeper_roster_id: old, owner_user_id: owner } of then) {
    if (!owner || then.filter((r) => r.owner_user_id === owner).length !== 1) continue;
    const theirs = now.filter((r) => r.owner_user_id === owner);
    if (theirs.length === 1) out.set(old, theirs[0].sleeper_roster_id);
  }
  return out;
}

/**
 * Pure: last season's choices, less anything that is no longer true in the new
 * league. `rosterNow` turns an old roster id into the new one: a team left out
 * and the team a kept pick came from follow the manager, and are dropped when
 * the manager is not in it.
 */
export function carryChoices(
  old: GamePlanChoices,
  options: ChoiceOptions,
  rosterId: number,
  rosterNow: ReadonlyMap<number, number>,
): GamePlanChoices {
  const holder = new Map(options.players.map((p) => [p.id, p.rosterId]));
  const picks = new Set(options.picks.map((p) => p.key));
  const teams = new Set(options.teams.map((t) => t.rosterId));
  return {
    neverTradePlayerIds: old.neverTradePlayerIds.filter((id) => holder.get(id) === rosterId),
    neverTradePickKeys: old.neverTradePickKeys
      .map((k) => {
        const cut = k.lastIndexOf(":") + 1;
        return `${k.slice(0, cut)}${rosterNow.get(Number(k.slice(cut))) ?? ""}`;
      })
      .filter((k) => picks.has(k)),
    neverTargetPlayerIds: old.neverTargetPlayerIds.filter((id) => holder.get(id) !== rosterId),
    neverTradeWithRosterIds: old.neverTradeWithRosterIds.flatMap((id) => {
      const now = rosterNow.get(id);
      return now !== undefined && teams.has(now) ? [now] : [];
    }),
    direction: options.isDynasty ? old.direction : null,
    wantPositions: old.wantPositions.filter((p) => options.positions.includes(p)),
  };
}

/**
 * A league gets a new id each season. The first time the member's own team is
 * opened in the new one, their choices follow, once. Null when there is
 * nothing to follow, or the new roster is still empty (then it is tried again).
 *
 * The row for the same roster id is the one that follows. A league that
 * renumbered its rosters has no such row, so the only row may follow instead,
 * but only when the account ran one team then and runs one now. With two teams
 * there is no telling whose choices they are.
 *
 * This writes while a page loads. It runs only after choicesAccess, it stores
 * only what carryChoices keeps of the account's own old row, and it can add one
 * row per team and never change one, so it needs no rate limit of its own.
 */
async function carryForward(
  admin: Client,
  session: SessionClient,
  key: RowKey,
  league: ChoiceLeague,
  rosterIds: readonly number[],
): Promise<{ choices: GamePlanChoices; version: string | null } | null> {
  const previous = previousLeagueId(league.metadata);
  if (!previous) return null;
  const { data, error } = await session
    .from("game_plan_choices")
    .select(`league_id, roster_id, ${COLUMNS}, leagues!inner(sleeper_league_id)`)
    .eq("user_id", key.userId)
    .eq("leagues.sleeper_league_id", previous);
  if (error) throw new Error(`game_plan_choices carry read failed: ${error.message}`);
  let row = data.find((r) => r.roster_id === key.rosterId);
  if (!row && data.length === 1 && rosterIds.length === 1) {
    const then = await loadOwnTeam(data[0].league_id);
    if (then.status === "unknown") throw new Error("last season's team is not known");
    if (then.rosterIds.length === 1 && then.rosterIds[0] === data[0].roster_id) row = data[0];
  }
  if (!row) return null;
  const old = fromRow(row);
  if (isEmptyChoices(old)) return null;

  const options = await loadChoiceOptions(admin, league, key.rosterId);
  if (!options.players.some((p) => p.rosterId === key.rosterId)) return null;
  const managers = await admin
    .from("rosters")
    .select("league_id, sleeper_roster_id, owner_user_id")
    .in("league_id", [row.league_id, key.leagueRowId]);
  if (managers.error) throw new Error(`rosters managers: ${managers.error.message}`);
  const rosterNow = rostersByManager(
    managers.data.filter((r) => r.league_id === row.league_id),
    managers.data.filter((r) => r.league_id === key.leagueRowId),
  );
  // Their own team is already proven, a co-owned one included.
  rosterNow.set(row.roster_id, key.rosterId);
  const carried = carryChoices(old, options, key.rosterId, rosterNow);
  // A suspended account saves nothing. It still sees its own choices.
  if (await suspendedRefusal()) return { choices: carried, version: null };
  // Another tab may have saved first. Theirs stands.
  await writeChoices(admin, key, carried, null);
  const stored = await readChoices(session, key);
  if (!stored) throw new Error("game_plan_choices carry was not stored");
  return stored;
}

/**
 * One customer's choices for a team, for the admin setting up an order for
 * them. Service role reads, so every one names the customer, and the team is
 * proven to be theirs first. The caller has passed the admin check. Null when
 * they have none or the team is not theirs. A failed read throws.
 */
export async function readCustomerChoices(
  admin: Client,
  league: ChoiceLeague,
  rosterId: number,
  userId: string,
): Promise<{ choices: GamePlanChoices; passes: number } | null> {
  const [stored, passed] = await Promise.all([
    readChoices(admin, { userId, leagueRowId: league.id, rosterId }),
    admin
      .from("trade_suggestion_declines")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("sleeper_league_id", league.sleeper_league_id)
      .gt("expires_at", new Date().toISOString()),
  ]);
  if (passed.error) throw new Error(`passes: ${passed.error.message}`);
  const choices = stored?.choices ?? EMPTY_CHOICES;
  const passes = passed.count ?? 0;
  if (isEmptyChoices(choices) && passes === 0) return null;

  let accountUnread = false;
  const handle = await loadSleeperHandleForUser(admin, userId, {
    onReadFailed: () => void (accountUnread = true),
  });
  if (accountUnread) throw new Error("the customer's saved Sleeper account could not be read");
  if (!handle?.sleeperUserId) throw new Error("the customer's Sleeper account is not known");
  const { data, error } = await admin
    .from("rosters")
    .select("owner_user_id, co_owners")
    .eq("league_id", league.id)
    .eq("sleeper_roster_id", rosterId)
    .maybeSingle();
  if (error) throw new Error(`rosters owner: ${error.message}`);
  return data && rosterOwnedBy(data, handle.sleeperUserId) ? { choices, passes } : null;
}

/** A loaded trade finder league, as this module reads a league. */
export function choiceLeagueOf(league: TradeFinderLeague): ChoiceLeague {
  return {
    id: league.leagueRowId,
    sleeper_league_id: league.sleeperLeagueId,
    season: league.season,
    status: league.sleeperLeague.status ?? null,
    roster_positions: league.sleeperLeague.roster_positions,
    metadata: league.sleeperLeague,
  };
}

/**
 * The saved limits a trade search must respect, or null when none apply. Throws
 * when they are the reader's and could not be read: the search is then refused.
 */
export async function savedDealLimits(admin: Client, league: TradeFinderLeague): Promise<TradeLimits | null> {
  if (league.myRosterId === null) return null;
  const member = await loadMemberChoices(admin, choiceLeagueOf(league), league.myRosterId);
  if (member.kind === "failed") throw new Error("saved choices unreadable");
  return member.kind === "ready" && hasDealLimits(member.choices) ? dealLimits(member.choices) : null;
}

// ---- one call for a page or an action ---------------------------------------

export type MemberChoices =
  /** Not this account's team, not entitled, or a season that is over: nothing is offered. */
  | { kind: "none" }
  /** The membership, the team or its saved choices could not be read, so choices may exist that are not applied. */
  | { kind: "failed" }
  | {
      kind: "ready";
      userId: string;
      choices: GamePlanChoices;
      passedKeys: string[];
      /** What writeChoices checks a change against. Null when nothing is stored. */
      version: string | null;
    };

/**
 * Never throws. `proven` is this request's own choicesAccess answer for this same
 * league and roster, for a caller that has just asked.
 */
export async function loadMemberChoices(
  admin: Client,
  league: ChoiceLeague,
  rosterId: number,
  proven?: ChoicesAccess,
): Promise<MemberChoices> {
  if (isFrozenSeason(String(league.season ?? ""))) return { kind: "none" };
  try {
    const access = proven ?? (await choicesAccess(league.id, rosterId));
    if (!access.ok) {
      const unread = access.reason === "team-unread" || access.reason === "access-unread";
      return { kind: unread ? "failed" : "none" };
    }
    const { userId } = access;
    const session = await createClient();
    const key = { userId, leagueRowId: league.id, rosterId };
    const [stored, passedKeys] = await Promise.all([
      readChoices(session, key),
      readDeclinedKeys(session, league.sleeper_league_id),
    ]);
    const kept = stored ?? (await carryForward(admin, session, key, league, access.rosterIds));
    return { kind: "ready", userId, choices: kept?.choices ?? EMPTY_CHOICES, passedKeys, version: kept?.version ?? null };
  } catch (err) {
    console.error("[game-plan-choices] read failed", league.id, rosterId, err instanceof Error ? err.message : err);
    return { kind: "failed" };
  }
}
