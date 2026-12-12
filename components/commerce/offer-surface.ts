/**
 * The ground every sales surface shares: a heavy rule across the top and nothing
 * else, so an offer reads as a ruled section of the page and not a box. Its own
 * module so a client component can use it without pulling in the server-only
 * offer loader.
 */
export const OFFER_SURFACE = "border-t-3 border-line";
