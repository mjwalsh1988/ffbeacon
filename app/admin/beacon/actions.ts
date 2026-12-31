"use server";

/**
 * Server actions for the FF Beacon admin control surface. Every action
 * independently re-checks admin via requireAdmin (never trusts the client) and
 * writes through the service-role admin client. All FF Beacon tunables live in
 * the DB, so these are the only write path; nothing is a hardcoded constant.
 */

import { revalidatePath, revalidateTag } from "next/cache";
import { requireAdmin } from "@/lib/admin-auth";
import { checkNumberSetting } from "@/lib/admin-number-setting-check";
import { BAND_POSITIONS, bandShapeError, floorRaiseError } from "@/lib/beacon/band-check";
import { createAdminClient } from "@/lib/supabase/server";
import { bustMemo } from "@/lib/memo-ttl";
import { runCalculateBeaconValues } from "@/lib/calculate-beacon-values";
import { runSeedRankings } from "@/lib/seed-rankings";
import { runCalculateTrends } from "@/lib/calculate-trends";
import { errMsg, recordCronRun } from "@/lib/cron-runs";
import { PICK_SLOTS, isPickSlot } from "@/lib/beacon/pick-slots";
import type { TablesInsert } from "@/lib/database.types";

export type ActionResult = { ok: true } | { ok: false; error: string };
/** `kept`: boards the recompute did not replace (lib/seed-rankings.ts). */
export type RecomputeResult = { ok: true; kept?: string[] } | { ok: false; error: string };

/** An update that matched no row changed nothing, so it is not a success. */
const GONE = "That item no longer exists, so nothing was changed. Reload the page.";

function fail(error: string): { ok: false; error: string } {
  return { ok: false, error };
}

/** Update one beacon_settings row, coercing the input to its declared type. */
export async function updateBeaconSetting(key: string, raw: string): Promise<ActionResult> {
  const { userId } = await requireAdmin("/admin/beacon");
  const admin = createAdminClient();
  const { data: row, error: readErr } = await admin
    .from("beacon_settings").select("value_type").eq("key", key).maybeSingle();
  if (readErr || !row) return fail(readErr?.message ?? `Unknown setting: ${key}`);

  let value: unknown;
  if (row.value_type === "number") {
    const n = await checkNumberSetting(admin, key, raw);
    if (!n.ok) return fail(n.error);
    value = n.value;
  } else if (row.value_type === "boolean") {
    value = raw === "true";
  } else {
    value = raw;
  }

  const { error } = await admin
    .from("beacon_settings")
    .update({ value: value as never, updated_by: userId, updated_at: new Date().toISOString() })
    .eq("key", key);
  if (error) return fail(error.message);
  bustMemo("settings:beacon");
  revalidatePath("/admin/beacon");
  return { ok: true };
}

/** The weight arrives as typed: Number("") is 0, so a blank must be seen here. */
export async function updateSignalWeight(
  id: string,
  fields: { weight: string; isEnabled: boolean },
): Promise<ActionResult> {
  const { userId } = await requireAdmin("/admin/beacon");
  const typed = String(fields.weight ?? "").trim();
  if (!typed) return fail("Enter a weight.");
  const weight = Number(typed);
  if (!Number.isFinite(weight) || weight < 0) return fail("The weight must be a number, 0 or higher.");
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("beacon_signal_weights")
    .update({
      weight,
      is_enabled: fields.isEnabled,
      updated_by: userId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select("id");
  if (error) return fail(error.message);
  if (!data?.length) return fail(GONE);
  revalidatePath("/admin/beacon");
  return { ok: true };
}

/** Flip a source on/off. An inactive source drops cleanly from the blend. The
 *  site-wide default source can never be deactivated: the admin must promote a
 *  new default first, so anonymous users are never left without a default. */
export async function toggleSource(slug: string, isActive: boolean): Promise<ActionResult> {
  await requireAdmin("/admin/beacon");
  const admin = createAdminClient();
  if (!isActive) {
    const { data: row, error: readError } = await admin
      .from("source_registry")
      .select("is_default")
      .eq("slug", slug)
      .maybeSingle();
    if (readError) {
      return fail("Could not check whether this is the default source, so nothing was changed. Try again.");
    }
    if (row?.is_default) {
      return fail("This is the site-wide default source. Set another source as the default before deactivating it.");
    }
  }
  const { data, error } = await admin
    .from("source_registry")
    .update({ is_active: isActive })
    .eq("slug", slug)
    .select("slug");
  if (error) return fail(error.message);
  if (!data?.length) return fail(GONE);
  bustMemo("ref:sources");
  // The home page holds its OWN copy of source_registry and format_configs, in
  // an unstable_cache entry with a five minute TTL (lib/home-content.ts). The
  // memo bust above only reaches this process's copy of the header's version,
  // so without this the header would show the change within a minute and the
  // home page would take up to five, which is the kind of inconsistency an
  // admin reports as a bug about the wrong page.
  revalidateTag("home");
  revalidatePath("/admin/beacon");
  return { ok: true };
}

/** Promote a source to the site-wide default. Atomic via the set_default_source
 *  RPC (clears the prior default in the same statement); the RPC rejects an
 *  inactive target so the default is always an active source. */
export async function setDefaultSource(slug: string): Promise<ActionResult> {
  await requireAdmin("/admin/beacon");
  const admin = createAdminClient();
  const { error } = await admin.rpc("set_default_source", { target_slug: slug });
  if (error) return fail(error.message);
  bustMemo("ref:sources");
  // The home page holds its OWN copy of source_registry and format_configs, in
  // an unstable_cache entry with a five minute TTL (lib/home-content.ts). The
  // memo bust above only reaches this process's copy of the header's version,
  // so without this the header would show the change within a minute and the
  // home page would take up to five, which is the kind of inconsistency an
  // admin reports as a bug about the wrong page.
  revalidateTag("home");
  revalidatePath("/admin/beacon");
  return { ok: true };
}

/** Move a source one slot up or down in display order (priority). The
 *  move_source function (migration 0450) swaps it with its neighbor and
 *  renumbers the whole list in one transaction; a no-op at the ends. Display
 *  order is independent of the default flag and of is_active. */
export async function moveSource(slug: string, direction: "up" | "down"): Promise<ActionResult> {
  await requireAdmin("/admin/beacon");
  if (direction !== "up" && direction !== "down") return fail("Unknown direction.");
  const admin = createAdminClient();
  // Cast until lib/database.types.ts is regenerated after migration 0450.
  const { error } = await admin.rpc(
    "move_source" as never,
    { target_slug: slug, move_up: direction === "up" } as never,
  );
  if (error) return fail(error.message);
  bustMemo("ref:sources");
  // The home page holds its OWN copy of source_registry and format_configs, in
  // an unstable_cache entry with a five minute TTL (lib/home-content.ts). The
  // memo bust above only reaches this process's copy of the header's version,
  // so without this the header would show the change within a minute and the
  // home page would take up to five, which is the kind of inconsistency an
  // admin reports as a bug about the wrong page.
  revalidateTag("home");
  revalidatePath("/admin/beacon");
  return { ok: true };
}

/** Edit a format's public display name. The raw slug is never shown to users;
 *  this display_name is what renders across the site (read live by the UI). */
export async function updateFormatDisplayName(
  formatId: string,
  displayName: string,
): Promise<ActionResult> {
  await requireAdmin("/admin/beacon");
  const name = displayName.trim();
  if (!name) return fail("Display name cannot be empty.");
  if (name.length > 80) return fail("Display name is too long (max 80 characters).");
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("format_configs")
    .update({ display_name: name })
    .eq("id", formatId)
    .select("id");
  if (error) return fail(error.message);
  if (!data?.length) return fail(GONE);
  bustMemo("ref:formats");
  // See the note beside the ref:sources busts above: the home page caches
  // format_configs separately and needs telling too.
  revalidateTag("home");
  revalidatePath("/admin/beacon");
  return { ok: true };
}

export async function upsertValueBand(fields: {
  position: string;
  formatConfigId: string | null;
  /** The text in the boxes: Number("") is 0, so a blank has to be seen here. */
  floor: string;
  ceiling: string;
}): Promise<ActionResult> {
  const { userId } = await requireAdmin("/admin/beacon");
  if (!BAND_POSITIONS.has(fields.position)) return fail("Unknown position.");
  if (!fields.floor.trim() || !fields.ceiling.trim()) {
    return fail("Enter a floor and a ceiling. An empty box is not saved.");
  }
  const floor = Number(fields.floor);
  const ceiling = Number(fields.ceiling);
  if (!Number.isFinite(floor) || !Number.isFinite(ceiling)) {
    return fail("The floor and the ceiling must be numbers.");
  }
  const shape = bandShapeError(floor, ceiling);
  if (shape) return fail(shape);
  const admin = createAdminClient();
  const tooHigh = await floorRaiseError(admin, fields.position, fields.formatConfigId, floor);
  if (tooHigh) return fail(tooHigh);
  // Manual upsert: the unique constraint is split across two partial indexes
  // (global vs per-format), so resolve the existing row first.
  let query = admin
    .from("beacon_value_bands")
    .select("id")
    .eq("position", fields.position);
  query = fields.formatConfigId === null
    ? query.is("format_config_id", null)
    : query.eq("format_config_id", fields.formatConfigId);
  const { data: existing } = await query.maybeSingle();

  const payload = {
    position: fields.position,
    format_config_id: fields.formatConfigId,
    floor,
    ceiling,
    updated_by: userId,
    updated_at: new Date().toISOString(),
  };
  const { error } = existing
    ? await admin.from("beacon_value_bands").update(payload).eq("id", existing.id)
    : await admin.from("beacon_value_bands").insert(payload);
  if (error) return fail(error.message);
  revalidatePath("/admin/beacon");
  return { ok: true };
}

export type CreateSignalResult = { ok: true; created: number; warning?: string } | { ok: false; error: string };

/**
 * Create one manual signal, or, for a draft pick covering a subset of slots, one
 * signal per slot in a single submission.
 *
 * Slot handling for a pick signal:
 *   all three slots (or none named) -> ONE row with pick_position null, which the
 *     engine reads as "every slot in this season and round"
 *   a subset                        -> one row per named slot, so each can be
 *     deactivated on its own later
 */
export async function createManualSignal(fields: {
  target: "player" | "pick";
  playerId: string | null;
  pickSeason: number | null;
  pickRound: number | null;
  /** Slots the pick signal covers. Empty or all three means every slot. */
  pickPositions: string[] | null;
  formatConfigId: string | null;
  adjustmentType: "multiplier" | "delta" | "set_value";
  magnitude: number;
  silent: boolean;
  reason: string;
  decayDays: number | null;
}): Promise<CreateSignalResult> {
  const { userId } = await requireAdmin("/admin/beacon");
  if (!Number.isFinite(fields.magnitude)) return fail("Magnitude must be a number.");
  if (fields.adjustmentType === "multiplier" && fields.magnitude < 0)
    return fail("A multiplier cannot be negative.");
  if (fields.adjustmentType === "set_value" && fields.magnitude < 0)
    return fail("A set value cannot be negative.");
  if (fields.decayDays !== null && (!Number.isInteger(fields.decayDays) || fields.decayDays <= 0))
    return fail("Decay must be a whole number of days greater than 0.");
  if (fields.target === "player" && !fields.playerId) return fail("Pick a player.");

  const admin = createAdminClient();

  const shared = {
    format_config_id: fields.formatConfigId,
    adjustment_type: fields.adjustmentType,
    magnitude: fields.magnitude,
    reason: fields.reason.trim() || null,
    decay_days: fields.decayDays,
    created_by: userId,
  };

  let rows: TablesInsert<"beacon_manual_signals">[];
  if (fields.target === "player") {
    rows = [
      {
        ...shared,
        target: "player",
        player_id: fields.playerId,
        pick_season: null,
        pick_round: null,
        pick_position: null,
        silent: fields.silent,
      },
    ];
  } else {
    const season = fields.pickSeason;
    const round = fields.pickRound;
    if (season === null || !Number.isInteger(season)) return fail("Pick a draft season.");
    if (round === null || !Number.isInteger(round) || round < 1)
      return fail("Pick a draft round.");

    const named = fields.pickPositions ?? [];
    const invalid = named.filter((s) => !isPickSlot(s));
    if (invalid.length > 0) return fail(`Unknown draft slot: ${invalid.join(", ")}.`);
    const unique = [...new Set(named)];
    // Every slot collapses to a single null row, so the whole round is one
    // entry to review and one entry to deactivate.
    const slots: Array<string | null> =
      unique.length === 0 || unique.length === PICK_SLOTS.length ? [null] : unique;

    rows = slots.map((slot) => ({
      ...shared,
      target: "pick",
      player_id: null,
      pick_season: season,
      pick_round: round,
      pick_position: slot,
      // Picks carry no trend chips, so the silent split does not apply to them.
      silent: false,
    }));
  }

  // Checked before the insert, so the new rows are not found.
  const warning =
    fields.adjustmentType === "set_value" ? await olderSetValueWarning(admin, rows) : null;

  const { error } = await admin.from("beacon_manual_signals").insert(rows);
  if (error) return fail(error.message);
  revalidatePath("/admin/beacon");
  return warning
    ? { ok: true, created: rows.length, warning }
    : { ok: true, created: rows.length };
}

/**
 * Says so when an active "set value" signal already covers what the new rows
 * cover. An all-formats signal overlaps every single format, and an every-slot
 * pick signal overlaps every slot. It warns and does not refuse.
 */
async function olderSetValueWarning(
  admin: ReturnType<typeof createAdminClient>,
  rows: TablesInsert<"beacon_manual_signals">[],
): Promise<string | null> {
  const first = rows[0];
  let query = admin
    .from("beacon_manual_signals")
    .select("format_config_id, pick_position, expires_at")
    .eq("is_active", true)
    .eq("adjustment_type", "set_value")
    .eq("target", first.target);
  query =
    first.target === "player"
      ? query.eq("player_id", first.player_id as string)
      : query.eq("pick_season", first.pick_season as number).eq("pick_round", first.pick_round as number);
  const { data, error } = await query;
  if (error) {
    return "The check for an older set value signal could not be read. Look at the signal list for a duplicate.";
  }
  const meets = (a: string | null | undefined, b: string | null | undefined) =>
    a == null || b == null || a === b;
  const now = Date.now();
  const covered = (data ?? []).some(
    (old) =>
      (old.expires_at == null || Date.parse(old.expires_at) > now) &&
      meets(old.format_config_id, first.format_config_id) &&
      rows.some((r) => meets(old.pick_position, r.pick_position)),
  );
  if (!covered) return null;
  const subject = first.target === "player" ? "this player" : "these picks";
  return `An older set value signal is still active for ${subject}. The newest one wins. Deactivate the older one if you no longer want it.`;
}

export async function setManualSignalActive(id: string, isActive: boolean): Promise<ActionResult> {
  await requireAdmin("/admin/beacon");
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("beacon_manual_signals")
    .update({ is_active: isActive })
    .eq("id", id)
    .select("id");
  if (error) return fail(error.message);
  if (!data?.length) return fail(GONE);
  revalidatePath("/admin/beacon");
  return { ok: true };
}

/** A run still marked "running" after this is dead: a little above the 300
 *  second limit of the pages and the cron routes. */
const RUNNING_WINDOW_MS = 330_000;

/**
 * Recompute the full FF Beacon board now: values, then rankings + trends, so the
 * review table reflects the latest settings immediately. Recorded in cron_runs.
 */
export async function recomputeBeacon(): Promise<RecomputeResult> {
  await requireAdmin("/admin/beacon");
  const admin = createAdminClient();
  // Read then start: two presses in the same instant can both pass.
  const { data: running, error: runningError } = await admin
    .from("cron_runs")
    .select("id")
    .in("job_name", ["recalculate-beacon", "recalculate-derived"])
    .eq("status", "running")
    .gt("started_at", new Date(Date.now() - RUNNING_WINDOW_MS).toISOString())
    .limit(1);
  if (runningError) {
    return fail("Could not check for a run in progress, so nothing was started. Try again.");
  }
  if (running?.length) {
    return fail("A recompute or the nightly rebuild is already running. Nothing was started. Try again in a few minutes.");
  }
  let kept: string[] = [];
  try {
    await recordCronRun(admin, "recalculate-beacon", async () => {
      const values = await runCalculateBeaconValues(admin);
      const rankings = await runSeedRankings(admin);
      const trends = await runCalculateTrends(admin);
      // A board that got no values, or that seed-rankings kept, is a failed step
      // here too, so it is emailed.
      const failedSteps = [...values.failedSteps, ...(rankings.failedSteps ?? [])];
      kept = failedSteps;
      return { ok: true as const, failedSteps, trigger: "admin-manual", values, rankings, trends };
    });
  } catch (err) {
    return fail(errMsg(err));
  }
  revalidatePath("/admin/beacon");
  return kept.length > 0 ? { ok: true, kept } : { ok: true };
}
