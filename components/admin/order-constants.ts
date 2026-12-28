/**
 * Class names and the heading id shared by the admin order and member pages.
 *
 * A plain file on purpose, with no "use client". A server page that takes one
 * of these from a client file gets a reference to that file and not the text:
 * the class is lost, and the element waits for JavaScript before it hydrates.
 */

export const ADMIN_BUTTON =
  "ss-btn ss-btn-outline ss-btn-sm";

export const ADMIN_PRIMARY =
  "inline-flex min-h-11 items-center justify-center bg-violet px-4 py-2 text-sm font-bold text-on-violet transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-60";

export const ADMIN_DANGER =
  "ss-btn ss-btn-flare ss-btn-sm";

export const ADMIN_FIELD =
  "ss-field mt-1 w-full";

export const ADMIN_LABEL = "block text-xs font-semibold text-ink-subtle";

/** The h1 of the admin order and member pages. */
export const ORDER_HEADING_ID = "order-heading";
