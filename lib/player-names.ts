/**
 * lib/player-names.ts
 *
 * The short forms of a player's name. A generational suffix ("Jr.", "III") is
 * not what a reader calls anybody, so every template that names a player again
 * by surname goes through here rather than taking the last word.
 *
 * Pure with no imports: client components and the OG image code use it.
 */

const NAME_SUFFIX = /[\s,]+(jr|sr|ii|iii|iv|v)\.?$/i;

/** "Harold Fannin" from "Harold Fannin Jr."; a lone word is returned as is. */
export function withoutNameSuffix(full: string): string {
  const name = full.trim();
  return name.replace(NAME_SUFFIX, "") || name;
}

/** "Fannin" from "Harold Fannin Jr.", "Patriots" from "New England Patriots". */
export function playerSurname(full: string): string {
  const parts = withoutNameSuffix(full).split(/\s+/);
  return parts[parts.length - 1] || full;
}

/** Surnames for two players, or both full names when the surnames match. */
export function pairShortNames(a: string, b: string): [string, string] {
  const x = playerSurname(a);
  const y = playerSurname(b);
  return x.toLowerCase() === y.toLowerCase() ? [a, b] : [x, y];
}
