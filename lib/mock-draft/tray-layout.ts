/**
 * Where the draft tray stands on the Board view (design spec 4, 1.1).
 *
 * Owns the member's two saved choices, the check of a choice that came from a browser, and
 * the one answer to what the tray looks like for a choice and a screen. Pure and safe in
 * the browser. The choices are saved per account in user_preferences.
 */

export const TRAY_DOCKS = ["side", "bottom"] as const;
export type TrayDock = (typeof TRAY_DOCKS)[number];

export interface TrayLayout {
  dock: TrayDock;
  /** The wide side tray. Kept while the tray is at the bottom. */
  wide: boolean;
}

export const DEFAULT_TRAY_LAYOUT: TrayLayout = { dock: "side", wide: false };

export function isTrayDock(value: unknown): value is TrayDock {
  return TRAY_DOCKS.some((dock) => dock === value);
}

/** One of the looks below. Each is one object, so a memoized tray sees no change in it. */
export interface TrayState {
  place: "side" | "bottom" | "phone";
  /** The wide side tray. */
  wide: boolean;
  /** Rows are a table. Otherwise each is a card. */
  table: boolean;
  /** The side tray of a smaller desktop, and the phone: a card has two lines of facts. */
  narrow: boolean;
  /** "To bottom" and "To side" are drawn. */
  canMove: boolean;
  /** "Wider" and "Narrower" are drawn. */
  canWiden: boolean;
  /** The list and the queue show at once, side by side. */
  queueBeside: boolean;
}

const look = (place: TrayState["place"], on: Partial<TrayState> = {}): TrayState =>
  Object.freeze({
    place,
    wide: false,
    table: false,
    narrow: false,
    canMove: false,
    canWiden: false,
    queueBeside: false,
    ...on,
  });

const PHONE = look("phone", { narrow: true });
const TABLET = look("bottom", { table: true });
const BOTTOM = look("bottom", { table: true, canMove: true });
const BOTTOM_LARGE = look("bottom", { table: true, canMove: true, queueBeside: true });
const SIDE_NARROW = look("side", { narrow: true, canMove: true });
const SIDE = look("side", { canMove: true, canWiden: true });
const SIDE_WIDE = look("side", { wide: true, table: true, canMove: true, canWiden: true });

/**
 * How wide the tray beside the board is, as CSS that is a part of the room's width. The board
 * keeps its round column and three teams, 472 px, and the 24 px gap. Null when it is not beside
 * the board. The grid classes in board-view.tsx say the same, and its test holds them together.
 */
export function sideTrayWidth(state: TrayState): string | null {
  if (state.place !== "side") return null;
  return state.wide ? "min(760px, calc(100% - 496px))" : state.narrow ? "400px" : "500px";
}

export const TRAY_TABLET = 768;
export const TRAY_DESKTOP = 1024;
export const TRAY_LARGE = 1280;
/** Shorter than this, nothing on the Board view is sticky. */
export const TRAY_MIN_HEIGHT = 480;

export function trayState(layout: TrayLayout, screen: { width: number; height: number }): TrayState {
  if (screen.width < TRAY_TABLET || screen.height < TRAY_MIN_HEIGHT) return PHONE;
  if (screen.width < TRAY_DESKTOP) return TABLET;
  const large = screen.width >= TRAY_LARGE;
  if (layout.dock === "bottom") return large ? BOTTOM_LARGE : BOTTOM;
  if (!large) return SIDE_NARROW;
  return layout.wide ? SIDE_WIDE : SIDE;
}
