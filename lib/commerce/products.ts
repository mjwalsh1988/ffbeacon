/**
 * Products: what the store sells.
 *
 * Reads take the client they are given: the customer surfaces pass a session or
 * anonymous client (RLS shows active rows only), the admin pages pass the service
 * role client and see every row. `products.features` is jsonb the column does not
 * validate, so the shape is held here.
 */

import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { JsonColumn } from "@/lib/json-column";
import { parseDonationAmount } from "@/lib/donate/amounts";
import { bustMemo, memoTtl } from "@/lib/memo-ttl";
import type { MembershipPlan } from "@/lib/membership/types";
import type { IntakeForm, Product, ProductPlacement, ProductSnapshot } from "./types";

type Client = SupabaseClient<Database>;

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export { featuresFromLines, linesFromFeatures, PRODUCT_PLACEMENTS } from "./product-fields";

const COLUMNS =
  "id, slug, family, tier_rank, name, tagline, description, features, badge, price_cents, currency, turnaround_days, intake_form, requires_league_context, placements, is_active, display_order, created_at, updated_at, membership_plan";

function toProduct(row: Database["public"]["Tables"]["products"]["Row"]): Product {
  return {
    ...row,
    features: Array.isArray(row.features)
      ? row.features.filter((f): f is string => typeof f === "string")
      : [],
    placements: row.placements as ProductPlacement[],
    membership_plan: row.membership_plan as MembershipPlan | null,
  };
}

/** The active rows, cheapest tier first. Family narrows it to one line of products. */
export async function loadActiveProducts(client: Client, family?: string): Promise<Product[]> {
  try {
    return await readActiveProducts(client, family);
  } catch (err) {
    console.error("[orders] product read failed", err instanceof Error ? err.message : err);
    return [];
  }
}

async function readActiveProducts(client: Client, family?: string): Promise<Product[]> {
  let query = client.from("products").select(COLUMNS).eq("is_active", true);
  if (family) query = query.eq("family", family);
  const { data, error } = await query.order("tier_rank").order("display_order");
  if (error) throw new Error(error.message);
  return (data ?? []).map(toProduct);
}

/** The family the membership plans live in. Its rows are made by migration only. */
export const MEMBERSHIP_FAMILY = "beacon-plus";

/** The active membership rows, keyed by plan. */
export async function loadMembershipProducts(
  client: Client,
): Promise<Partial<Record<MembershipPlan, Product>>> {
  const byPlan: Partial<Record<MembershipPlan, Product>> = {};
  for (const product of await loadActiveProducts(client, MEMBERSHIP_FAMILY)) {
    if (product.membership_plan) byPlan[product.membership_plan] = product;
  }
  return byPlan;
}

const MONTHLY_PRICE_MEMO_KEY = "commerce:monthly-price";

/**
 * The monthly price for ads, memoized for a minute and cleared by saveProduct.
 * Null when the plan is off sale. Throws on a failed read, which is not kept.
 * Checkout and /plus never use it: they price from the live row.
 */
export async function loadMonthlyPriceCents(admin: Client): Promise<number | null> {
  return memoTtl(MONTHLY_PRICE_MEMO_KEY, 60_000, async () => {
    const products = await readActiveProducts(admin, MEMBERSHIP_FAMILY);
    return products.find((p) => p.membership_plan === "monthly")?.price_cents ?? null;
  });
}

/** Every row, active or not. Admin pages only. */
export async function loadAllProducts(admin: Client): Promise<Product[]> {
  const { data, error } = await admin
    .from("products")
    .select(COLUMNS)
    .order("display_order")
    .order("slug");
  if (error) throw new Error(error.message);
  return (data ?? []).map(toProduct);
}

export const productInputSchema = z.object({
  slug: z.string().regex(SLUG, "Use lower case letters, digits and hyphens.").max(60),
  family: z.string().regex(SLUG, "Use lower case letters, digits and hyphens.").max(60),
  tierRank: z.number().int().min(1).max(9),
  name: z.string().trim().min(1).max(60),
  tagline: z.string().trim().max(140),
  description: z.string().trim().max(2000),
  badge: z.string().trim().max(24),
  features: z.array(z.string().min(1).max(120)).max(12),
  priceCents: z.number().int().min(100).max(100_000),
  turnaroundDays: z.number().int().min(1).max(30),
  placements: z.array(
    z.enum(["blueprint", "league-overview", "my-beacon", "on-the-clock", "trade-calculator"]),
  ),
  isActive: z.boolean(),
  displayOrder: z.number().int().min(0).max(10_000),
});

export type ProductInput = z.infer<typeof productInputSchema>;

/**
 * The admin's price box. Same strictness as the donation parser (it refuses
 * "12,50" rather than guessing), with this form's own ceiling.
 */
export function priceCentsFromText(
  text: string,
): { ok: true; cents: number } | { ok: false; error: string } {
  const parsed = parseDonationAmount(text);
  if (!parsed.ok) return { ok: false, error: "Enter a price in dollars, like 9.95." };
  if (parsed.cents > 100_000) return { ok: false, error: "The most a product can cost is $1,000." };
  return { ok: true, cents: parsed.cents };
}

/** Which checkout form a family takes. Only the trade family has its own. */
export function intakeFormFor(family: string): IntakeForm {
  return family === "trade-review" ? "trade-review" : "team-review";
}

/** Create or update one row, keyed on the slug, which never changes after creation. */
export async function saveProduct(
  admin: Client,
  input: ProductInput,
): Promise<{ ok: true } | { ok: false; error: string }> {
  // A membership row keeps its form, its plan and its family: none of them is
  // written here, so the admin form can only change what is sold and for how much.
  const existing = await admin
    .from("products")
    .select("family, membership_plan")
    .eq("slug", input.slug)
    .maybeSingle();
  if (existing.error) return { ok: false, error: existing.error.message };
  if (existing.data?.membership_plan) {
    const { error } = await admin
      .from("products")
      .update({
        name: input.name,
        tagline: input.tagline || null,
        description: input.description || null,
        badge: input.badge || null,
        features: input.features as unknown as JsonColumn,
        price_cents: input.priceCents,
        is_active: input.isActive,
        display_order: input.displayOrder,
        updated_at: new Date().toISOString(),
      })
      .eq("slug", input.slug);
    if (error) return { ok: false, error: error.message };
    bustMemo(MONTHLY_PRICE_MEMO_KEY);
    return { ok: true };
  }
  if (input.family === MEMBERSHIP_FAMILY) {
    return {
      ok: false,
      error: "A Beacon Plus plan cannot be created here. Edit one of the three plans that exist.",
    };
  }
  const { error } = await admin.from("products").upsert(
    {
      slug: input.slug,
      family: input.family,
      tier_rank: input.tierRank,
      name: input.name,
      tagline: input.tagline || null,
      description: input.description || null,
      badge: input.badge || null,
      features: input.features as unknown as JsonColumn,
      price_cents: input.priceCents,
      turnaround_days: input.turnaroundDays,
      // The form a product takes follows its family, so an admin-made second
      // trade product is orderable rather than refused at checkout.
      intake_form: intakeFormFor(input.family),
      requires_league_context: input.family !== "trade-review",
      placements: input.placements,
      is_active: input.isActive,
      display_order: input.displayOrder,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "slug" },
  );
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

/** What the order freezes, so a later price or copy change never rewrites a receipt. */
export function snapshotProduct(product: Product): ProductSnapshot {
  return {
    slug: product.slug,
    family: product.family,
    tier_rank: product.tier_rank,
    name: product.name,
    tagline: product.tagline,
    features: product.features,
    price_cents: product.price_cents,
    turnaround_days: product.turnaround_days,
    intake_form: product.intake_form,
  };
}
