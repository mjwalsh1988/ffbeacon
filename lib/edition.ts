/**
 * The two editions of the Signal Sheet design: night (the default) and day.
 *
 * The reader's choice lives in one cookie and nowhere else. The server reads
 * it in app/layout.tsx and writes `data-edition` on the root element, so the
 * right edition is in the first painted frame with no flash. The switch
 * (components/edition/edition-switch.tsx) writes the cookie in the browser and
 * flips the same attribute. Night shows unless the reader chose day; the
 * device's light or dark setting is never read.
 *
 * Share images and emails are always the night edition, so nothing that
 * builds one reads this.
 */

export type Edition = "night" | "day";

export const DEFAULT_EDITION: Edition = "night";

export const EDITION_COOKIE = "ffb-edition";

/** One year. The choice is a preference, not a session. */
export const EDITION_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Anything that is not exactly "day" is night, a forged value included. */
export function parseEdition(value: string | null | undefined): Edition {
  return value === "day" ? "day" : DEFAULT_EDITION;
}

export function otherEdition(edition: Edition): Edition {
  return edition === "night" ? "day" : "night";
}

/** The page ground of each edition, for the browser's own chrome. */
export const EDITION_THEME_COLOR: Record<Edition, string> = {
  night: "rgb(18, 16, 25)",
  day: "rgb(237, 238, 233)",
};
