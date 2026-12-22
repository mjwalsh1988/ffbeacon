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
