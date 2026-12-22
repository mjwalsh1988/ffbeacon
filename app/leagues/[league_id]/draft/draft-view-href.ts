import { DEFAULT_ROOM_VIEW, type ViewId } from "@/app/tools/on-the-clock/room-views";

/**
 * The address of one draft room view. The default view carries no `view`
 * parameter, and every other parameter is kept.
 */
export function draftViewHref(pathname: string, search: string, view: ViewId): string {
  const params = new URLSearchParams(search);
  if (view === DEFAULT_ROOM_VIEW) params.delete("view");
  else params.set("view", view);
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

/**
 * The address to push for a view, or null when the reader is already on it, so
 * choosing the open view adds no history entry. `search` is as
 * `window.location.search` gives it.
 */
export function draftViewPush(pathname: string, search: string, view: ViewId): string | null {
  const href = draftViewHref(pathname, search, view);
  return href === `${pathname}${search}` ? null : href;
}
