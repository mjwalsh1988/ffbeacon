/**
 * The order ledger: reads, the insert, the one path to paid, and the one refund
 * arithmetic.
 *
 * ONE PATH TO PAID. Webhook, reconcile, manual confirm and both complimentary
 * paths all go through `markPaidIfWon`, which is the `try_mark_order_paid` RPC plus
 * the `paid` event, so they cannot disagree about what paid means. The RPC is true
 * for exactly one caller, and only that caller sends the receipt.
 *
 * THE RECEIPT HAS A STATUS. `sendReceipt` is the only sender of E1, E3 and E13 and
 * owns `receipt_email_status`. "Sent in the background" is never the only record.
 *
 * ONE REFUND ARITHMETIC. `refundDecision` is shared by the Stripe event, the
 * admin's button and a lost chargeback. `refunded_cents` only grows and never
 * passes `amount_cents`, which is what makes the button and the webhook idempotent
 * with each other.
 *
 * Lists select the columns they draw and never `context`, which can hold a whole
 * stored Blueprint view of about 40 KB per row.
 *
 * Logs name order ids and numbers, never an address.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";
import type { JsonColumn } from "@/lib/json-column";
import { sendEmail } from "@/lib/email/send";
import { renderOrderEmail, type OrderEmailExtra, type OrderEmailTemplate } from "@/lib/email/order-emails";
import { ORDER_NUMBER_RE, formatMoney } from "./constants";
import type { CommerceSettings } from "./default-settings";
import {
  ATTENTION_COLUMNS,
  attentionFilter,
  attentionHint,
  revenueOver,
  revenueWeeks,
  turnaroundDays,
  type AttentionFields,
  type RevenueRow,
  type WeekBucket,
} from "./figures";
import { readCardBlock } from "@/lib/membership/open-chargebacks";
import { fulfillMembershipOrder, type MembershipFulfillment } from "@/lib/membership/fulfill";
import { revokePeriodForOrder } from "@/lib/membership/grants";
import { loadMembershipSettings } from "@/lib/membership/settings";
import { COUPON_NOT_VALID } from "./coupons";
import { lookupCustomers, lookupCustomersStrict } from "./customers";
import { recordEarlierRefund, type EarlierRefund } from "./earlier-refund";
import { notifyOrderPaid } from "./notify";
import type {
  DisputeStatus,
  EventActor,
  EventKind,
  FulfillmentStatus,
  Order,
  OrderContext,
  OrderDeliverable,
  OrderEvent,
  OrderIntake,
  OrderMessage,
  PaidVia,
  PaymentMethod,
  PaymentStatus,
  Product,
  ProductSnapshot,
} from "./types";

type Client = SupabaseClient<Database>;

const DAY_MS = 24 * 60 * 60 * 1000;

export const ORDER_PAGE_SIZE = 25;
export const CUSTOMER_ORDER_PAGE_SIZE = 20;

/**
 * The columns a list row draws. `context` stays out; see the header. A team review
 * fills `team_name` and `league_name`; a trade review fills `summary` instead.
 */
export const OWNER_LIST_COLUMNS =
  "id, order_number, user_id, amount_cents, refunded_cents, payment_method, payment_status, fulfillment_status, livemode, due_at, delivered_at, created_at, product_name:product_snapshot->>name, team_name:context->>teamName, league_name:context->>leagueName, summary:context->>summary";

export const LIST_COLUMNS =
  "id, order_number, user_id, amount_cents, refunded_cents, payment_method, payment_status, fulfillment_status, dispute_status, livemode, due_at, delivered_at, created_at, product_name:product_snapshot->>name, team_name:context->>teamName, league_name:context->>leagueName, summary:context->>summary";

export type OrderListRow = {
  id: string;
  order_number: string;
  user_id: string | null;
  amount_cents: number;
  refunded_cents: number;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  fulfillment_status: FulfillmentStatus;
  dispute_status?: DisputeStatus | null;
  livemode: boolean | null;
  due_at: string | null;
  delivered_at: string | null;
  created_at: string;
  product_name: string | null;
  team_name: string | null;
  league_name: string | null;
  summary?: string | null;
};

/** The line under the product name in a list: the team and league, or the trade. */
export function listSubjectLine(row: Pick<OrderListRow, "team_name" | "league_name" | "summary">): string {
  if (row.summary) return row.summary;
  if (row.team_name && row.league_name) return `${row.team_name} in ${row.league_name}`;
  return row.team_name ?? row.league_name ?? "";
}

export type OrderPage = { rows: OrderListRow[]; total: number; pageSize: number };

function pageRange(page: number, size: number): [number, number] {
  const p = Math.max(1, Math.floor(page) || 1);
  return [(p - 1) * size, p * size - 1];
}

/* -------------------------------------------------------------------------- */
/* Pricing                                                                     */
/* -------------------------------------------------------------------------- */

export type PriceCheck =
  | { ok: true; amountCents: number; complimentary: boolean }
  | { ok: false };

/**
 * The server's total against the one the form displayed. A difference refuses the
 * order, and so does a form that disagrees with the server about whether payment
 * is needed at all, which only happens when the page is stale.
 */
export function checkPrice(args: {
  listPriceCents: number;
  discountCents: number;
  expectedCents: number;
  paymentMethod: "stripe" | "paypal" | "venmo" | "none";
}): PriceCheck {
  const amountCents = Math.max(0, args.listPriceCents - args.discountCents);
  if (amountCents !== args.expectedCents) return { ok: false };
  if (amountCents === 0 && args.paymentMethod !== "none") return { ok: false };
  if (amountCents > 0 && args.paymentMethod === "none") return { ok: false };
  return { ok: true, amountCents, complimentary: amountCents === 0 };
}

/* -------------------------------------------------------------------------- */
/* Events                                                                      */
/* -------------------------------------------------------------------------- */

export type EventInput = {
  orderId: string;
  kind: EventKind;
  actor: EventActor;
  actorUserId?: string | null;
  visible?: boolean;
  title: string;
  body?: string | null;
  data?: Record<string, unknown> | null;
};

/** Write one timeline row. A failed write is logged; it never stops the caller. */
/** False when the row was not written. Most callers go on without it. */
export async function insertEvent(admin: Client, event: EventInput): Promise<boolean> {
  const { error } = await admin.from("order_events").insert({
    order_id: event.orderId,
    kind: event.kind,
    actor: event.actor,
    actor_user_id: event.actorUserId ?? null,
    visible_to_customer: event.visible ?? true,
    title: event.title.slice(0, 160),
    body: event.body ? event.body.slice(0, 5000) : null,
    data: (event.data ?? null) as Json,
  });
  if (error) console.error("[orders] event write failed", event.orderId, error.message);
  return !error;
}

/* -------------------------------------------------------------------------- */
/* Create                                                                      */
/* -------------------------------------------------------------------------- */

export type CreateOrderArgs = {
  userId: string;
  product: Product;
  snapshot: ProductSnapshot;
  origin: "customer" | "admin";
  listPriceCents: number;
  discountCents: number;
  amountCents: number;
  paymentMethod: PaymentMethod;
  paymentStatus: "unpaid" | "awaiting_confirmation";
  expiresAt: string | null;
  couponId: string | null;
  couponCode: string | null;
  context: OrderContext;
  intake: OrderIntake;
  /** Who the `created` event names, and how. */
  createdActor: EventActor;
  createdActorUserId?: string | null;
  createdTitle: string;
  /** A note to the customer, kept on the `created` event for the receipt. */
  createdNote?: string;
  /** Set for a membership renewal; unique per invoice. */
  stripeInvoiceId?: string;
  subscriptionId?: string;
};

export type CreateOrderOutcome =
  | { ok: true; order: Order }
  | { ok: false; reason: "coupon" | "failed"; message: string };

const ORDER_FAILED = "We could not place the order. Try again in a moment.";

/** The sentences for the refusals raised by orders_enforce_coupon_limits. */
const COUPON_TRIGGER_MESSAGES: Record<string, string> = {
  coupon_locked: COUPON_NOT_VALID,
  coupon_used_up: "That code has been used up.",
  coupon_user_limit: "You have already used that code.",
};

/** The coupon sentence for a database error, or null when it is something else. */
export function couponTriggerMessage(message: string | null | undefined): string | null {
  const key = Object.keys(COUPON_TRIGGER_MESSAGES).find((k) => message?.includes(k));
  return key ? COUPON_TRIGGER_MESSAGES[key] : null;
}

/** The insert and its first events. Returns null when the row could not be written. */
export async function createOrder(admin: Client, args: CreateOrderArgs): Promise<Order | null> {
  const result = await createOrderResult(admin, args);
  return result.ok ? result.order : null;
}

/** createOrder, saying why when the row could not be written. */
export async function createOrderResult(
  admin: Client,
  args: CreateOrderArgs,
): Promise<CreateOrderOutcome> {
  const { data, error } = await admin
    .from("orders")
    .insert({
      user_id: args.userId,
      product_id: args.product.id,
      product_snapshot: args.snapshot as unknown as JsonColumn,
      origin: args.origin,
      list_price_cents: args.listPriceCents,
      discount_cents: args.discountCents,
      amount_cents: args.amountCents,
      payment_method: args.paymentMethod,
      payment_status: args.paymentStatus,
      fulfillment_status: "pending_payment",
      expires_at: args.expiresAt,
      coupon_id: args.couponId,
      coupon_code: args.couponCode,
      context: args.context as unknown as JsonColumn,
      intake: args.intake as unknown as JsonColumn,
      ...(args.stripeInvoiceId ? { stripe_invoice_id: args.stripeInvoiceId } : {}),
      ...(args.subscriptionId ? { subscription_id: args.subscriptionId } : {}),
    })
    .select("*")
    .single();
  if (error || !data) {
    console.error("[orders] insert failed", error?.message);
    const coupon = couponTriggerMessage(error?.message);
    return coupon
      ? { ok: false, reason: "coupon", message: coupon }
      : { ok: false, reason: "failed", message: ORDER_FAILED };
  }
  const order = data as unknown as Order;

  await insertEvent(admin, {
    orderId: order.id,
    kind: "created",
    actor: args.createdActor,
    actorUserId: args.createdActorUserId ?? null,
    title: args.createdTitle,
    data: {
      method: args.paymentMethod,
      listPriceCents: args.listPriceCents,
      discountCents: args.discountCents,
      ...(args.createdNote ? { note: args.createdNote } : {}),
    },
  });
  if (args.couponCode) {
    await insertEvent(admin, {
      orderId: order.id,
      kind: "coupon_applied",
      actor: "system",
      title: `Code ${args.couponCode} applied`,
      body: `${formatMoney(args.discountCents)} off`,
    });
  }
  return { ok: true, order };
}

/* -------------------------------------------------------------------------- */
/* Reads                                                                       */
/* -------------------------------------------------------------------------- */

export type OrderDetail = {
  order: Order;
  events: OrderEvent[];
  messages: OrderMessage[];
  deliverables: OrderDeliverable[];
  /** Which parts of the history did not load, so their empty lists say nothing. */
  unread?: { events: boolean; messages: boolean };
};

/**
 * What an owner may select (migration 0353). Chargeback, duplicate, mismatch, refund
 * note and receipt delivery columns are for the admin alone.
 */
export const OWNER_ORDER_COLUMNS =
  "id, order_number, user_id, product_id, product_snapshot, origin, list_price_cents, discount_cents, amount_cents, currency, payment_method, payment_status, fulfillment_status, stripe_session_id, stripe_session_attempts, stripe_session_expires_at, stripe_payment_intent_id, livemode, external_payment_reference, customer_reported_paid_at, paid_at, paid_via, due_at, started_at, delivered_at, expires_at, reminder_sent_at, cancelled_at, refunded_cents, refunded_at, context, intake, coupon_id, coupon_code, created_at, updated_at";

/**
 * Null only ever means there is no such order for this client. A failed read of
 * the order or of its review throws, so a paid order is never "not found" and a
 * delivered one is never shown empty. History and messages can fail alone.
 */
async function loadDetail(
  client: Client,
  orderId: string,
  columns: string,
): Promise<OrderDetail | null> {
  const { data, error } = await client.from("orders").select(columns).eq("id", orderId).maybeSingle();
  if (error) throw new Error(`The order read failed: ${error.message}`);
  if (!data) return null;

  const [events, messages, deliverables] = await Promise.all([
    client.from("order_events").select("*").eq("order_id", orderId).order("created_at"),
    client.from("order_messages").select("*").eq("order_id", orderId).order("created_at"),
    client
      .from("order_deliverables")
      .select("*")
      .eq("order_id", orderId)
      .order("sort_order")
      .order("created_at"),
  ]);
  if (deliverables.error) {
    throw new Error(`The review read failed: ${deliverables.error.message}`);
  }
  if (events.error) console.error("[orders] events read failed", orderId, events.error.message);
  if (messages.error) console.error("[orders] messages read failed", orderId, messages.error.message);
  return {
    order: data as unknown as Order,
    events: (events.data ?? []) as OrderEvent[],
    messages: messages.data ?? [],
    deliverables: (deliverables.data ?? []) as OrderDeliverable[],
    unread: { events: !!events.error, messages: !!messages.error },
  };
}

/** Pass the SESSION client: RLS is what makes a foreign id return nothing. */
export function loadOrderForOwner(session: Client, orderId: string): Promise<OrderDetail | null> {
  return loadDetail(session, orderId, OWNER_ORDER_COLUMNS);
}

/** Pass the service role client. Every event and every draft comes back. */
export function loadOrderForAdmin(admin: Client, orderId: string): Promise<OrderDetail | null> {
  return loadDetail(admin, orderId, "*");
}

/** One order row by id, for an action to re-read before it touches anything. */
export async function readOrder(admin: Client, orderId: string): Promise<Order | null> {
  const { data, error } = await admin.from("orders").select("*").eq("id", orderId).maybeSingle();
  if (error) console.error("[orders] read failed", orderId, error.message);
  return (data as unknown as Order | null) ?? null;
}

/** readOrder, but a failed read throws: null here only ever means no such order. */
export async function readOrderStrict(admin: Client, orderId: string): Promise<Order | null> {
  const { data, error } = await admin.from("orders").select("*").eq("id", orderId).maybeSingle();
  if (error) throw new Error(`The order read failed: ${error.message}`);
  return (data as unknown as Order | null) ?? null;
}

/**
 * failed: the read did not answer, so the empty rows say nothing about whether
 * there are orders. page: the page read, which is the last one when the page
 * asked for is past it.
 */
export type OwnerOrderPage = OrderPage & { failed: boolean; page: number };

/** PostgREST's answer to a range that starts past the last row. */
const PAST_THE_END = "PGRST103";

/** Pass the SESSION client, so RLS scopes the list. */
export async function listOrdersForOwner(session: Client, page: number): Promise<OwnerOrderPage> {
  const size = CUSTOMER_ORDER_PAGE_SIZE;
  const [from, to] = pageRange(page, size);
  const { data, count, error } = await session
    .from("orders")
    .select(OWNER_LIST_COLUMNS, { count: "exact" })
    .order("created_at", { ascending: false })
    .order("id")
    .range(from, to);
  const rows = (data ?? []) as unknown as OrderListRow[];
  const failed: OwnerOrderPage = { rows: [], total: 0, pageSize: size, page, failed: true };
  if (page > 1 && (error ? error.code === PAST_THE_END : rows.length === 0)) {
    const all = await session.from("orders").select("id", { count: "exact", head: true });
    if (all.error) {
      console.error("[orders] owner count failed", all.error.message);
      return failed;
    }
    const last = Math.max(1, Math.ceil((all.count ?? 0) / size));
    // Always an earlier page, so this ends even if rows change between reads.
    return listOrdersForOwner(session, Math.min(last, page - 1));
  }
  if (error) {
    console.error("[orders] owner list failed", error.message);
    return failed;
  }
  return { rows, total: count ?? rows.length, pageSize: size, page, failed: false };
}

/** A null figure is a read that failed. It is never shown as zero or as a part sum. */
export type OwnerFigures = { open: number | null; delivered: number | null; spentCents: number | null };

/**
 * Keeps membership orders out of a review figure. A null test is needed because a
 * row with no intake_form would otherwise be dropped by the inequality.
 */
export const REVIEW_ORDERS_ONLY =
  "product_snapshot->>intake_form.is.null,product_snapshot->>intake_form.neq.membership";

/** The list page's three tiles. Counts use head requests; only Spent reads rows. */
export async function loadOwnerFigures(session: Client): Promise<OwnerFigures> {
  const [open, delivered] = await Promise.all([
    session
      .from("orders")
      .select("id", { count: "exact", head: true })
      .not("fulfillment_status", "in", "(delivered,cancelled)")
      .neq("payment_status", "expired"),
    session
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("fulfillment_status", "delivered")
      .or(REVIEW_ORDERS_ONLY),
  ]);

  if (open.error) console.error("[orders] open count failed", open.error.message);
  if (delivered.error) console.error("[orders] delivered count failed", delivered.error.message);

  let spentCents: number | null = 0;
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await session
      .from("orders")
      .select("id, amount_cents, refunded_cents")
      .in("payment_status", ["paid", "refunded"])
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) {
      console.error("[orders] spent read failed", error.message);
      spentCents = null;
      break;
    }
    for (const row of data ?? []) spentCents += row.amount_cents - row.refunded_cents;
    if ((data ?? []).length < PAGE) break;
  }
  return {
    open: open.error ? null : open.count,
    delivered: delivered.error ? null : delivered.count,
    spentCents,
  };
}

export type AdminView = "attention" | "queue" | "awaiting" | "delivered" | "closed" | "all";

export const ADMIN_VIEWS: AdminView[] = [
  "attention",
  "queue",
  "awaiting",
  "delivered",
  "closed",
  "all",
];

/** Starts a range past the last row: an empty page, not a failed read. */
function pastTheEnd(error: { code?: string }): boolean {
  return error.code === PAST_THE_END;
}

/** The emails that tell a customer their review is there to read. */
const DELIVERY_TEMPLATES = ["E5", "E12"];
/** The most ids the attention filter carries, newest failures first. */
const DELIVERY_FAILED_CAP = 150;

/** How far back a delivery with no "delivered" event is still looked for. */
const UNTOLD_DAYS = 30;

/**
 * Paid, delivered review orders from the last 30 days with no "delivered" event:
 * a publish that stopped half way, so no email was even tried.
 */
async function loadUntoldDeliveryIds(admin: Client, now: Date): Promise<string[]> {
  const PAGE = 1000;
  const since = new Date(now.getTime() - UNTOLD_DAYS * DAY_MS).toISOString();
  const ids: string[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from("orders")
      .select("id")
      .eq("payment_status", "paid")
      .eq("fulfillment_status", "delivered")
      .gte("delivered_at", since)
      .or(REVIEW_ORDERS_ONLY)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`The delivered order read failed: ${error.message}`);
    ids.push(...(data ?? []).map((row) => row.id));
    if ((data ?? []).length < PAGE) break;
  }
  const untold = new Set(ids);
  const CHUNK = 100;
  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = ids.slice(i, i + CHUNK);
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await admin
        .from("order_events")
        .select("order_id")
        .eq("kind", "delivered")
        .in("order_id", chunk)
        .order("id")
        .range(from, from + PAGE - 1);
      if (error) throw new Error(`The delivery event read failed: ${error.message}`);
      for (const row of data ?? []) untold.delete(row.order_id);
      if ((data ?? []).length < PAGE) break;
    }
  }
  return [...untold];
}

/**
 * Orders whose customer may not know the review is ready: the latest "review is
 * ready" email failed (a failed or skipped send with no later one that went out),
 * or a recent delivery has no "delivered" event. Throws on a failed read, so
 * Needs attention never reads as clear when it was not checked.
 */
export async function loadFailedDeliveryOrderIds(
  admin: Client,
  now: Date = new Date(),
): Promise<string[]> {
  const PAGE = 1000;
  const read = async (statuses: string[], orderIds: string[] | null) => {
    const rows: Array<{ order_id: string; created_at: string }> = [];
    for (let from = 0; ; from += PAGE) {
      let query = admin
        .from("order_events")
        .select("order_id, created_at")
        .eq("kind", "email_sent")
        .in("data->>template", DELIVERY_TEMPLATES)
        .in("data->>status", statuses);
      if (orderIds) query = query.in("order_id", orderIds);
      const { data, error } = await query
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, from + PAGE - 1);
      if (error) throw new Error(`The delivery email read failed: ${error.message}`);
      rows.push(...(data ?? []));
      if ((data ?? []).length < PAGE) return rows;
    }
  };

  const latestFailed = new Map<string, number>();
  for (const row of await read(["failed", "skipped"], null)) {
    if (!latestFailed.has(row.order_id)) latestFailed.set(row.order_id, Date.parse(row.created_at));
  }
  const ids = [...latestFailed.keys()];
  const CHUNK = 100;
  for (let i = 0; i < ids.length; i += CHUNK) {
    for (const row of await read(["sent"], ids.slice(i, i + CHUNK))) {
      const failedAt = latestFailed.get(row.order_id);
      if (failedAt !== undefined && Date.parse(row.created_at) > failedAt) {
        latestFailed.delete(row.order_id);
      }
    }
  }
  const left = [...new Set([...(await loadUntoldDeliveryIds(admin, now)), ...latestFailed.keys()])];
  if (left.length > DELIVERY_FAILED_CAP) {
    console.error("[orders] more failed delivery emails than Needs attention holds", left.length);
  }
  return left.slice(0, DELIVERY_FAILED_CAP);
}

/** Throws when the list cannot be read, so a failure is never an empty list. */
export async function listOrdersForAdmin(
  admin: Client,
  view: AdminView,
  page: number,
  now: Date = new Date(),
): Promise<OrderPage> {
  const [from, to] = pageRange(page, ORDER_PAGE_SIZE);
  let query = admin.from("orders").select(LIST_COLUMNS, { count: "exact" });
  switch (view) {
    case "attention":
      query = query
        .or(attentionFilter(now, await loadFailedDeliveryOrderIds(admin, now)))
        .order("created_at", { ascending: false });
      break;
    case "queue":
      query = query
        .in("fulfillment_status", ["queued", "in_progress"])
        .order("due_at", { ascending: true, nullsFirst: false });
      break;
    case "awaiting":
      query = query
        .in("payment_status", ["unpaid", "awaiting_confirmation"])
        .is("customer_reported_paid_at", null)
        .order("created_at", { ascending: false });
      break;
    case "delivered":
      query = query
        .eq("fulfillment_status", "delivered")
        .or(REVIEW_ORDERS_ONLY)
        .order("delivered_at", { ascending: false, nullsFirst: false });
      break;
    case "closed":
      query = query
        .in("payment_status", ["cancelled", "refunded", "expired"])
        .order("created_at", { ascending: false });
      break;
    case "all":
      query = query.order("created_at", { ascending: false });
      break;
  }
  const { data, count, error } = await query.order("id").range(from, to);
  if (error && !pastTheEnd(error)) throw new Error(`The order list read failed: ${error.message}`);
  return {
    rows: (data ?? []) as unknown as OrderListRow[],
    total: count ?? 0,
    pageSize: ORDER_PAGE_SIZE,
  };
}

export type OrderSearchKind = "order-number" | "id" | "email";

/** Which search this text is. Pure. */
export function searchKind(q: string): OrderSearchKind | null {
  const trimmed = q.trim();
  if (ORDER_NUMBER_RE.test(trimmed.toUpperCase())) return "order-number";
  if (/^[0-9a-f-]{36}$/.test(trimmed.toLowerCase())) return "id";
  return trimmed.length >= 2 ? "email" : null;
}

export type AdminFigures = {
  attention: number;
  attentionHint: string | null;
  queued: number;
  inProgress: number;
  awaiting: number;
  revenue30Cents: number;
  weeks: WeekBucket[];
  turnaroundDays: number | null;
};

async function readRevenueRows(admin: Client, sinceIso: string): Promise<RevenueRow[]> {
  const rows: RevenueRow[] = [];
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from("orders")
      .select("id, amount_cents, refunded_cents, paid_at, livemode, payment_status")
      .gte("paid_at", sinceIso)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as unknown as RevenueRow[]));
    if ((data ?? []).length < PAGE) break;
  }
  return rows;
}

/** The six tiles and the twelve bars. None of the reads is per order. A failure throws. */
export async function loadAdminFigures(admin: Client, now: Date): Promise<AdminFigures> {
  const countWhere = () => admin.from("orders").select("id", { count: "exact", head: true });
  const since30 = new Date(now.getTime() - 30 * DAY_MS).toISOString();
  // Twelve weeks ending Sunday can reach back as far as 13 calendar weeks.
  const since13Weeks = new Date(now.getTime() - 91 * DAY_MS).toISOString();

  const deliveryFailed = await loadFailedDeliveryOrderIds(admin, now);
  const [attention, queued, inProgress, awaiting, revenueRows, delivered] = await Promise.all([
    // The exact count rides along with the rows, so the figure is right past the
    // 1000-row cap even when the hint's breakdown is over the first thousand.
    admin
      .from("orders")
      .select(`id, ${ATTENTION_COLUMNS}`, { count: "exact" })
      .or(attentionFilter(now, deliveryFailed))
      .limit(1000),
    countWhere().eq("fulfillment_status", "queued").eq("payment_status", "paid"),
    countWhere().eq("fulfillment_status", "in_progress"),
    countWhere()
      .in("payment_status", ["unpaid", "awaiting_confirmation"])
      .is("customer_reported_paid_at", null),
    readRevenueRows(admin, since13Weeks),
    admin
      .from("orders")
      .select("paid_at, delivered_at")
      .gte("delivered_at", since30)
      .or(REVIEW_ORDERS_ONLY)
      .limit(1000),
  ]);

  // A tile never shows zero for a count that was not read.
  for (const read of [attention, queued, inProgress, awaiting, delivered]) {
    if (read.error) throw new Error(`The order figures read failed: ${read.error.message}`);
  }
  const failedIds = new Set(deliveryFailed);
  const attentionRows = ((attention.data ?? []) as unknown as Array<AttentionFields & { id: string }>).map(
    (row) => ({ ...row, delivery_email_failed: failedIds.has(row.id) }),
  );
  return {
    attention: attention.count ?? attentionRows.length,
    attentionHint: attentionHint(attentionRows, now),
    queued: queued.count ?? 0,
    inProgress: inProgress.count ?? 0,
    awaiting: awaiting.count ?? 0,
    revenue30Cents: revenueOver(revenueRows, now, 30),
    weeks: revenueWeeks(revenueRows, now),
    turnaroundDays: turnaroundDays(delivered.data ?? []),
  };
}

/* -------------------------------------------------------------------------- */
/* Capacity and duplicates                                                     */
/* -------------------------------------------------------------------------- */

/**
 * What is compared to the cap. Pending orders count because a Stripe payment
 * cannot be refused after the fact: a door checked only at payment time would let
 * any number of unpaid orders be created and all be paid later. A count followed
 * by an insert is not atomic, and two orders in one second can take this one past
 * the cap. That is accepted rather than solved with a lock.
 */
export async function countOpenOrders(
  admin: Client,
  settings: CommerceSettings,
  now: Date = new Date(),
): Promise<number> {
  const working = await admin
    .from("orders")
    .select("id", { count: "exact", head: true })
    .in("fulfillment_status", ["queued", "in_progress"]);
  if (working.error) throw new Error(working.error.message);
  if (!settings.storefront.countPendingPayment) return working.count ?? 0;

  const pending = await admin
    .from("orders")
    .select("id", { count: "exact", head: true })
    .in("payment_status", ["unpaid", "awaiting_confirmation"])
    .or(REVIEW_ORDERS_ONLY)
    .gt("expires_at", now.toISOString());
  if (pending.error) throw new Error(pending.error.message);
  return (working.count ?? 0) + (pending.count ?? 0);
}

/**
 * One account's unpaid review orders that still hold a place, for the limit of
 * MAX_UNPAID_REVIEWS_PER_ACCOUNT, and how many of them the customer has said are
 * paid. Membership orders are left out. A count followed
 * by an insert can be passed by a request sent at the same instant, which is
 * accepted as it is for the store's own limit.
 */
export async function countUnpaidReviews(
  admin: Client,
  userId: string,
  now: Date = new Date(),
): Promise<{ total: number; reported: number }> {
  const held = () =>
    admin
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .in("payment_status", ["unpaid", "awaiting_confirmation"])
      .or(REVIEW_ORDERS_ONLY)
      .gt("expires_at", now.toISOString());
  const [total, reported] = await Promise.all([
    held(),
    held().not("customer_reported_paid_at", "is", null),
  ]);
  const failure = total.error ?? reported.error;
  if (failure) throw new Error(failure.message);
  return { total: total.count ?? 0, reported: reported.count ?? 0 };
}

/**
 * An UNPAID order for the same thing. A paid one is never a duplicate. "The same
 * thing" is the product plus the context keys that name its subject: league and
 * roster for a team review, the share id for a trade review.
 */
export async function findOpenDuplicate(
  admin: Client,
  args: { userId: string; productId: string; contextKeys: Record<string, string> },
): Promise<string | null> {
  let query = admin
    .from("orders")
    .select("id")
    .eq("user_id", args.userId)
    .eq("product_id", args.productId);
  for (const [key, value] of Object.entries(args.contextKeys)) {
    query = query.eq(`context->>${key}`, value);
  }
  const { data, error } = await query
    .in("payment_status", ["unpaid", "awaiting_confirmation"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  // Not null: that would read as "no open order" and place a second one.
  if (error) throw new Error(`The duplicate order check failed: ${error.message}`);
  return data?.id ?? null;
}

export type ReviewInProgress = {
  orderId: string;
  orderNumber: string;
  productName: string;
  teamName: string;
  dueAt: string | null;
};

/** The reader's paid, unfinished reviews in this league, by roster id. Null when unread. */
export async function findReviewsInProgress(
  session: Client,
  sleeperLeagueId: string,
): Promise<Record<number, ReviewInProgress> | null> {
  const { data, error } = await session
    .from("orders")
    .select(
      "id, order_number, due_at, created_at, product_name:product_snapshot->>name, team_name:context->>teamName, roster_id:context->>rosterId",
    )
    .eq("context->>sleeperLeagueId", sleeperLeagueId)
    .eq("payment_status", "paid")
    .in("fulfillment_status", ["queued", "in_progress"])
    .order("created_at", { ascending: true })
    .limit(100);
  if (error) {
    console.error("[orders] in-progress read failed", error.message);
    return null;
  }

  const byRoster: Record<number, ReviewInProgress> = {};
  type Row = {
    id: string;
    order_number: string;
    due_at: string | null;
    product_name: string | null;
    team_name: string | null;
    roster_id: string | null;
  };
  for (const row of (data ?? []) as unknown as Row[]) {
    const rosterId = Number(row.roster_id);
    if (!Number.isInteger(rosterId)) continue;
    byRoster[rosterId] = {
      orderId: row.id,
      orderNumber: row.order_number,
      productName: row.product_name ?? "review",
      teamName: row.team_name ?? "this team",
      dueAt: row.due_at,
    };
  }
  return byRoster;
}

/* -------------------------------------------------------------------------- */
/* Email to the customer                                                       */
/* -------------------------------------------------------------------------- */

/** One `order_customer_identities` call. Read at send time, never from a request. */
export async function customerEmailFor(
  admin: Client,
  userId: string | null,
): Promise<string | null> {
  if (!userId) return null;
  const customers = await lookupCustomers(admin, [userId]);
  return customers.get(userId)?.email ?? null;
}

export type EmailOutcome = "sent" | "failed" | "skipped";

export type EmailCustomerResult = {
  status: EmailOutcome;
  subject: string;
  resendId: string | null;
  error: string | null;
};

/**
 * Build, send and record one customer email.
 *
 * No `replyTo` is passed, so the default michael@ffbeacon.com applies; a test holds
 * that line. The template and its extras go on the event so a failed send can be
 * rebuilt by the Resend button.
 */
export async function emailCustomer(
  admin: Client,
  order: Order,
  template: OrderEmailTemplate,
  extra: OrderEmailExtra = {},
  actor: EventActor = "system",
  actorUserId: string | null = null,
): Promise<EmailCustomerResult> {
  // A membership email states how long confirming a payment takes, which the admin sets.
  const settings =
    order.context?.kind === "membership" ? await loadMembershipSettings(admin) : undefined;
  const built = renderOrderEmail(template, order, extra, settings);
  // Strict: a failed lookup is not an account with no address.
  let to: string | null = null;
  let lookupFailed = false;
  if (order.user_id) {
    try {
      to = (await lookupCustomersStrict(admin, [order.user_id])).get(order.user_id)?.email ?? null;
    } catch {
      lookupFailed = true;
    }
  }

  let result: EmailCustomerResult;
  if (!to) {
    result = {
      status: "failed",
      subject: built.subject,
      resendId: null,
      error: lookupFailed ? "The address could not be looked up" : "No email address on the account",
    };
  } else {
    const sent = await sendEmail({ to, subject: built.subject, html: built.html, text: built.text });
    if (sent.ok) {
      result = { status: "sent", subject: built.subject, resendId: sent.id, error: null };
    } else if (sent.skipped) {
      result = {
        status: "skipped",
        subject: built.subject,
        resendId: null,
        error: "RESEND_API_KEY is not configured",
      };
    } else {
      result = { status: "failed", subject: built.subject, resendId: null, error: sent.error };
    }
  }

  await insertEvent(admin, {
    orderId: order.id,
    kind: "email_sent",
    actor,
    actorUserId,
    // A failed send is the admin's to see, with a Resend beside it.
    visible: result.status === "sent",
    title: `Email sent: ${built.subject}`,
    data: {
      template,
      extra,
      status: result.status,
      resendId: result.resendId,
      error: result.error,
    },
  });
  return result;
}

/** Which message is the receipt for this order. */
export function receiptTemplate(
  order: Pick<Order, "payment_method" | "origin">,
): OrderEmailTemplate {
  if (order.origin === "admin") return "E13";
  return order.payment_method === "paypal" || order.payment_method === "venmo" ? "E3" : "E1";
}

/**
 * The one sender of the receipt, and the owner of its status. Retried by the cron
 * and by the admin's button, so it reads the order fresh rather than trusting the
 * caller's copy.
 */
export async function sendReceipt(
  admin: Client,
  orderId: string,
  extra: OrderEmailExtra = {},
): Promise<EmailOutcome | null> {
  const order = await readOrder(admin, orderId);
  if (!order) return null;

  const template = receiptTemplate(order);
  // E13 carries the admin's note. A retry has what an earlier attempt recorded, or
  // what was saved with the order when no attempt got that far.
  let receiptExtra = extra;
  if (template === "E13" && !extra.note) {
    const { data: last } = await admin
      .from("order_events")
      .select("data")
      .eq("order_id", order.id)
      .eq("kind", "email_sent")
      .eq("data->>template", "E13")
      .not("data->extra->>note", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    let note = (last?.data as { extra?: OrderEmailExtra } | null)?.extra?.note;
    if (!note) {
      const { data: created } = await admin
        .from("order_events")
        .select("data")
        .eq("order_id", order.id)
        .eq("kind", "created")
        .limit(1)
        .maybeSingle();
      note = (created?.data as { note?: string } | null)?.note;
    }
    if (note) receiptExtra = { ...extra, note };
  }
  const result = await emailCustomer(admin, order, template, receiptExtra);
  const now = new Date().toISOString();
  const { error } = await admin
    .from("orders")
    .update({
      receipt_email_status: result.status,
      receipt_email_attempts: order.receipt_email_attempts + 1,
      receipt_email_sent_at: result.status === "sent" ? now : order.receipt_email_sent_at,
      receipt_email_error: result.error ? result.error.slice(0, 500) : null,
    })
    .eq("id", orderId);
  if (error) console.error("[orders] receipt status write failed", orderId, error.message);
  return result.status;
}

/** E14, after the receipt. */
export async function sendPerkCodeEmail(
  admin: Client,
  orderId: string,
  code: { code: string; expiresAt: string | null; reviewName: string },
): Promise<void> {
  const order = await readOrder(admin, orderId);
  if (!order) return;
  await emailCustomer(admin, order, "E14", {
    code: code.code,
    codeExpiresAt: code.expiresAt ?? undefined,
    reviewName: code.reviewName,
  });
}

/* -------------------------------------------------------------------------- */
/* Paid                                                                        */
/* -------------------------------------------------------------------------- */

export type MarkPaidArgs = {
  paidVia: PaidVia;
  reference?: string | null;
  paidAtIso?: string;
  paymentIntentId?: string | null;
  livemode?: boolean | null;
  /** The redacted Stripe event, for a card payment. */
  metadata?: Json;
  actor: EventActor;
  actorUserId?: string | null;
  title: string;
  via: string;
  /** Carried into E13 for an admin-created order. */
  receiptExtra?: OrderEmailExtra;
};

export type MarkPaidResult =
  | {
      won: true;
      followUp: () => Promise<void>;
      /** Stripe did not say whether the payment was already refunded. */
      refundUnread?: true;
    }
  | { won: false; error: string | null };

/**
 * A membership paid on Stripe's page after the account's card payments were turned
 * off: the page was open before that. The payment stands and the admin is told on
 * the order. Never throws, because the money is in.
 */
async function noteBlockedPayment(
  admin: Client,
  order: Pick<Order, "id"> & Partial<Pick<Order, "user_id" | "context">>,
): Promise<void> {
  const { user_id: userId, context } = order;
  // A renewal that was left on is meant to charge.
  if (!userId || context?.kind !== "membership" || context.renewal) return;
  try {
    if (!(await readCardBlock(admin, userId)).blocked) return;
    await insertEvent(admin, {
      orderId: order.id,
      kind: "note",
      actor: "system",
      visible: false,
      title: "Paid while card payments are off for this member",
      body: "The payment page was already open when a chargeback was lost. The payment was taken and the access given. Refund this order if you do not want to keep it.",
    });
  } catch (err) {
    console.error("[orders] card block not checked", order.id, err instanceof Error ? err.message : err);
  }
}

/**
 * The one path to paid: the RPC, then the `paid` event. `followUp` sends the
 * receipt and the admin notice, and the caller runs it inside `after()` so neither
 * Stripe nor a reader waits on an email.
 *
 * A first card payment may already have been refunded, so Stripe is asked before a
 * membership is given its access and renewal. A renewal asks for itself
 * (lib/membership/renewals.ts). A failed answer never undoes the payment.
 */
export async function markPaidIfWon(
  admin: Client,
  order: Pick<Order, "id"> & Partial<Pick<Order, "user_id" | "context">>,
  settings: CommerceSettings,
  args: MarkPaidArgs,
): Promise<MarkPaidResult> {
  const { data, error } = await admin.rpc("try_mark_order_paid", {
    p_order_id: order.id,
    p_paid_via: args.paidVia,
    p_reference: args.reference ?? undefined,
    p_paid_at: args.paidAtIso ?? new Date().toISOString(),
    p_payment_intent_id: args.paymentIntentId ?? undefined,
    p_livemode: args.livemode ?? undefined,
  });
  if (error) {
    console.error("[orders] paid transition failed", order.id, error.message);
    return { won: false, error: error.message };
  }
  if (!data) return { won: false, error: null };

  if (args.metadata !== undefined) {
    const { error: metaError } = await admin
      .from("orders")
      .update({ metadata: args.metadata })
      .eq("id", order.id);
    if (metaError) console.error("[orders] metadata write failed", order.id, metaError.message);
  }

  await insertEvent(admin, {
    orderId: order.id,
    kind: "paid",
    actor: args.actor,
    actorUserId: args.actorUserId ?? null,
    title: args.title,
    data: { via: args.via },
  });
  const byCard = args.paidVia === "stripe-webhook" || args.paidVia === "stripe-reconcile";
  if (byCard) await noteBlockedPayment(admin, order);

  let refund: EarlierRefund | null = null;
  let refundUnread = false;
  const isRenewal = order.context?.kind === "membership" && order.context.renewal;
  if (byCard && args.paymentIntentId && !isRenewal) {
    try {
      refund = await recordEarlierRefund(admin, await readOrderStrict(admin, order.id));
    } catch (err) {
      console.error("[orders] earlier refund not checked", order.id, err instanceof Error ? err.message : err);
      refundUnread = true;
    }
  }

  // The access is granted before this returns, so the page the buyer lands on
  // shows it. A failure here must not turn a won payment into an error.
  let membership: MembershipFulfillment | null = null;
  try {
    membership = await fulfillMembershipOrder(admin, order.id);
  } catch (err) {
    console.error("[orders] membership fulfillment failed", order.id, err);
  }

  return {
    won: true,
    ...(refundUnread ? { refundUnread: true as const } : {}),
    followUp: async () => {
      // All of it went back already, so only the refund is announced.
      if (refund?.full) return refund.email();
      await sendReceipt(admin, order.id, args.receiptExtra);
      // Only the call that made the code emails it, so the hourly repair never repeats it.
      if (membership?.perkCode?.created) await sendPerkCodeEmail(admin, order.id, membership.perkCode);
      await notifyOrderPaid(admin, order.id, settings);
      await refund?.email();
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Refunds                                                                     */
/* -------------------------------------------------------------------------- */

export type RefundFields = Pick<
  Order,
  "amount_cents" | "refunded_cents" | "payment_status" | "fulfillment_status"
>;

export type RefundDecision =
  | { apply: false }
  | {
      apply: true;
      deltaCents: number;
      totalCents: number;
      full: boolean;
      paymentStatus: PaymentStatus;
      fulfillmentStatus: FulfillmentStatus;
    };

/**
 * The one arithmetic. `requestedDeltaCents` is capped at what is left, and a
 * request that adds nothing is `apply: false`, which is what makes a redelivered
 * event, or the webhook arriving after the admin's button, a no-op.
 */
export function refundDecision(order: RefundFields, requestedDeltaCents: number): RefundDecision {
  if (order.payment_status !== "paid" && order.payment_status !== "refunded") {
    return { apply: false };
  }
  const left = order.amount_cents - order.refunded_cents;
  const deltaCents = Math.min(Math.floor(requestedDeltaCents), left);
  if (deltaCents <= 0) return { apply: false };

  const totalCents = order.refunded_cents + deltaCents;
  const full = totalCents >= order.amount_cents;
  return {
    apply: true,
    deltaCents,
    totalCents,
    full,
    paymentStatus: full ? "refunded" : order.payment_status,
    fulfillmentStatus:
      full && order.fulfillment_status !== "delivered" ? "cancelled" : order.fulfillment_status,
  };
}

/** The note a lost chargeback records, which also names the reason access ends. */
export const CHARGEBACK_NOTE = "Chargeback lost";

export type RecordRefundArgs = {
  deltaCents: number;
  note: string | null;
  refundedAtIso: string;
  actor: EventActor;
  actorUserId?: string | null;
  /** A lost chargeback is money gone, and stays between the admin and Stripe. */
  visibleToCustomer: boolean;
  /** The lost chargeback this money went to, which is counted once. */
  disputeId?: string | null;
};

/** Where the order's admin-only metadata lists the chargebacks already counted. */
const COUNTED_DISPUTES = "counted_disputes";

function countedDisputes(order: Pick<Order, "metadata">): string[] {
  const list = (order.metadata as Record<string, unknown> | null | undefined)?.[COUNTED_DISPUTES];
  return Array.isArray(list) ? list.filter((id): id is string => typeof id === "string") : [];
}

/**
 * Beside that list: the cents of `refunded_cents` that lost chargebacks added. Stripe's
 * refund totals leave them out. An order from before this was kept has none, read as zero.
 */
const CHARGEBACK_CENTS = "chargeback_cents";

function chargebackCents(order: Pick<Order, "metadata">): number {
  const cents = (order.metadata as Record<string, unknown> | null | undefined)?.[CHARGEBACK_CENTS];
  return typeof cents === "number" && cents > 0 ? cents : 0;
}

/** What Stripe's running total of refunds adds to the order. Zero or less is nothing new. */
export function newRefundCents(
  order: Pick<Order, "amount_cents" | "refunded_cents" | "metadata">,
  stripeRefundedCents: number,
): number {
  const total = Math.min(stripeRefundedCents + chargebackCents(order), order.amount_cents);
  return total - order.refunded_cents;
}

export type RecordRefundResult =
  | { applied: false; error: string | null; counted?: true }
  | { applied: true; deltaCents: number; totalCents: number; full: boolean };

/**
 * Apply one refund. The update is conditional on the total it read, so the webhook
 * and the button racing each other cannot both add to it.
 *
 * The refund is written before the access is taken back, so a run that died in
 * between left a refunded order with its access and its renewal still on. A repeat
 * of a full refund therefore records no money and takes the access back again.
 *
 * A lost chargeback adds its own amount and not a running total, so a repeat of a
 * partial one would add it twice. Its id is written by the same update as the money:
 * a repeat reads it, and two runs at once cannot both pass the check on the total.
 */
export async function recordRefund(
  admin: Client,
  order: Order,
  args: RecordRefundArgs,
): Promise<RecordRefundResult> {
  const counted = countedDisputes(order);
  const repeated = !!args.disputeId && counted.includes(args.disputeId);
  const decision = refundDecision(order, repeated ? 0 : args.deltaCents);
  if (!decision.apply) {
    if (order.payment_status === "refunded" && order.context?.kind === "membership") {
      await revokePeriodForOrder(
        admin,
        order.id,
        order.refund_note === CHARGEBACK_NOTE ? "dispute" : "refund",
        order.refunded_at ?? args.refundedAtIso,
      );
    }
    return { applied: false, error: null, ...(repeated ? { counted: true as const } : {}) };
  }

  const { data, error } = await admin
    .from("orders")
    .update({
      refunded_cents: decision.totalCents,
      refunded_at: args.refundedAtIso,
      refund_note: args.note ? args.note.slice(0, 500) : order.refund_note,
      payment_status: decision.paymentStatus,
      fulfillment_status: decision.fulfillmentStatus,
      ...(args.disputeId
        ? {
            metadata: {
              ...((order.metadata as Record<string, Json> | null | undefined) ?? {}),
              [COUNTED_DISPUTES]: [...counted, args.disputeId],
              // What was applied, which can be less than the chargeback itself.
              [CHARGEBACK_CENTS]: chargebackCents(order) + decision.deltaCents,
            },
          }
        : {}),
    })
    .eq("id", order.id)
    .eq("refunded_cents", order.refunded_cents)
    // The fulfillment write was computed from the read, so a delivery that landed
    // in between must not be overwritten with cancelled.
    .eq("fulfillment_status", order.fulfillment_status)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("[orders] refund write failed", order.id, error.message);
    return { applied: false, error: error.message };
  }
  // The total moved under us. Reported as an error so a webhook retries it.
  if (!data) return { applied: false, error: "The refund total changed. Try again." };

  await insertEvent(admin, {
    orderId: order.id,
    kind: "refunded",
    actor: args.actor,
    actorUserId: args.actorUserId ?? null,
    visible: args.visibleToCustomer,
    title: decision.full ? "Refunded" : "Partly refunded",
    body: `${formatMoney(decision.deltaCents)} refunded to the original payment method`,
    data: { deltaCents: decision.deltaCents, totalCents: decision.totalCents },
  });
  // Every full refund comes through here, the lost chargeback included, so this
  // function is the one place a refund takes a membership's access back.
  if (decision.full && order.context?.kind === "membership") {
    await revokePeriodForOrder(
      admin,
      order.id,
      args.note === CHARGEBACK_NOTE ? "dispute" : "refund",
      args.refundedAtIso,
    );
  }
  return {
    applied: true,
    deltaCents: decision.deltaCents,
    totalCents: decision.totalCents,
    full: decision.full,
  };
}

/* -------------------------------------------------------------------------- */
/* Small reads for the admin order page                                        */
/* -------------------------------------------------------------------------- */

export type CustomerHistory = { orderCount: number; openChargebacksElsewhere: number };

export async function loadCustomerHistory(
  admin: Client,
  userId: string | null,
  orderId: string,
): Promise<CustomerHistory | null> {
  if (!userId) return { orderCount: 0, openChargebacksElsewhere: 0 };
  const [orders, disputes] = await Promise.all([
    admin
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId),
    admin
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("dispute_status", "open")
      .neq("id", orderId),
  ]);
  const failure = orders.error ?? disputes.error;
  if (failure) {
    console.error("[orders] customer history read failed", orderId, failure.message);
    return null;
  }
  return { orderCount: orders.count ?? 0, openChargebacksElsewhere: disputes.count ?? 0 };
}
