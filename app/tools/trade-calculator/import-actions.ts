"use server";

import { createClient, createAdminClient } from "@/lib/supabase/server";
import { suspendedRefusal } from "@/lib/account-tracking/reader-access";
import { SITE } from "@/lib/site";
import type { Database } from "@/lib/database.types";
import {
  getSleeperLeaguesOrNull,
  currentNflSeason,
  lookupSleeperUser,
  type SleeperLeague,
} from "@/lib/sleeper";
import { getMemberLeagueListOrNull } from "@/lib/sleeper-leagues/cached-league-list";
import { listMemberLeagues } from "@/lib/sleeper-leagues/list-member-leagues";
import { formatTeamLabel } from "@/lib/team-label";
import {
  categorizeLeague,
  type LeagueCategoryKey,
} from "@/lib/league-category";
import { pulseLeague, normalizeDraftPicks } from "@/lib/league-pulse";
import {
  ensureSleeperUserId,
  loadSavedSleeperHandle,
} from "@/lib/sleeper-handle/resolve";
import { ACCOUNT_UNREAD_RETRY, type SavedSleeperHandle } from "@/lib/sleeper-handle/types";
import { INVALID_HANDLE_MESSAGE, normalizeSleeperHandle } from "@/lib/sleeper-handle/validate";
import {
  deriveLeagueFormat,
  mapToFormatSlug,
  describeDerivedFormat,
  pickClosestSupportedFormat,
} from "@/lib/sleeper-to-format";
import {
  resolveFormat,
  supportedFormatCandidates,
} from "@/lib/signal-check/format";
import { buildValueResolver } from "@/lib/signal-check/values";
import {
  loadSignalCheckSettings,
  loadActiveRuleset,
} from "@/lib/signal-check/settings";
import { runPipeline } from "@/lib/signal-check/pipeline";
import { freezeAnalysis } from "@/lib/signal-check/freeze";
import {
  toBuilderView,
  type BuilderView,
} from "@/lib/signal-check/builder-view";
import {
  backfillStartupHeadshots,
  loadLeagueTradeReads,
  prepareLeagueTrade,
  tradeRosters,
  type LeagueTradeInput,
  type LeagueTradeRefusal,
  type PreparedLeagueTrade,
} from "@/lib/league-signal-check";
import { SignalCheckError } from "@/lib/signal-check/errors";
import { claimSignalCheckSaveSlot } from "@/lib/signal-check/run-manual";
import type { SideKey } from "@/lib/signal-check/types";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";

type AnalysisInsert =
  Database["public"]["Tables"]["signal_check_analyses"]["Insert"];

export interface ImportLeague {
  sleeperLeagueId: string;
  name: string;
  season: string;
  /**
   * Sleeper's own league logo id, straight off the payload. Null for the many
   * leagues that never set one, which the logo component renders as a
   * same-sized placeholder so the column stays aligned.
   */
  avatar: string | null;
  /**
   * Which bucket the league is in, for the list's type toggles.
   *
   * Classified here rather than on the client because the only input is the
   * raw Sleeper `settings` object, and shipping that whole object to the
   * browser to derive one word from it is a lot of payload for a chip.
   */
  categoryKey: LeagueCategoryKey;
}

export interface ImportTradeTeam {
  rosterId: number;
  teamName: string;
  playerCount: number;
  pickCount: number;
}

export interface ImportTrade {
  sleeperTransactionId: string;
  week: number | null;
  teams: ImportTradeTeam[];
  label: string;
}

/** Per-asset headshot metadata aligned by index to the result's side assets. */
export interface ImportAssetMeta {
  kind: "player" | "pick";
  sleeperId: string | null;
  round: number | null;
}

export type ListLeaguesResult =
  | { ok: true; handle: SavedSleeperHandle; leagues: ImportLeague[] }
  | { ok: false; error: string; needsUsername?: boolean };

export type ListTradesResult =
  { ok: true; trades: ImportTrade[] } | { ok: false; error: string };

export type ImportAnalyzeResult =
  | {
      ok: true;
      view: BuilderView;
      assetMeta: Record<SideKey, ImportAssetMeta[]>;
      evidence: string[];
      notices: string[];
      /** The saved row's share id, public or private. Null when nothing was saved. */
      shareId: string | null;
      /** The public share link. Null for a private save or when nothing was saved. */
      shareUrl: string | null;
      /** Why a save the reader asked for was refused, when there is a reason to give. */
      saveError: string | null;
    }
  | { ok: false; error: string };

type ImportIdentity = {
  supabase: Awaited<ReturnType<typeof createClient>>;
  /** The FF Beacon account. A frozen analysis belongs to it, not to the handle. */
  userId: string;
  handle: SavedSleeperHandle;
};

/**
 * The signed-in reader and the Sleeper handle they saved, or null. "unread" is
 * a failed read, which says nothing about whether one is saved.
 *
 * The handle comes from `lib/sleeper-handle/resolve.ts`, which is the one
 * module allowed to read it (D1).
 */
async function savedIdentity(): Promise<ImportIdentity | "unread" | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  let accountUnread = false;
  const handle = await loadSavedSleeperHandle(supabase, {
    onReadFailed: () => void (accountUnread = true),
  });
  if (accountUnread) return "unread";
  if (!handle) return null;
  return { supabase, userId: user.id, handle };
}

/**
 * The reader's Sleeper user id, without a `getSleeperUser` call in the common
 * case (D3). A handle saved before migration 0268 carries no id, so it is
 * resolved once and written back; every visit after that costs nothing.
 *
 * With no id, `error` says which of two things happened: Sleeper has no such
 * user, or it did not answer. Both refuse, and neither is "that league is not
 * yours".
 */
async function sleeperUserIdFor(
  identity: ImportIdentity,
): Promise<{ id: string; error?: never } | { id?: never; error: string }> {
  if (identity.handle.sleeperUserId) return { id: identity.handle.sleeperUserId };
  let unanswered = false;
  const filled = await ensureSleeperUserId(identity.supabase, identity.handle, {
    onLookupFailed: () => {
      unanswered = true;
    },
  });
  if (filled.sleeperUserId) return { id: filled.sleeperUserId };
  const { username } = identity.handle;
  return {
    error: unanswered
      ? `Sleeper did not answer, so we could not look up "${username}". Try again in a moment.`
      : `No Sleeper user found for "${username}".`,
  };
}

type ImportSubject =
  | { ok: true; userId: string; sleeperUserId: string }
  | { ok: false; error: string };

/**
 * Whose leagues an import acts for: the Sleeper account the reader looked up,
 * or their saved one. A looked-up id comes back from the browser, and that is
 * safe: it only decides which public Sleeper league list is read, and nothing
 * is unlocked or saved on the strength of it. Either way a session is needed.
 *
 * `claim` runs once the session is known and before anything asks Sleeper, so
 * a caller repeating a refused request spends its own limit and not the shared
 * Sleeper budget.
 */
async function importSubject(
  lookupUserId: string | undefined,
  claim: () => Promise<boolean>,
): Promise<ImportSubject> {
  if (lookupUserId !== undefined) {
    const { data } = await (await createClient()).auth.getUser();
    if (!data.user) return { ok: false, error: "Sign in to import a trade." };
    if (!(await claim())) return { ok: false, error: SLOW_DOWN };
    return { ok: true, userId: data.user.id, sleeperUserId: lookupUserId };
  }
  const id = await savedIdentity();
  if (id === "unread") return { ok: false, error: ACCOUNT_UNREAD_RETRY };
  if (!id) return { ok: false, error: "Sign in and save your Sleeper username first." };
  if (!(await claim())) return { ok: false, error: SLOW_DOWN };
  const { id: sleeperUserId, error } = await sleeperUserIdFor(id);
  if (!sleeperUserId) return { ok: false, error: error! };
  return { ok: true, userId: id.userId, sleeperUserId };
}

const SLOW_DOWN = "Slow down a moment and try that again.";

/** A failed read, which says nothing about whether the trade or league is there. */
const TRADES_UNREAD = "Your trades could not be read just now. Please try again.";
const FORMAT_UNREAD =
  "We could not read the league format details just now. Please try again.";
const SAVE_LIMIT_REACHED =
  "You have saved a lot of trades recently, so this one was not saved. Try again later.";
const NAMES_UNREAD =
  "The team names could not be read just now, so the two sides are shown as Side A and Side B.";

const notLinked = (lookupUserId: string | undefined) =>
  lookupUserId === undefined
    ? "That league is not linked to your Sleeper account."
    : "That league is not linked to the Sleeper account you looked up.";

/** Sleeper user ids are digits. Anything else never reaches a request. */
const validLookupId = (value: unknown) =>
  value === undefined || (typeof value === "string" && /^[0-9]{1,32}$/.test(value));

/** Another person's identity from Sleeper, for a lookup. Nothing is saved. */
async function lookedUpIdentity(raw: unknown): Promise<SavedSleeperHandle | { error: string }> {
  const username = normalizeSleeperHandle(raw);
  if (!username) return { error: INVALID_HANDLE_MESSAGE };
  const { data } = await (await createClient()).auth.getUser();
  if (!data.user) return { error: "Sign in to import a trade." };
  if (!(await claimImportSlot("signal_check_import_lookup", IMPORT_LOOKUP_MAX))) {
    return { error: SLOW_DOWN };
  }
  const found = await lookupSleeperUser(username);
  if (found.status === "failed") {
    return { error: `Sleeper did not answer, so we could not look up "${username}". Try again in a moment.` };
  }
  if (found.status === "not_found") return { error: `No Sleeper user found for "${username}".` };
  return {
    username,
    sleeperUserId: found.user.user_id,
    displayName: found.user.display_name ?? null,
    avatar: found.user.avatar ?? null,
    verifiedAt: null,
  };
}

/**
 * List this season's leagues for the reader's saved Sleeper account, or for a
 * username they looked up. A lookup never changes the saved account.
 */
export async function listImportLeagues(
  lookup?: { username: string },
): Promise<ListLeaguesResult> {
  const blocked = await suspendedRefusal();
  if (blocked) return { ok: false, error: blocked };
  const admin = createAdminClient();
  const settings = await loadSignalCheckSettings(admin);
  if (!settings.enabled || !settings.sleeperImportsEnabled) {
    return { ok: false, error: "Sleeper imports are currently unavailable." };
  }
  let handle: SavedSleeperHandle;
  let sleeperUserId: string;
  if (lookup) {
    const found = await lookedUpIdentity(lookup.username);
    if ("error" in found) return { ok: false, error: found.error };
    handle = found;
    sleeperUserId = found.sleeperUserId!;
  } else {
    const id = await savedIdentity();
    if (id === "unread") return { ok: false, error: ACCOUNT_UNREAD_RETRY };
    if (!id) {
      return {
        ok: false,
        needsUsername: true,
        error: "Save your Sleeper username first to import a trade.",
      };
    }
    const resolved = await sleeperUserIdFor(id);
    if (!resolved.id) return { ok: false, error: resolved.error! };
    handle = id.handle;
    sleeperUserId = resolved.id;
  }
  const season = currentNflSeason();
  // The shared list core with no stored join: one league list read, no
  // database read, no claim, and Sleeper's own order. An empty list is a success here;
  // a request Sleeper did not answer is not one.
  const { leagues, failed } = await listMemberLeagues({ sleeperUserId, season });
  if (failed) {
    return {
      ok: false,
      error: "Sleeper did not answer, so we could not load those leagues. Try again in a moment.",
    };
  }
  return {
    ok: true,
    // The whole identity, so the panel's card can show the reader's Sleeper
    // avatar and display name without a second call.
    handle: { ...handle, sleeperUserId },
    leagues: leagues.map((l) => ({
      sleeperLeagueId: l.league_id,
      name: l.name ?? "League",
      season: l.season ?? season,
      avatar: l.avatar ?? null,
      categoryKey: categorizeLeague(l),
    })),
  };
}

/**
 * Null when Sleeper did not answer, which is neither owned nor "not yours".
 *
 * The list can be 15 minutes old, so it is trusted for a yes and never for a
 * no: a league joined since then gets one fresh request before a refusal.
 */
async function userOwnsLeague(
  sleeperUserId: string,
  sleeperLeagueId: string,
): Promise<boolean | null> {
  const season = currentNflSeason();
  const isListed = (leagues: SleeperLeague[]) =>
    leagues.some((l) => l.league_id === sleeperLeagueId);
  const listed = await getMemberLeagueListOrNull(sleeperUserId, season);
  if (!listed) return null;
  if (isListed(listed)) return true;
  const fresh = await getSleeperLeaguesOrNull(sleeperUserId, season);
  return fresh ? isListed(fresh) : null;
}

const OWNERSHIP_UNANSWERED =
  "Sleeper did not answer, so we could not check that league. Try again in a moment.";

function rosterLabelMap(
  rosters: { sleeper_roster_id: number; owner_user_id: string | null }[],
  users: {
    sleeper_user_id: string;
    display_name: string | null;
    team_name: string | null;
  }[],
): Map<number, string> {
  const userById = new Map(users.map((u) => [u.sleeper_user_id, u]));
  const map = new Map<number, string>();
  for (const r of rosters) {
    const u = r.owner_user_id ? userById.get(r.owner_user_id) : null;
    map.set(
      r.sleeper_roster_id,
      formatTeamLabel({
        teamName: u?.team_name,
        username: u?.display_name,
        sleeperRosterId: r.sleeper_roster_id,
      }),
    );
  }
  return map;
}

const IMPORT_RATE_WINDOW_SECONDS = 60;
const IMPORT_LOOKUP_MAX = 10;
const IMPORT_TRADES_MAX = 12;
const IMPORT_ANALYZE_MAX = 8;

/**
 * One slot in a per-actor limit, through the shared claim in
 * lib/rate-limit-claim.ts. Fails closed. A limit we cannot evaluate is not a
 * limit that passes.
 *
 * WHY THIS EXISTS ON A SIGNED-IN-ONLY ACTION. `userOwnsLeague` reads the
 * reader's Sleeper user id out of `user_preferences.sleeper_league_settings`.
 * Until migration 0323 `authenticated` held a column grant on that jsonb, so
 * the id was SELF-ASSERTED: a reader could PATCH it through PostgREST and the
 * ownership check then agreed with them. 0323 revokes that grant and every
 * write now goes through lib/sleeper-league-settings-write.ts from a server
 * action, so the id is one Sleeper returned. Even so, the ownership check says
 * only that Sleeper lists the league under that handle, which anyone can look
 * up, and what `pulseLeague` spends is COMPUTE on a league id the caller picks.
 * The meter is the guard that holds regardless, so the meter stays here.
 */
async function claimImportSlot(bucket: string, max: number): Promise<boolean> {
  return claimRateLimitSlot({ bucket, max, windowSeconds: IMPORT_RATE_WINDOW_SECONDS });
}

export async function listLeagueTrades(
  sleeperLeagueId: string,
  /** The looked-up account from listImportLeagues. Left out for the saved one. */
  lookupUserId?: string,
): Promise<ListTradesResult> {
  if (!/^[0-9]{1,32}$/.test(sleeperLeagueId) || !validLookupId(lookupUserId)) {
    return { ok: false, error: "Invalid league id." };
  }
  const blocked = await suspendedRefusal();
  if (blocked) return { ok: false, error: blocked };
  const admin = createAdminClient();
  const settings = await loadSignalCheckSettings(admin);
  if (!settings.enabled || !settings.sleeperImportsEnabled) {
    return { ok: false, error: "Sleeper imports are currently unavailable." };
  }
  // One slot covers the ownership request and pulseLeague after it.
  const subject = await importSubject(lookupUserId, () =>
    claimImportSlot("signal_check_import_trades", IMPORT_TRADES_MAX),
  );
  if (!subject.ok) return subject;
  const owns = await userOwnsLeague(subject.sleeperUserId, sleeperLeagueId);
  if (owns === null) return { ok: false, error: OWNERSHIP_UNANSWERED };
  if (!owns) return { ok: false, error: notLinked(lookupUserId) };

  const pulse = await pulseLeague(admin, sleeperLeagueId);
  // Trades do not need the matchup scores, so only a league that was not
  // saved stops the import.
  if (!pulse.leagueRowId)
    return { ok: false, error: "Could not load that league from Sleeper." };

  const [
    { data: txRows, error: txError },
    { data: rosters, error: rostersError },
    { data: users, error: usersError },
  ] =
    await Promise.all([
      admin
        .from("league_transactions")
        .select("sleeper_transaction_id, week, adds, draft_picks")
        .eq("league_id", pulse.leagueRowId)
        .eq("type", "trade")
        .order("created_at_sleeper", { ascending: false }),
      admin
        .from("rosters")
        .select("sleeper_roster_id, owner_user_id")
        .eq("league_id", pulse.leagueRowId),
      admin
        .from("league_users")
        .select("sleeper_user_id, display_name, team_name")
        .eq("league_id", pulse.leagueRowId),
    ]);
  const listError = txError ?? rostersError ?? usersError;
  if (listError) {
    console.error("[signal-check import] trade list read failed", listError);
    return { ok: false, error: TRADES_UNREAD };
  }

  const labels = rosterLabelMap(rosters ?? [], users ?? []);
  const trades: ImportTrade[] = (txRows ?? []).map((t) => {
    const picks = normalizeDraftPicks(t.draft_picks);
    const adds = (t.adds as Record<string, number> | null) ?? {};
    const involved = tradeRosters(adds, picks);
    const teams: ImportTradeTeam[] = involved.map((rid) => ({
      rosterId: rid,
      teamName: labels.get(rid) ?? `Team ${rid}`,
      playerCount: Object.values(adds).filter((r) => Number(r) === rid).length,
      pickCount: picks.filter(
        (p) => Number((p as { owner_id?: unknown }).owner_id) === rid,
      ).length,
    }));
    const weekLabel = t.week != null ? `Week ${t.week}: ` : "";
    return {
      sleeperTransactionId: t.sleeper_transaction_id,
      week: t.week ?? null,
      teams,
      label: `${weekLabel}${teams.map((x) => x.teamName).join(" and ") || "Trade"}`,
    };
  });

  return { ok: true, trades };
}

function buildEvidence(league: SleeperLeague): string[] {
  const scoring = league.scoring_settings ?? {};
  const positions = league.roster_positions ?? [];
  const derived = deriveLeagueFormat(league);
  const lines: string[] = [];
  lines.push(
    `Detected: ${derived.league_type} ${derived.scoring_type}${derived.is_superflex ? " superflex" : ""}${derived.is_tep ? " TEP" : ""}`,
  );
  if (positions.includes("SUPER_FLEX"))
    lines.push("roster_positions includes SUPER_FLEX");
  const qb = positions.filter((p) => p === "QB").length;
  if (qb >= 2) lines.push(`${qb} QB starting slots`);
  if (scoring.rec != null) lines.push(`scoring_settings.rec = ${scoring.rec}`);
  if (scoring.bonus_rec_te != null)
    lines.push(`scoring_settings.bonus_rec_te = ${scoring.bonus_rec_te}`);
  if (Number(league.settings?.type ?? 0) === 2)
    lines.push("settings.type = 2 (dynasty)");
  return lines;
}

/** Why this trade was refused, said to the reader. */
function refusalMessage(refusal: LeagueTradeRefusal): string {
  switch (refusal.reason) {
    case "team_count":
      return "Signal Check can analyze two-team trades. This trade involves a different number of teams.";
    case "unmatched_player": {
      const n = refusal.unmatchedCount;
      return `Could not match ${n} traded player${n === 1 ? "" : "s"} to FF Beacon, so this trade cannot be analyzed accurately.`;
    }
    case "picks_not_valued":
      return "This trade includes a draft pick. Signal Check values draft picks in dynasty leagues only, so it cannot grade this trade.";
    case "startup_unresolved":
      return "This trade includes a startup draft pick that we cannot match to a player yet, so Signal Check cannot grade it.";
    case "empty":
      return "Add at least one asset to analyze a trade.";
  }
}

/** A startup pick is graded as a player, so say which pick became which. */
function startupNotices(trade: PreparedLeagueTrade, view: BuilderView): string[] {
  return trade.pendingHeadshots.flatMap(({ side, index }) => {
    const pick = trade.assetMeta[side][index]?.startupPick;
    const name = view.sides.find((s) => s.side === side)?.assets[index]?.name;
    if (!pick || !name) return [];
    const seat = `The ${pick.season} startup draft pick ${pick.label}`;
    return [
      pick.simulated
        ? `${seat} has not been made yet, so it is graded as ${name}, the player projected to be taken there.`
        : `${seat} is graded as ${name}, the player taken with it.`,
    ];
  });
}

/**
 * `makePublic` saves the analysis and publishes a share page. `savePrivate` saves
 * it as the reader's own private copy, which the Trade Review orders on: an
 * imported trade carries the league's real team names, so ordering a review
 * must not publish them. Neither, and nothing is written.
 */
export async function importAndAnalyze(args: {
  sleeperLeagueId: string;
  sleeperTransactionId: string;
  makePublic?: boolean;
  savePrivate?: boolean;
  /** The looked-up account from listImportLeagues. Left out for the saved one. */
  lookupUserId?: string;
}): Promise<ImportAnalyzeResult> {
  const { sleeperLeagueId, sleeperTransactionId, lookupUserId } = args;
  if (
    !/^[0-9]{1,32}$/.test(sleeperLeagueId) ||
    !/^[0-9]{1,32}$/.test(sleeperTransactionId) ||
    !validLookupId(lookupUserId)
  ) {
    return { ok: false, error: "Invalid league or trade id." };
  }

  const blocked = await suspendedRefusal();
  if (blocked) return { ok: false, error: blocked };
  const admin = createAdminClient();
  // This one grades and saves, so it never runs on default settings.
  const strict = { throwOnReadError: true };
  const settings = await loadSignalCheckSettings(admin, strict).catch((err: unknown) => {
    console.error("[signal-check import] settings read failed", err);
    return null;
  });
  if (!settings) {
    return { ok: false, error: "Something went wrong analyzing that trade. Please try again." };
  }
  if (!settings.enabled || !settings.sleeperImportsEnabled) {
    return { ok: false, error: "Sleeper imports are currently unavailable." };
  }

  // Same reasoning as listLeagueTrades. Lower than the trade list's limit,
  // because this one also runs a full analysis.
  const subject = await importSubject(lookupUserId, () =>
    claimImportSlot("signal_check_import_analyze", IMPORT_ANALYZE_MAX),
  );
  if (!subject.ok) return subject;
  const owns = await userOwnsLeague(subject.sleeperUserId, sleeperLeagueId);
  if (owns === null) return { ok: false, error: OWNERSHIP_UNANSWERED };
  if (!owns) return { ok: false, error: notLinked(lookupUserId) };

  const pulse = await pulseLeague(admin, sleeperLeagueId);
  // Trades do not need the matchup scores, so only a league that was not
  // saved stops the import.
  if (!pulse.leagueRowId)
    return { ok: false, error: "Could not load that league from Sleeper." };

  const { data: league, error: leagueError } = await admin
    .from("leagues")
    .select("id, name, season, metadata")
    .eq("id", pulse.leagueRowId)
    .maybeSingle();
  if (leagueError) {
    console.error("[signal-check import] league read failed", leagueError);
    return { ok: false, error: TRADES_UNREAD };
  }
  if (!league) return { ok: false, error: "League not found." };

  const { data: tx, error: txError } = await admin
    .from("league_transactions")
    .select("sleeper_transaction_id, type, adds, draft_picks, created_at_sleeper")
    .eq("league_id", pulse.leagueRowId)
    .eq("sleeper_transaction_id", sleeperTransactionId)
    .maybeSingle();
  if (txError) {
    console.error("[signal-check import] trade read failed", txError);
    return { ok: false, error: TRADES_UNREAD };
  }
  if (!tx || tx.type !== "trade")
    return { ok: false, error: "That trade could not be found." };

  const sleeperLeague = (league.metadata ?? {}) as unknown as SleeperLeague;
  const derived = deriveLeagueFormat(sleeperLeague);
  const notices: string[] = [];

  // Resolve the league's format. Prefer the exact derived format; if FF Beacon
  // does not publish values for it yet, fall back to the closest SUPPORTED
  // format (never crossing redraft/dynasty) and note that values may differ,
  // rather than dead-ending the user with a denial.
  const exactSlug = mapToFormatSlug(derived);
  // A failed read says nothing about which formats have values, so it is never
  // answered with "no values for this format" or with a closest match.
  let format: Awaited<ReturnType<typeof resolveFormat>>;
  try {
    format = exactSlug ? await resolveFormat(admin, exactSlug, strict) : null;
    if (!format) {
      const candidates = await supportedFormatCandidates(admin, settings, strict);
      const closest = pickClosestSupportedFormat(derived, candidates);
      format = closest ? await resolveFormat(admin, closest.slug, strict) : null;
      if (format) {
        notices.push(
          `Heads up: your league looks like ${describeDerivedFormat(derived)}, which FF Beacon does not have its own values for yet. We used the closest format we do support, ${format.display}, so a few values may be slightly off. We are actively building out more formats.`,
        );
      }
    }
  } catch (err) {
    console.error("[signal-check import] format read failed", err);
    return { ok: false, error: FORMAT_UNREAD };
  }
  if (!format) {
    return {
      ok: false,
      error: "FF Beacon does not publish values for this league's format yet.",
    };
  }

  const trade: LeagueTradeInput = {
    sleeperTransactionId,
    adds: (tx.adds as Record<string, number> | null) ?? {},
    draftPicks: normalizeDraftPicks(tx.draft_picks),
    createdAtSleeper: tx.created_at_sleeper,
  };

  try {
    // The same preparation the league page runs, so both grade one trade alike.
    const reads = await loadLeagueTradeReads(admin, {
      trades: [trade],
      format,
      exactSlug,
      leagueRowId: league.id,
      throwOnReadError: true,
    });
    const outcome = prepareLeagueTrade(trade, reads);
    if (!outcome.ok) return { ok: false, error: refusalMessage(outcome.refusal) };
    const { input, rosters } = outcome.trade;
    const [rosterA, rosterB] = rosters;

    const isPublic = args.makePublic === true;
    const saving = (isPublic || args.savePrivate === true) && settings.shareLinksEnabled;

    const [
      { data: rosterRows, error: rostersError },
      { data: userRows, error: usersError },
    ] = await Promise.all([
      admin
        .from("rosters")
        .select("sleeper_roster_id, owner_user_id")
        .eq("league_id", league.id),
      admin
        .from("league_users")
        .select("sleeper_user_id, display_name, team_name")
        .eq("league_id", league.id),
    ]);
    const namesError = rostersError ?? usersError;
    if (namesError) {
      console.error("[signal-check import] team name read failed", namesError);
      // A saved copy keeps its names for good, so it is not made without them.
      if (saving) return { ok: false, error: TRADES_UNREAD };
      notices.push(NAMES_UNREAD);
    }
    const labels = namesError
      ? new Map<number, string>()
      : rosterLabelMap(rosterRows ?? [], userRows ?? []);
    const teamLabels: Partial<Record<SideKey, string | null>> = {
      a: labels.get(rosterA) ?? null,
      b: labels.get(rosterB) ?? null,
    };

    const built = await buildValueResolver(admin, format, input);
    const ruleset = await loadActiveRuleset(admin, strict);
    const analysis = runPipeline({
      input,
      resolver: built.resolver,
      format,
      source: built.source,
      settings,
      rules: ruleset.rules,
      rulesetVersion: ruleset.version,
      formatAutoDetected: true,
      poolMax: built.poolMax,
    });
    const view = toBuilderView(analysis, settings, teamLabels);
    backfillStartupHeadshots(outcome.trade, built.resolver);
    notices.push(...startupNotices(outcome.trade, view));
    // Only what the panel draws headshots from.
    const forPanel = (side: SideKey): ImportAssetMeta[] =>
      outcome.trade.assetMeta[side].map(({ kind, sleeperId, round }) => ({ kind, sleeperId, round }));
    const assetMeta: Record<SideKey, ImportAssetMeta[]> = { a: forPanel("a"), b: forPanel("b") };
    const evidence = buildEvidence(sleeperLeague);
    // Said before the result rather than discovered in it (plan R-19).
    if (analysis.unpricedCount > 0) {
      const n = analysis.unpricedCount;
      notices.push(
        `This trade includes ${n === 1 ? "a defensive player" : `${n} defensive players`}. No value source prices defensive players, so ${
          n === 1 ? "he is" : "they are"
        } named and left out of the grade.`,
      );
    }

    let shareUrl: string | null = null;
    let savedId: string | null = null;
    let saveError: string | null = null;
    // The hourly save limit the calculator's own saves count against, claimed
    // only when a row is about to be written.
    if (saving && !(await claimSignalCheckSaveSlot(true))) {
      saveError = SAVE_LIMIT_REACHED;
    } else if (saving) {
      const shareId = crypto.randomUUID();
      const row = freezeAnalysis({
        analysis,
        input,
        settings,
        shareId,
        userId: subject.userId,
        isPublic,
        createdAtIso: new Date().toISOString(),
        teamLabels,
        // Private import context: never copied into public_payload.
        sleeperContext: {
          sleeperLeagueId,
          sleeperTransactionId,
          rosterIds: rosters,
        },
        formatDetectionEvidence: { lines: evidence, derived },
      });
      const { error } = await admin
        .from("signal_check_analyses")
        .insert(row as unknown as AnalysisInsert);
      if (error) console.error("[signal-check import] save failed", error);
      else {
        savedId = shareId;
        if (isPublic) shareUrl = `${SITE.url}/tools/trade-calculator/v/${shareId}`;
      }
    }

    return { ok: true, view, assetMeta, evidence, notices, shareId: savedId, shareUrl, saveError };
  } catch (err) {
    if (err instanceof SignalCheckError)
      return { ok: false, error: err.message };
    console.error("[signal-check import] failed", err);
    return { ok: false, error: "Something went wrong analyzing that trade." };
  }
}
