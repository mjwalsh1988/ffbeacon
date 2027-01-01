import "server-only";

/**
 * Delete one account and everything of that person's the database does not clear
 * by itself. Permanent. Called only from the admin page at
 * /admin/system/accounts/[user_id]/delete, for a deletion request by email.
 *
 * WHAT THE DATABASE DOES ITSELF. Every table with a user_id that cascades goes
 * when the account goes: preferences, bookmarks, ranking boards, draft trackers,
 * game history and votes, Game Plan choices, sync jobs, Manager Pulse runs, the
 * sign-in record, membership periods, the renewal, the Stripe customer id, and the
 * record of every mock draft room whose owner removed them.
 * Orders, their history and membership events stay and lose the account id.
 *
 * WHAT THIS CLEARS, because no foreign key does or because the policy asks for
 * more than one would do:
 *   - the photo folder in Storage, and the files of reviews we wrote
 *   - order_deliverables (the review) and order_admin_snapshots (the copy of the
 *     Game Plan and its choices). The order rows themselves are left alone.
 *   - guide_question_submissions, by account and by the account's CONFIRMED email.
 *     The form takes any address, so an unconfirmed one proves nothing.
 *   - signal_check_analyses that were never shared
 *   - rows keyed on "user:<id>" as text: league_sync_attempts, rate_limit_hits,
 *     signal_scout_activity_counters
 *   - league_refresh_attempts.triggered_by_user_id, which has no foreign key
 *   - the account id kept as data on a membership_events row about a renewal the
 *     site had no record of
 *   - the member's team in every open mock draft room, and any open room they own, which
 *     goes to another person in it or closes. Finished drafts keep their picks.
 *
 * WHAT STOPS IT. An admin account. A Beacon Plus renewal that is live or has a failed
 * cancel still to be retried: the trigger in migration 0405 refuses those two as well,
 * and they are checked here first by the same rule so that nothing is removed from an
 * account that then cannot go. An open card dispute on an order or a donation, because
 * the review and the order files can be evidence. A disputed donation when Stripe did not
 * answer, because a failed check is not a no. One Stripe has no address for stops it only
 * until the admin confirms that it is not this member's: a dispute can stay open for
 * months, and it would otherwise stop every deletion. An unpaid order whose card page is
 * still open, because it could be paid with no account left to give it to. The orders are
 * read again near the end, for one placed or opened in between. Mock draft rooms are
 * left only after that check, so an account that is kept keeps its teams.
 *
 * THE RECORD COMES FIRST. A row in account_deletions (migration 0418) is written before
 * anything is cleared, and nothing is cleared without it. It holds no email address and
 * no name. Its order ids are emptied when the deletion finishes.
 *
 * THE ACCOUNT GOES LAST. Any step before it can fail and the whole thing can be
 * run again, because every step is safe to repeat. The same clearing runs once more
 * afterwards for anything an open page wrote in between. That last pass is tried three
 * times, and it can be run again later from the record, when the account is gone.
 *
 * WHAT THE LAST PASS CANNOT FIND. A message written in between while signed in but sent
 * with another address: the foreign key has already emptied its account id. When the
 * pass is run again later from the record it has no address to look for either, so it
 * cannot find messages at all. A private saved trade in that state is found, because
 * only an account can save one: a private one with no account has lost its owner.
 *
 * What app/privacy/page.tsx and app/terms/page.tsx say about deletion follows this
 * file; change one and change the other.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { ORDER_FILES_BUCKET } from "@/lib/commerce/constants";
import type { Database, Json } from "@/lib/database.types";
import { leaveAllRooms } from "@/lib/mock-draft/server/leave-rooms";
import { retrieveCheckoutSession, stripeMode } from "@/lib/stripe/client";

type Admin = SupabaseClient<Database>;

const AVATAR_BUCKET = "user-avatars";
const PAGE = 1_000;
const ID_CHUNK = 100;
const LIVE_RENEWAL = ["pending", "active", "past_due"];
/** Waits before each try of the last pass. */
const LAST_PASS_WAITS_MS = [0, 500, 2_000];

/** A donation under an open dispute that Stripe has no address for. No donor is known. */
export type UnmatchedDonation = {
  id: string;
  amountCents: number;
  donatedAt: string;
  disputedAt: string | null;
};

export type DeletionTarget = {
  userId: string;
  email: string | null;
  /** The address, only when its owner confirmed it. */
  confirmedEmail: string | null;
  createdAt: string;
  /** Why the account cannot be deleted now, or null. */
  blocked: string | null;
  /** The order that blocks it, when it is one. */
  blockedOrderId: string | null;
  /** Each has to be confirmed as not this member's before the account can be deleted. */
  unmatchedDonations: UnmatchedDonation[];
  /** Paid orders not delivered yet. They stay, with nobody to deliver them to. */
  undeliveredOrders: number;
};

export type DeletionResult =
  | { ok: true; /** The step of the last pass that did not finish, or null. */ failedStep: string | null }
  | { ok: false; error: string };

export const DELETION_ERRORS = {
  missing: "There is no account with that id.",
  already: "This account is already deleted.",
  unread: "The account could not be read. Nothing was deleted. Try again.",
  unrecorded: "The deletion could not be recorded, so nothing was deleted. Try again.",
  confirm: "What you typed does not match this account. Nothing was deleted.",
  admin: "Admin accounts cannot be deleted here.",
  renewal:
    "This account has a Beacon Plus renewal that is still on. Cancel it on the member's page, then delete the account.",
  cancelPending:
    "A cancel of this account's Beacon Plus renewal failed at Stripe and is retried every hour. Delete the account after it succeeds.",
  dispute:
    "An order on this account has an open card dispute. Wait until the dispute is closed, then delete the account.",
  donationDispute:
    "A donation made with this account's email address has an open card dispute. Wait until the dispute is closed, then delete the account.",
  donationUnread:
    "A donation has an open card dispute, and the check with Stripe of who made it could not be completed. Nothing was deleted. Try again.",
  donationUnconfirmed:
    "An open donation dispute cannot be matched to any account, and you have not confirmed that it is not this member's. Nothing was deleted. Reload this page to see the dispute and the box to check.",
  openCheckout:
    "An order on this account has a card payment page that is still open, so it can still be paid. Cancel the order or wait until the page expires, then delete the account.",
  partial:
    "The account was not deleted because one step failed. Some of its data may already be gone. Run it again to finish.",
  recordUnread:
    "The record of this deletion or its orders could not be read, so nothing more was deleted. Try again.",
  renewalAfter:
    "The account was not deleted, but some of its data is already gone. It has a Beacon Plus renewal that is on. Cancel it on the member's page, then run this again to finish.",
  cancelPendingAfter:
    "The account was not deleted, but some of its data is already gone. A cancel of its Beacon Plus renewal failed at Stripe and is retried every hour. Run this again after it succeeds.",
} as const;

export type DeletionState = "started" | "finished" | "last_pass_failed";

/** One row of account_deletions. */
export type DeletionRecord = {
  accountId: string;
  state: DeletionState;
  failedStep: string | null;
  startedAt: string;
  finishedAt: string | null;
  orderIds: string[];
};

type RecordRow = {
  account_id: string;
  state: DeletionState;
  failed_step: string | null;
  started_at: string;
  finished_at: string | null;
  order_ids: string[];
};

const RECORD_COLUMNS = "account_id, state, failed_step, started_at, finished_at, order_ids";

/** Untyped until lib/database.types.ts is regenerated with migration 0418. */
const records = (admin: Admin) => (admin as unknown as SupabaseClient).from("account_deletions");

const toRecord = (row: RecordRow): DeletionRecord => ({
  accountId: row.account_id,
  state: row.state,
  failedStep: row.failed_step,
  startedAt: row.started_at,
  finishedAt: row.finished_at,
  orderIds: row.order_ids,
});

/** The record of one deletion, or null when there is none. Throws on a failed read. */
export async function readDeletionRecord(
  admin: Admin,
  userId: string,
): Promise<DeletionRecord | null> {
  const { data, error } = await records(admin)
    .select(RECORD_COLUMNS)
    .eq("account_id", userId.toLowerCase())
    .maybeSingle();
  check(error);
  return data ? toRecord(data as RecordRow) : null;
}

/** Deletions that did not finish, newest first, 100 at most. Throws on a failed read. */
export async function listUnfinishedDeletions(admin: Admin): Promise<DeletionRecord[]> {
  const { data, error } = await records(admin)
    .select(RECORD_COLUMNS)
    .neq("state", "finished")
    .order("started_at", { ascending: false })
    .order("account_id")
    .limit(100);
  check(error);
  return ((data ?? []) as RecordRow[]).map(toRecord);
}

/** A failed step, with the name an admin is shown. */
class StepError extends Error {
  constructor(
    readonly step: string,
    readonly cause: unknown,
  ) {
    super(`${step}: ${cause instanceof Error ? cause.message : String(cause)}`);
  }
}

async function step(name: string, run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch (err) {
    throw new StepError(name, err);
  }
}

const stepOf = (err: unknown) => (err instanceof StepError ? err.step : "not known");

function check(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

async function readAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    check(error);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

/** What a person must type to confirm: the email address, or the id without one. */
export function confirmationText(target: Pick<DeletionTarget, "userId" | "email">): string {
  return target.email ?? target.userId;
}

type CancelEvent = "subscription_cancel_failed" | "subscription_canceled";

/** When the newest event of a kind was written for any of these ids. 0 for never. */
async function newestEvent(
  admin: Admin,
  kind: CancelEvent,
  column: "subscription_id" | "order_id",
  ids: string[],
): Promise<number> {
  let newest = 0;
  for (const part of chunks(ids, ID_CHUNK)) {
    let query = admin.from("membership_events").select("created_at").eq("kind", kind).in(column, part);
    // By order, only an event that names no renewal counts.
    if (column === "order_id") query = query.is("subscription_id", null);
    const { data, error } = await query.order("created_at", { ascending: false }).limit(1);
    check(error);
    if (data?.[0]) newest = Math.max(newest, Date.parse(data[0].created_at));
  }
  return newest;
}

/**
 * The orders whose own events belong to each renewal, as the delete trigger has it: the
 * order the renewal started from, then an order linked to it that no other renewal
 * started from.
 */
async function ordersOfRenewals(
  admin: Admin,
  renewals: { id: string; origin_order_id: string | null }[],
): Promise<Map<string, string[]>> {
  const out = new Map(renewals.map((r) => [r.id, r.origin_order_id ? [r.origin_order_id] : []]));
  for (const ids of chunks([...out.keys()], ID_CHUNK)) {
    const linked = await readAll((from, to) =>
      admin
        .from("orders")
        .select("id, subscription_id")
        .in("subscription_id", ids)
        .order("id")
        .range(from, to),
    );
    for (const part of chunks(linked, ID_CHUNK)) {
      const starts = await readAll((from, to) =>
        admin
          .from("membership_subscriptions")
          .select("id, origin_order_id")
          .in("origin_order_id", part.map((o) => o.id))
          .order("id")
          .range(from, to),
      );
      for (const { id, subscription_id } of part) {
        if (starts.some((s) => s.origin_order_id === id && s.id !== subscription_id)) continue;
        if (subscription_id) out.get(subscription_id)?.push(id);
      }
    }
  }
  return out;
}

/** The rule of the delete trigger in migration 0405, ahead of time. */
async function renewalBlock(admin: Admin, userId: string): Promise<string | null> {
  const renewals = await readAll((from, to) =>
    admin
      .from("membership_subscriptions")
      .select("id, status, origin_order_id")
      .eq("user_id", userId)
      .order("id")
      .range(from, to),
  );
  if (renewals.some((row) => LIVE_RENEWAL.includes(row.status))) return DELETION_ERRORS.renewal;
  if (renewals.length === 0) return null;

  const orders = await ordersOfRenewals(admin, renewals);
  for (const { id } of renewals) {
    const failed = Math.max(
      await newestEvent(admin, "subscription_cancel_failed", "subscription_id", [id]),
      await newestEvent(admin, "subscription_cancel_failed", "order_id", orders.get(id) ?? []),
    );
    if (failed === 0) continue;
    // Equal times are a finished cancel, as the trigger has it.
    const canceled = await newestEvent(admin, "subscription_canceled", "subscription_id", [id]);
    if (failed > canceled) return DELETION_ERRORS.cancelPending;
  }
  return null;
}

type DisputedRow = {
  id: string;
  stripe_session_id: string;
  livemode: boolean | null;
  amount_total_cents: number;
  created_at: string;
  disputed_at: string | null;
};

/**
 * Why a donation under an open dispute stops the deletion, or null, and the ones nobody
 * can be matched to. The donation ledger holds no donor, so Stripe is asked for the
 * address, and only while a dispute is open. A check that failed stops it too. A donation
 * made with another address cannot be matched, and an account with no address has none to
 * match. The dispute columns come from migration 0413 and are untyped until types are
 * regenerated.
 */
async function donationBlock(
  admin: Admin,
  email: string | null,
): Promise<{ reason: string | null; unmatched: UnmatchedDonation[] }> {
  if (!email) return { reason: null, unmatched: [] };
  const rows = await readAll<DisputedRow>((from, to) =>
    (admin as unknown as SupabaseClient)
      .from("donation_receipts")
      .select("id, stripe_session_id, livemode, amount_total_cents, created_at, disputed_at")
      .not("dispute_status", "is", null)
      .is("dispute_closed_at", null)
      .order("id")
      .range(from, to),
  );
  let unread = false;
  const unmatched: UnmatchedDonation[] = [];
  for (const row of rows) {
    if (stripeMode(row.livemode) === "other") continue;
    const session = await retrieveCheckoutSession(row.stripe_session_id);
    const donor = session.ok ? session.data.customer_details?.email?.trim().toLowerCase() : null;
    if (donor === email.toLowerCase()) {
      return { reason: DELETION_ERRORS.donationDispute, unmatched: [] };
    }
    if (!session.ok) unread = true;
    else if (!donor) {
      unmatched.push({
        id: row.id,
        amountCents: row.amount_total_cents,
        donatedAt: row.created_at,
        disputedAt: row.disputed_at ?? null,
      });
    }
  }
  return { reason: unread ? DELETION_ERRORS.donationUnread : null, unmatched };
}

const readOrders = (admin: Admin, userId: string) =>
  readAll((from, to) =>
    admin
      .from("orders")
      .select(
        "id, payment_method, payment_status, fulfillment_status, stripe_session_id, dispute_status, livemode",
      )
      .eq("user_id", userId)
      .order("id")
      .range(from, to),
  );

type OrderRow = Awaited<ReturnType<typeof readOrders>>[number];

/**
 * Whether a card page was opened in the other Stripe mode. An order has no livemode until
 * it is paid, so the session id says. Nothing here can read or close such a page.
 */
const otherModeSession = (id: string) =>
  (id.startsWith("cs_test_") && stripeMode(false) === "other") ||
  (id.startsWith("cs_live_") && stripeMode(true) === "other");

/** The order that stops the deletion, and why. */
function orderBlock(orders: OrderRow[]): { reason: string; orderId: string } | null {
  const disputed = orders.find(
    (row) => row.dispute_status === "open" && stripeMode(row.livemode) !== "other",
  );
  if (disputed) return { reason: DELETION_ERRORS.dispute, orderId: disputed.id };
  const payable = orders.find(
    (row) =>
      row.payment_method === "stripe" &&
      row.payment_status === "unpaid" &&
      row.stripe_session_id &&
      !otherModeSession(row.stripe_session_id),
  );
  return payable ? { reason: DELETION_ERRORS.openCheckout, orderId: payable.id } : null;
}

type Loaded = DeletionTarget & { orderIds: string[] };
/** What the clearing needs. All of it but the address can come from the record. */
type Clearing = Pick<Loaded, "userId" | "confirmedEmail" | "orderIds">;

/** The sign-in account, or null when there is none. Throws on a failed read. */
async function readUser(admin: Admin, userId: string) {
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error) {
    if (error.status === 404) return null;
    throw new Error(error.message);
  }
  return data.user && data.user.id.toLowerCase() === userId ? data.user : null;
}

/** Null when there is no such account. Throws when anything could not be read. */
async function load(admin: Admin, userId: string): Promise<Loaded | null> {
  const user = await readUser(admin, userId);
  if (!user) return null;

  const prefs = await admin
    .from("user_preferences")
    .select("is_admin")
    .eq("user_id", userId)
    .maybeSingle();
  check(prefs.error);

  const orders = await readOrders(admin, userId);
  const orderIds = orders.map((row) => row.id);
  const email = user.email?.trim() || null;

  let blocked: string | null = null;
  let blockedOrderId: string | null = null;
  if (prefs.data?.is_admin) blocked = DELETION_ERRORS.admin;
  else blocked = await renewalBlock(admin, userId);
  const order = blocked ? null : orderBlock(orders);
  if (order) {
    blocked = order.reason;
    blockedOrderId = order.orderId;
  }
  let unmatchedDonations: UnmatchedDonation[] = [];
  if (!blocked) {
    const donations = await donationBlock(admin, email);
    blocked = donations.reason;
    unmatchedDonations = donations.unmatched;
  }

  return {
    userId,
    email,
    confirmedEmail: user.email_confirmed_at ? email : null,
    createdAt: user.created_at,
    blocked,
    blockedOrderId,
    unmatchedDonations,
    undeliveredOrders: orders.filter(
      (row) =>
        row.payment_status === "paid" &&
        (row.fulfillment_status === "queued" || row.fulfillment_status === "in_progress"),
    ).length,
    orderIds,
  };
}

/** The account as the confirmation page shows it. */
export async function loadDeletionTarget(
  admin: Admin,
  userId: string,
): Promise<DeletionTarget | null> {
  const loaded = await load(admin, userId.toLowerCase());
  if (!loaded) return null;
  const { orderIds: _orderIds, ...target } = loaded;
  return target;
}

/** Every file under a folder, however deep. A folder is listed with no id. */
async function filesUnder(admin: Admin, bucket: string, folder: string, depth = 0): Promise<string[]> {
  if (depth > 5) throw new Error(`folders too deep under ${bucket}`);
  const entries = await readAll((from) =>
    admin.storage
      .from(bucket)
      .list(folder, { limit: PAGE, offset: from, sortBy: { column: "name", order: "asc" } }),
  );
  const files: string[] = [];
  for (const entry of entries) {
    const path = `${folder}/${entry.name}`;
    if (entry.id) files.push(path);
    else files.push(...(await filesUnder(admin, bucket, path, depth + 1)));
  }
  return files;
}

async function removeFolder(admin: Admin, bucket: string, folder: string): Promise<void> {
  for (const paths of chunks(await filesUnder(admin, bucket, folder), ID_CHUNK)) {
    check((await admin.storage.from(bucket).remove(paths)).error);
  }
  // A remove can answer with no error and leave a file, so the folder is read again.
  if ((await filesUnder(admin, bucket, folder)).length > 0) {
    throw new Error(`files left in ${bucket}`);
  }
}

/** The person's messages: sent from the account, or from its confirmed address. */
async function removeMessages(admin: Admin, target: Clearing): Promise<void> {
  check(
    (
      await admin
        .from("guide_question_submissions")
        .delete()
        .eq("submitted_user_id", target.userId)
    ).error,
  );
  const address = target.confirmedEmail?.toLowerCase();
  if (!address) return;
  // The filter only narrows the read: * is a wildcard to the API and cannot be
  // escaped, so the addresses are compared again here.
  const pattern = address.replace(/[\\%_]/g, (c) => `\\${c}`);
  const rows = await readAll((from, to) =>
    admin
      .from("guide_question_submissions")
      .select("id, email")
      .ilike("email", pattern)
      .order("id")
      .range(from, to),
  );
  const ids = rows.filter((r) => r.email?.trim().toLowerCase() === address).map((r) => r.id);
  for (const part of chunks(ids, ID_CHUNK)) {
    check((await admin.from("guide_question_submissions").delete().in("id", part)).error);
  }
}

/** Everything no foreign key clears. Safe to run again. */
async function clearUnlinked(admin: Admin, target: Clearing): Promise<void> {
  const { userId, orderIds } = target;
  const key = `user:${userId}`;

  await step("photo", () => removeFolder(admin, AVATAR_BUCKET, userId));
  await step("order files", async () => {
    for (const id of orderIds) await removeFolder(admin, ORDER_FILES_BUCKET, `orders/${id}`);
  });
  await step("reviews and Game Plan copies", async () => {
    for (const ids of chunks(orderIds, ID_CHUNK)) {
      check((await admin.from("order_deliverables").delete().in("order_id", ids)).error);
      check((await admin.from("order_admin_snapshots").delete().in("order_id", ids)).error);
    }
  });
  await step("messages", () => removeMessages(admin, target));
  await step("private saved trades", async () => {
    check(
      (
        await admin
          .from("signal_check_analyses")
          .delete()
          .eq("user_id", userId)
          .eq("is_public", false)
      ).error,
    );
  });
  await step("limits counted against the account", async () => {
    check((await admin.from("league_sync_attempts").delete().eq("actor_key", key)).error);
    check((await admin.from("rate_limit_hits").delete().eq("key", key)).error);
    check(
      (await admin.from("signal_scout_activity_counters").delete().eq("identity_key", key)).error,
    );
  });
  await step("league refresh history", async () => {
    check(
      (
        await admin
          .from("league_refresh_attempts")
          .update({ triggered_by_user_id: null })
          .eq("triggered_by_user_id", userId)
      ).error,
    );
  });
  await step("membership history", async () => {
    const events = await readAll((from, to) =>
      admin
        .from("membership_events")
        .select("id, data")
        .eq("data->>userId", userId)
        .order("id")
        .range(from, to),
    );
    for (const { id, data } of events) {
      const rest = { ...(data as Record<string, Json>) };
      delete rest.userId;
      check((await admin.from("membership_events").update({ data: rest }).eq("id", id)).error);
    }
  });
}

/** Save how far a deletion got. Best effort: the outcome being reported stands without it. */
async function note(admin: Admin, userId: string, patch: Partial<RecordRow>): Promise<void> {
  try {
    check((await records(admin).update(patch).eq("account_id", userId)).error);
  } catch (err) {
    console.error("[account-deletion] the record was not updated", { accountId: userId, err });
  }
}

/** The pass after the account is gone. Returns the step that did not finish, or null. */
async function lastPass(admin: Admin, target: Clearing): Promise<string | null> {
  let failedStep = "";
  for (const wait of LAST_PASS_WAITS_MS) {
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    try {
      await clearUnlinked(admin, target);
      // Only an account can save a private trade, so one with no account lost its owner.
      await step("private saved trades", async () => {
        check(
          (
            await admin
              .from("signal_check_analyses")
              .delete()
              .is("user_id", null)
              .eq("is_public", false)
          ).error,
        );
      });
      await step("deletion record", async () => {
        const done = {
          state: "finished",
          failed_step: null,
          order_ids: [],
          finished_at: new Date().toISOString(),
        };
        check((await records(admin).update(done).eq("account_id", target.userId)).error);
      });
      return null;
    } catch (err) {
      failedStep = stepOf(err);
      console.error("[account-deletion] the last pass failed", { accountId: target.userId, err });
    }
  }
  await note(admin, target.userId, { state: "last_pass_failed", failed_step: failedStep });
  return failedStep;
}

/**
 * Why the account is still there after the database refused to delete it, or null when it
 * is gone after all. The refusal does not carry the trigger's own words.
 */
async function refusal(admin: Admin, userId: string): Promise<string | null> {
  try {
    if (!(await readUser(admin, userId))) return null;
    const block = await renewalBlock(admin, userId);
    if (block === DELETION_ERRORS.renewal) return DELETION_ERRORS.renewalAfter;
    if (block === DELETION_ERRORS.cancelPending) return DELETION_ERRORS.cancelPendingAfter;
  } catch (err) {
    console.error("[account-deletion] the refusal could not be explained", { accountId: userId, err });
  }
  return DELETION_ERRORS.partial;
}

/**
 * The stored orders that still have no owner. Nothing gives an old order a new owner today.
 * If that ever changes, this keeps the later run away from another member's review.
 */
async function withoutOwner(admin: Admin, orderIds: string[]): Promise<string[]> {
  const owned = new Set<string>();
  for (const ids of chunks(orderIds, ID_CHUNK)) {
    const { data, error } = await admin.from("orders").select("id, user_id").in("id", ids);
    check(error);
    for (const row of data ?? []) if (row.user_id !== null) owned.add(row.id);
  }
  return orderIds.filter((id) => !owned.has(id));
}

/** Run the last pass again for an account that is already gone. */
async function finishDeletion(
  admin: Admin,
  userId: string,
  confirmation: string,
): Promise<DeletionResult> {
  let record: DeletionRecord | null;
  try {
    record = await readDeletionRecord(admin, userId);
  } catch (err) {
    console.error("[account-deletion] record read failed", { accountId: userId, err });
    return { ok: false, error: DELETION_ERRORS.recordUnread };
  }
  if (!record) return { ok: false, error: DELETION_ERRORS.missing };
  if (record.state === "finished") return { ok: false, error: DELETION_ERRORS.already };
  if (confirmation !== userId) return { ok: false, error: DELETION_ERRORS.confirm };
  let orderIds: string[];
  try {
    orderIds = await withoutOwner(admin, record.orderIds);
  } catch (err) {
    console.error("[account-deletion] stored orders read failed", { accountId: userId, err });
    return { ok: false, error: DELETION_ERRORS.recordUnread };
  }
  const target = { userId, confirmedEmail: null, orderIds };
  return { ok: true, failedStep: await lastPass(admin, target) };
}

/**
 * Delete the account, or finish a deletion whose account is already gone. The caller
 * has already checked for an admin; the account, its address and what blocks it are
 * read again here, never taken from the page. checkedDonations are the ids of the
 * unmatched disputed donations the admin was shown and confirmed. They answer for those
 * donations only, never for a matched dispute or a check that failed.
 */
export async function deleteAccount(
  admin: Admin,
  args: { userId: string; confirmation: string; adminId: string; checkedDonations?: string[] },
): Promise<DeletionResult> {
  const userId = args.userId.toLowerCase();
  if (userId === args.adminId.toLowerCase()) return { ok: false, error: DELETION_ERRORS.admin };

  let target: Loaded | null;
  try {
    target = await load(admin, userId);
  } catch (err) {
    console.error("[account-deletion] read failed", { accountId: userId, err });
    return { ok: false, error: DELETION_ERRORS.unread };
  }
  const typed = args.confirmation.trim().toLowerCase();
  if (!target) return finishDeletion(admin, userId, typed);
  if (typed !== confirmationText(target).toLowerCase()) {
    return { ok: false, error: DELETION_ERRORS.confirm };
  }
  if (target.blocked) return { ok: false, error: target.blocked };
  if (target.unmatchedDonations.length > 0) {
    const donationIds = target.unmatchedDonations.map((d) => d.id);
    if (donationIds.some((id) => !args.checkedDonations?.includes(id))) {
      return { ok: false, error: DELETION_ERRORS.donationUnconfirmed };
    }
    // The record has no column for this, so the server log is the only trace of it.
    console.warn("[account-deletion] disputed donations confirmed as not this member's", {
      accountId: userId,
      adminId: args.adminId,
      donationIds,
    });
  }

  try {
    const row = {
      account_id: userId,
      admin_id: args.adminId,
      state: "started",
      failed_step: null,
      order_ids: target.orderIds,
      started_at: new Date().toISOString(),
      finished_at: null,
    };
    check((await records(admin).upsert(row, { onConflict: "account_id" })).error);
  } catch (err) {
    console.error("[account-deletion] the record was not written", { accountId: userId, err });
    return { ok: false, error: DELETION_ERRORS.unrecorded };
  }

  try {
    await clearUnlinked(admin, target);
    const known = new Set(target.orderIds);
    await step("orders changed during the deletion", async () => {
      const orders = await readOrders(admin, userId);
      if (orders.some((row) => !known.has(row.id)) || orderBlock(orders)) {
        throw new Error("an order was placed, opened for payment or disputed meanwhile");
      }
    });
    // After the last check that can keep the account, so a kept account keeps its rooms.
    // Not in clearUnlinked: its last pass runs when the account is already gone.
    await step("mock draft rooms", () => leaveAllRooms(admin, userId));
    await step("sign-in account", async () => {
      check((await admin.auth.admin.deleteUser(userId)).error);
    });
  } catch (err) {
    console.error("[account-deletion] stopped", { accountId: userId, err });
    const failedStep = stepOf(err);
    const error =
      failedStep === "sign-in account" ? await refusal(admin, userId) : DELETION_ERRORS.partial;
    if (error) {
      await note(admin, userId, { failed_step: failedStep });
      return { ok: false, error };
    }
  }

  return { ok: true, failedStep: await lastPass(admin, target) };
}
