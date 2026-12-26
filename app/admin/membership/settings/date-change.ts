/**
 * What moving the paywall date does to memberships already sold. A period's dates
 * are fixed when it is granted and nothing moves them afterward, so the admin is
 * told the count and the effect, and has to agree before a new date is saved.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { formatEasternLongDate as day } from "@/lib/datetime";
import type { DateChangeQuestion } from "./form-model";

type Client = SupabaseClient<Database>;

const CODES_KEEP_THEIR_END = "Review codes already sent keep their end date.";

/** Sold periods that are running or still to come. */
function soldPeriods(admin: Client, now: Date) {
  return admin
    .from("membership_periods")
    .select("id", { count: "exact", head: true })
    .eq("source", "order")
    .is("revoked_at", null)
    .gt("ends_at", now.toISOString());
}

async function counted(
  query: PromiseLike<{ count: number | null; error: { message: string } | null }>,
): Promise<number> {
  const { count, error } = await query;
  if (error || count === null) throw new Error(error?.message ?? "The count came back empty.");
  return count;
}

/** Throws when the count cannot be read: an unknown number is not zero. */
export const countSoldPeriods = (admin: Client, now: Date) => counted(soldPeriods(admin, now));

/** Shown beside the date before anything is changed. `sold` is null when it could not be read. */
export function soldPeriodsWarning(sold: number | null): string | undefined {
  if (sold === 0) return undefined;
  const count =
    sold === null
      ? "The number of memberships sold could not be read."
      : sold === 1
        ? "1 sold membership period is running or still to come."
        : `${sold} sold membership periods are running or still to come.`;
  return `${count} Moving this date does not move the dates of a membership already sold. Move it earlier, and members waiting for the old date are locked out until it comes, although they have paid. Move it later, and members use up paid days while everyone has the same features free. ${CODES_KEEP_THEIR_END} You are asked to confirm before a new date is saved.`;
}

/**
 * The question to ask before saving, or null when the move touches nobody.
 * `from` is the saved start, or null when it could not be read.
 */
export async function dateChangeQuestion(
  admin: Client,
  from: Date | null,
  to: Date,
  now: Date,
): Promise<DateChangeQuestion | null> {
  if (from && from.getTime() === to.getTime()) return null;
  // The paywall is up before and after, so nobody's access changes.
  if (from && from <= now && to <= now) return null;
  const sold = await countSoldPeriods(admin, now);
  if (sold === 0) return null;

  const lines = [
    sold === 1
      ? "1 sold membership period is running or still to come, and its dates will not move."
      : `${sold} sold membership periods are running or still to come, and their dates will not move.`,
  ];
  let touched = 0;
  if (!from) {
    lines.push("The saved paywall date could not be read, so this save may move it.");
  } else if (to < from) {
    const old = day(from.toISOString());
    touched = await counted(soldPeriods(admin, now).eq("starts_at", from.toISOString()));
    lines.push(
      touched === 0
        ? `None of them is waiting to start on ${old}, the old date.`
        : `${touched} of them ${touched === 1 ? "starts" : "start"} on ${old}, the old date. ${
            to <= now ? "From now" : `From ${day(to.toISOString())}`
          } until then the premium features are locked for ${
            touched === 1 ? "that member" : "those members"
          } too, although they have paid.`,
    );
  } else {
    const before = new Date(to.getTime() - 1).toISOString();
    touched = await counted(soldPeriods(admin, now).lte("starts_at", before));
    lines.push(
      `The premium features are free for everyone until ${day(to.toISOString())}. ${
        touched === 0
          ? "None of the sold periods starts before that."
          : `${touched} of them ${touched === 1 ? "starts" : "start"} before that, so paid days are used up while everyone has the same features free.`
      }`,
    );
  }
  if (touched > 0) lines.push("You can add time for a member on their member page.");
  lines.push(CODES_KEEP_THEIR_END);
  // A later start leaves those codes short of what the terms promise.
  if (!from || to > from) {
    lines.push(
      "The terms count a code from the new date when that is later, so give each unused code a later end under Orders, Coupons.",
    );
  }
  return {
    // A sale or a different date in the meantime makes this a new question.
    key: `${from?.toISOString() ?? "unknown"}>${to.toISOString()}:${sold}:${touched}`,
    title: `Move the paywall date to ${day(to.toISOString())}?`,
    body: lines.join(" "),
  };
}
