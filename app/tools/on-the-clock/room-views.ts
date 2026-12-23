/**
 * The eight views of the draft room: their ids, labels and order.
 *
 * Plain data with no React and no icons, so a server component can read it as
 * well as the room. The icons and hints stay in on-the-clock-client.tsx, which
 * takes its ids and labels from here so there is one list.
 */

export const ROOM_VIEWS = [
  { id: "pick", label: "Who to pick" },
  { id: "drafted", label: "Board" },
  { id: "rosters", label: "Rosters" },
  { id: "pulse", label: "Draft Pulse" },
  { id: "history", label: "Trades" },
  { id: "trade", label: "Trade Builder" },
  { id: "rankings", label: "Awards" },
  { id: "grades", label: "Grades" },
] as const;

export type ViewId = (typeof ROOM_VIEWS)[number]["id"];

export const DEFAULT_ROOM_VIEW: ViewId = "pick";

/**
 * A view's name inside a league page, whose own jobs already include links with
 * the tool page's names for the two trade views.
 */
export function embeddedViewLabel(id: ViewId): string {
  if (id === "history") return "Draft trades";
  if (id === "trade") return "Draft trade builder";
  return ROOM_VIEWS.find((view) => view.id === id)!.label;
}

/** The first view's name inside a league page once the draft is over. */
export const RESULTS_VIEW_LABEL = "Draft results";

/** The view a raw value names, or the default view for anything unknown. */
export function parseRoomView(value: string | null | undefined): ViewId {
  return ROOM_VIEWS.find((view) => view.id === value)?.id ?? DEFAULT_ROOM_VIEW;
}
