"use server";

/**
 * Every write the bookmark bar makes, and the one read the mobile sheet makes.
 *
 * SECURITY SHAPE, and it is the same on all seven:
 *   1. Re-derive the caller from the request-scoped session client. Nothing is
 *      ever trusted from an argument, and there is no user id in any signature.
 *   2. Validate the payload. A path goes through `normalizeBookmarkPath`, which
 *      is a security boundary rather than a tidying step (see lib/bookmarks/
 *      path.ts): the value ends up in an `href`, so a protocol-relative or
 *      off-origin one must not reach the database.
 *   3. Scope the write by id AND rely on the owner-only RLS policies
 *      (`user_bookmarks_*_own`, migration 0279) as the backstop. A guessed id
 *      matches nothing, and the reply is the same "could not find" a genuinely
 *      missing row gets, so the actions are not an existence oracle either.
 *
 * EVERY ACTION RETURNS THE WHOLE LIST. The client applies what came back. The
 * one exception is a list that could not be read after a good write (null),
 * where the client makes the change it already knows. That is what keeps the bar, the mobile
 * sheet and the manage page from ever showing three different orders for the
 * same account, and it is why a move is one round trip rather than two.
 *
 * NO REVALIDATION CALL, deliberately. The bookmark state is read in the root
 * layout, which renders once per full page load, and every surface that shows
 * bookmarks subscribes to the client store these results feed. Busting the
 * layout would throw away every route's cache to refresh a row of shortcuts.
 *
 * NO RATE LIMIT, deliberately, and this is the considered position rather than
 * an omission. Every action needs a real session, every write is scoped to the
 * caller's own rows, and the row count is capped by a database trigger, so the
 * worst an account can do to itself is spend its own requests. That matches how
 * this codebase treats user-owned CRUD (app/my-beacon/rankings/actions.ts has
 * no limiter either); `lib/rate-limit-claim.ts` is reserved for expensive or
 * unauthenticated surfaces. Revisit if a bookmark write ever grows a Sleeper
 * call or a model run behind it.
 */

import { suspendedRefusal } from "@/lib/account-tracking/reader-access";
import { createClient } from "@/lib/supabase/server";
import { SITE } from "@/lib/site";
import { readBookmarksStrict } from "@/lib/bookmarks/load";
import {
  normalizeBookmarkLabel,
  normalizeBookmarkPath,
} from "@/lib/bookmarks/path";
import {
  MAX_BOOKMARKS,
  type Bookmark,
  type BookmarkResult,
} from "@/lib/bookmarks/types";

const TABLE = "user_bookmarks";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The origins a pasted absolute URL may carry on the manage page's add form. */
const SITE_ORIGINS = [SITE.url];

type Caller = {
  supabase: Awaited<ReturnType<typeof createClient>>;
  userId: string;
};

type Refused = Extract<BookmarkResult, { ok: false }>;

/** The caller, or the refusal to hand straight back. */
async function requireCaller(): Promise<Caller | Refused> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return SIGNED_OUT;
  const blocked = await suspendedRefusal();
  if (blocked) return { ok: false, error: blocked };
  return { supabase, userId: user.id };
}

const SIGNED_OUT: Refused = {
  ok: false,
  error: "You need to be signed in to use bookmarks.",
};

/**
 * The caller's list plus their bar preference, in the shape every action
 * returns. Either one is null when it could not be read.
 */
async function currentState(
  caller: Caller,
): Promise<Extract<BookmarkResult, { ok: true }>> {
  const [bookmarks, barEnabled] = await Promise.all([
    readBookmarksStrict(),
    barPreference(caller),
  ]);
  return { ok: true, bookmarks, barEnabled };
}

/**
 * The caller's bookmarks. This is the one READ here, and it exists for the
 * mobile sheet: on a phone the server does no bookmark query at all
 * (lib/bookmarks/load.ts), so the list is fetched once, on the first open.
 */
export async function listBookmarks(): Promise<BookmarkResult> {
  const caller = await requireCaller();
  if ("ok" in caller) return caller;
  const state = await currentState(caller);
  if (state.bookmarks === null) {
    return {
      ok: false,
      error: "Your bookmarks could not be loaded. Please try again.",
    };
  }
  return state;
}

/**
 * Save a page.
 *
 * A page that is ALREADY saved is left exactly as it is, and comes back with
 * `created: false`. It is not an update, and specifically not an update of the
 * label: the save button derives its label from the breadcrumb, so overwriting
 * on conflict would silently revert a bookmark the reader had renamed and then
 * announce it as "Saved". That mattered most on a phone, where the button does
 * not yet know whether the page is saved when the reader first presses it.
 *
 * A new bookmark lands at the END of the list, which is where a reader who just
 * pressed save expects to find it.
 */
export async function addBookmark(
  rawPath: unknown,
  rawLabel: unknown,
): Promise<BookmarkResult> {
  const caller = await requireCaller();
  if ("ok" in caller) return caller;

  const path = normalizeBookmarkPath(rawPath, SITE_ORIGINS);
  if (!path) {
    return { ok: false, error: "That is not a page on FF Beacon." };
  }
  const label = normalizeBookmarkLabel(rawLabel);
  if (!label) {
    return { ok: false, error: "Give this bookmark a name." };
  }

  // A list that could not be read cannot answer "already saved?", "is there
  // room?" or "what position?", so nothing is written.
  const existing = await readBookmarksStrict();
  if (existing === null) {
    return { ok: false, error: "Could not save that bookmark. Please try again." };
  }
  if (existing.some((bookmark) => bookmark.path === path)) {
    return {
      ok: true,
      bookmarks: existing,
      barEnabled: await barPreference(caller),
      created: false,
    };
  }

  if (existing.length >= MAX_BOOKMARKS) {
    return {
      ok: false,
      error: `You can keep ${MAX_BOOKMARKS} bookmarks. Remove one to make room.`,
    };
  }

  // One past the highest position rather than `existing.length`, so a value
  // freed by an earlier delete cannot be handed out twice.
  const nextPosition =
    existing.reduce((max, bookmark) => Math.max(max, bookmark.sortOrder), -1) + 1;

  // `ignoreDuplicates` so the read-then-write above cannot turn a double press
  // into an error. On conflict the existing row is left alone, which is the
  // same answer the early return gives.
  const { error } = await caller.supabase.from(TABLE).upsert(
    {
      user_id: caller.userId,
      path,
      label,
      sort_order: nextPosition,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,path", ignoreDuplicates: true },
  );
  if (error) {
    // The cap trigger (migration 0280) speaks here when two adds race past the
    // check above. Its message is a Postgres exception, so it is replaced with
    // the one the reader was going to get anyway.
    if (/bookmark limit/i.test(error.message)) {
      return {
        ok: false,
        error: `You can keep ${MAX_BOOKMARKS} bookmarks. Remove one to make room.`,
      };
    }
    return { ok: false, error: "Could not save that bookmark. Please try again." };
  }

  return { ...(await currentState(caller)), created: true };
}

/** Change a bookmark's name. The page it points at never changes. */
export async function renameBookmark(
  bookmarkId: unknown,
  rawLabel: unknown,
): Promise<BookmarkResult> {
  const caller = await requireCaller();
  if ("ok" in caller) return caller;
  if (typeof bookmarkId !== "string" || !UUID_RE.test(bookmarkId)) {
    return { ok: false, error: "Could not find that bookmark." };
  }
  const label = normalizeBookmarkLabel(rawLabel);
  if (!label) return { ok: false, error: "Give this bookmark a name." };

  const { data, error } = await caller.supabase
    .from(TABLE)
    .update({ label, updated_at: new Date().toISOString() })
    .eq("id", bookmarkId)
    // Redundant with RLS by design. If a policy is ever loosened, the write is
    // still scoped to the caller by the query itself.
    .eq("user_id", caller.userId)
    .select("id");
  if (error) {
    return { ok: false, error: "Could not rename that bookmark. Please try again." };
  }
  if (!data || data.length === 0) {
    return { ok: false, error: "Could not find that bookmark." };
  }

  return currentState(caller);
}

/**
 * Remove a bookmark, then close the gap it left so the remaining positions stay
 * dense. A failed reindex is reported rather than swallowed: the positions
 * would still READ correctly (the tie breaks on created_at), but the caller
 * would have been told a write succeeded that half happened.
 */
export async function deleteBookmark(bookmarkId: unknown): Promise<BookmarkResult> {
  const caller = await requireCaller();
  if ("ok" in caller) return caller;
  if (typeof bookmarkId !== "string" || !UUID_RE.test(bookmarkId)) {
    return { ok: false, error: "Could not find that bookmark." };
  }

  const { data, error } = await caller.supabase
    .from(TABLE)
    .delete()
    .eq("id", bookmarkId)
    .eq("user_id", caller.userId)
    .select("id");
  if (error) {
    return { ok: false, error: "Could not remove that bookmark. Please try again." };
  }
  if (!data || data.length === 0) {
    return { ok: false, error: "Could not find that bookmark." };
  }

  // A list that cannot be read here leaves a gap in the positions, which reads
  // in the same order. The bookmark is gone either way.
  const remaining = await readBookmarksStrict();
  const failed = remaining !== null && (await reindex(caller, remaining));
  if (failed) {
    // The bookmark IS gone, so this is not a failed delete. Saying so would
    // send the reader back to press it again on a row that no longer exists.
    return {
      ok: false,
      error: "Removed, but the order could not be tidied up. Reload to see it.",
    };
  }
  return currentState(caller);
}

/**
 * Move a bookmark one place along the list.
 *
 * "earlier" is left on the desktop bar and up in the mobile sheet; "later" is
 * right and down. One verb pair for both, because it is one list read two ways,
 * and a direction named after a screen edge would be wrong on the other one.
 */
export async function moveBookmark(
  bookmarkId: unknown,
  direction: unknown,
): Promise<BookmarkResult> {
  const caller = await requireCaller();
  if ("ok" in caller) return caller;
  if (typeof bookmarkId !== "string" || !UUID_RE.test(bookmarkId)) {
    return { ok: false, error: "Could not find that bookmark." };
  }
  if (direction !== "earlier" && direction !== "later") {
    return { ok: false, error: "That is not a direction." };
  }

  const bookmarks = await readBookmarksStrict();
  if (bookmarks === null) {
    return { ok: false, error: "Could not reorder your bookmarks. Please try again." };
  }
  const index = bookmarks.findIndex((b) => b.id === bookmarkId);
  if (index < 0) return { ok: false, error: "Could not find that bookmark." };

  const swapWith = direction === "earlier" ? index - 1 : index + 1;
  // Already at the end it is being pushed towards. Not an error: a reader
  // holding a key down should stop, not be told off.
  if (swapWith < 0 || swapWith >= bookmarks.length) {
    return { ok: true, bookmarks, barEnabled: await barPreference(caller) };
  }

  const reordered = [...bookmarks];
  [reordered[index], reordered[swapWith]] = [reordered[swapWith], reordered[index]];

  const failed = await reindex(caller, reordered);
  if (failed) {
    return { ok: false, error: "Could not reorder your bookmarks. Please try again." };
  }
  return currentState(caller);
}

/** Show or hide the bar. Follows the reader to every device, unlike whether
 * the bar is minimized, which is per-device and lives in local storage. */
export async function setBookmarkBarEnabled(
  enabled: unknown,
): Promise<BookmarkResult> {
  const caller = await requireCaller();
  if ("ok" in caller) return caller;
  if (typeof enabled !== "boolean") {
    return { ok: false, error: "Could not read that setting." };
  }

  // Upsert rather than update: a reader who has never saved a preference has no
  // row yet, and the first thing they change should not silently do nothing.
  const { error } = await caller.supabase.from("user_preferences").upsert(
    {
      user_id: caller.userId,
      bookmarks_bar_enabled: enabled,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" },
  );
  if (error) {
    return { ok: false, error: "Could not save that setting. Please try again." };
  }

  // The preference is what was just written, so it is not read back.
  return { ok: true, bookmarks: await readBookmarksStrict(), barEnabled: enabled };
}

/** The reader's bar preference, or null when it could not be read. */
async function barPreference(caller: Caller): Promise<boolean | null> {
  const { data, error } = await caller.supabase
    .from("user_preferences")
    .select("bookmarks_bar_enabled")
    .eq("user_id", caller.userId)
    .maybeSingle();
  if (error) return null;
  return data?.bookmarks_bar_enabled ?? true;
}

/** How many position updates run at once. */
const REINDEX_BATCH = 8;

/**
 * Write positions 0..n-1 over the given order.
 *
 * Plain updates, never an upsert: the 40 bookmark limit is a BEFORE INSERT
 * trigger (migration 0280), and Postgres runs it for an upsert even when the
 * row only ends up updated, so a full list could not be reordered. They go a
 * few at a time, because removing the first of forty rewrites thirty-nine
 * positions. Returns true when a write failed, so the caller can say so rather
 * than report a reorder that did not happen.
 */
async function reindex(caller: Caller, ordered: Bookmark[]): Promise<boolean> {
  const changed = ordered
    .map((bookmark, position) => ({ bookmark, position }))
    .filter(({ bookmark, position }) => bookmark.sortOrder !== position);

  const nowIso = new Date().toISOString();
  for (let i = 0; i < changed.length; i += REINDEX_BATCH) {
    const results = await Promise.all(
      changed.slice(i, i + REINDEX_BATCH).map(({ bookmark, position }) =>
        caller.supabase
          .from(TABLE)
          .update({ sort_order: position, updated_at: nowIso })
          .eq("id", bookmark.id)
          .eq("user_id", caller.userId),
      ),
    );
    if (results.some((result) => result.error)) return true;
  }
  return false;
}
