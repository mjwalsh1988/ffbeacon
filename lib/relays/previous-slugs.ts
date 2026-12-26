/**
 * The addresses a Relay used to have (migration 0424), so a link shared before
 * its slug changed still reaches it.
 *
 * Service-role only: the caller passes the admin client.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

type Admin = SupabaseClient<Database>;

const SLUG = /^[a-z0-9-]{1,120}$/;

const previousSlugs = (admin: Admin) =>
  // Untyped until the generated types include migration 0424.
  (admin as unknown as SupabaseClient).from("relay_previous_slugs");

/**
 * The current slug of the Relay that used to live at this address. Null when
 * no Relay did, or when the Relay is hidden and its page would be a 404.
 *
 * Throws when a read fails: "could not check" is not "no such report", and the
 * caller would otherwise answer a good link with a 404. Never returns the slug
 * it was given, which would be a redirect to itself. The result goes into a
 * redirect target, so its shape is checked as well.
 */
export async function findCurrentRelaySlug(admin: Admin, oldSlug: string): Promise<string | null> {
  if (!SLUG.test(oldSlug)) return null;
  const { data: previous, error } = await previousSlugs(admin)
    .select("relay_id")
    .eq("old_slug", oldSlug)
    .maybeSingle();
  if (error) throw new Error(`previous relay address could not be read: ${error.message}`);
  if (!previous) return null;
  const { data: relay, error: relayError } = await admin
    .from("relays")
    .select("slug, status")
    .eq("id", previous.relay_id as string)
    .maybeSingle();
  if (relayError) throw new Error(`relay behind a previous address could not be read: ${relayError.message}`);
  if (!relay || relay.status === "hidden" || relay.slug === oldSlug || !SLUG.test(relay.slug)) return null;
  return relay.slug;
}

/** Whether an address once belonged to a Relay. Null when that could not be read. */
export async function isPreviousRelaySlug(admin: Admin, slug: string): Promise<boolean | null> {
  const { data, error } = await previousSlugs(admin).select("relay_id").eq("old_slug", slug).maybeSingle();
  return error ? null : Boolean(data);
}

/**
 * Keep the address a Relay is about to leave. Call it BEFORE changing the slug,
 * and leave the slug alone when it returns an error.
 */
export async function recordPreviousRelaySlug(
  admin: Admin,
  relayId: string,
  oldSlug: string,
): Promise<{ error: string | null }> {
  const { error } = await previousSlugs(admin).upsert(
    { old_slug: oldSlug, relay_id: relayId },
    { onConflict: "old_slug" },
  );
  return { error: error?.message ?? null };
}
