/**
 * Words and class names the two account tables share.
 *
 * THE TABLES STACK ON A PHONE
 *   From the md breakpoint up each is an ordinary table. Below it every row is
 *   a card and every cell is a line with its column name in front, so nothing
 *   is hidden and nothing scrolls sideways. Changing an element's display
 *   drops its table semantics in some browsers, so every part also carries its
 *   ARIA table role, and a screen reader gets the same table at any width. The
 *   header row is kept for it below md and only moved out of sight.
 */

export const TABLE_CLASS = "block w-full border-collapse text-sm md:table";
export const HEAD_CLASS =
  "sr-only md:not-sr-only md:table-header-group md:border-b-3 md:border-line md:text-xs md:uppercase md:tracking-wide md:text-ink-subtle";
export const HEAD_CELL_CLASS = "px-3 py-2 text-left font-semibold";
export const BODY_CLASS = "block md:table-row-group";
export const ROW_CLASS =
  "block border-t border-line px-3 py-3 first:border-t-0 md:table-row md:px-0 md:py-0 md:first:border-t";
export const CELL_CLASS = "block py-1 align-top text-ink md:table-cell md:px-3 md:py-3";
/** The column name shown in front of a cell below md. Hidden from screen
 * readers, which already announce the column header for the cell. */
export const CELL_LABEL_CLASS =
  "block text-xs font-semibold uppercase tracking-wide text-ink-subtle md:hidden";

/** A sign-up or sign-in method in words. */
export function methodLabel(method: string | null | undefined): string {
  switch (method) {
    case "password":
      return "Password";
    case "magic_link":
      return "Email link";
    case "google":
      return "Google";
    case "discord":
      return "Discord";
    default:
      return "Not known";
  }
}

export function countLabel(n: number, one: string, many: string): string {
  return n === 1 ? `1 ${one}` : `${n} ${many}`;
}
