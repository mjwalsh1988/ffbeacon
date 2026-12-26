/**
 * Does this post name this NFL team?
 *
 * The team half of ./player-grounding.ts, and for the same reason. A post that
 * quoted Mike Vrabel and named no team came back with the Tennessee Titans,
 * the club he used to coach. The team was real, so it was linked, and its own
 * link then allowed "Titans" in the headline.
 *
 * A team is named when the post, its quoted text or its retweeted text has any
 * of these:
 *
 *   nickname      Capitalized: "Titans", "#Titans", "@Titans", or its short
 *                 form ("Bucs"). Also one man's former club, "former Cowboy
 *                 Von Miller". Never when another city stands in front of it:
 *                 "Pittsburgh Panthers" is a college, not Carolina.
 *   city          Capitalized, and home to one team only: "New York" names
 *                 neither the Giants nor the Jets.
 *   abbreviation  In a matchup, where the grounding check reads one as a team:
 *                 "at TB", "vs. MIN", "#BUFvsMIN".
 *   handle        One that spells the full name: "@buffalobills".
 *
 * The matcher (./match.ts) has a second way to allow a team, which is not about
 * the post's words: the current team of a player the post names.
 *
 * Pure. No I/O.
 */

import {
  CITY_NICKNAMES,
  TEAM_SHORT_NAMES,
  matchupTeamWords,
  postHandles,
  straighten,
} from "@/lib/relays/grounding";
import type { PostText } from "./player-grounding";

/** City words reporters use alone, beside the full city names. */
const SHORT_CITIES = ["tampa", "vegas", "philly"];

/** "Tennessee Titans" as its city and its nickname. */
function splitTeam(name: string): { city: string; nickname: string } {
  const words = name.trim().split(/\s+/);
  return { nickname: words[words.length - 1], city: words.slice(0, -1).join(" ") };
}

/** Each standalone use of a phrase, capitalized as given or in capitals, with the text on both sides. */
function uses(text: string, phrase: string): Array<{ before: string; after: string }> {
  const out: Array<{ before: string; after: string }> = [];
  for (const form of new Set([phrase, phrase.toUpperCase()])) {
    for (const m of text.matchAll(new RegExp(`(?<![A-Za-z0-9])${form.replace(/ /g, "\\s+")}(?![A-Za-z0-9])`, "g"))) {
      out.push({ before: text.slice(0, m.index), after: text.slice(m.index + m[0].length) });
    }
  }
  return out;
}

/** True when the word right before a nickname is the city of a different club. */
function followsAnotherCity(before: string, nickname: string): boolean {
  const city = before.match(/([A-Za-z]+)\s+$/)?.[1].toLowerCase();
  const allowed = city && Object.hasOwn(CITY_NICKNAMES, city) ? CITY_NICKNAMES[city] : null;
  return allowed !== null && !allowed.includes(nickname.toLowerCase());
}

/**
 * True when the post itself names the team. `teams` is every team, to tell a
 * city with one club from a city with two. `playerNames` are the players
 * linked to the post: "Parker Washington" does not name Washington, and after
 * him neither does "Washington" alone.
 */
export function postNamesTeam(
  post: PostText,
  team: { name: string },
  teams: ReadonlyArray<{ name: string }>,
  playerNames: readonly string[] = [],
): boolean {
  const { city, nickname } = splitTeam(team.name);
  if (!nickname) return false;
  let text = straighten([post.text, post.quotedText ?? "", post.retweetedText ?? ""].join("\n")).replace(
    /https?:\/\/\S+/gi,
    " ",
  );
  // A separator stays behind, so the words on each side do not become a pair.
  for (const name of playerNames) if (name) text = text.split(straighten(name)).join(" | ");

  const shorts = TEAM_SHORT_NAMES.filter(([, full]) => full === nickname.toLowerCase()).map(([short]) => short);
  for (const word of [nickname, ...shorts]) {
    if (uses(text, word).some((u) => !followsAnotherCity(u.before, word))) return true;
  }
  if (nickname.endsWith("s") && uses(text, nickname.slice(0, -1)).some((u) => /\b(?:former|ex)[\s-]+$/i.test(u.before))) {
    return true;
  }

  if (city) {
    const shared = teams.filter((t) => splitTeam(t.name).city === city).length > 1;
    const cities = SHORT_CITIES.filter((c) => CITY_NICKNAMES[c].includes(nickname.toLowerCase())).map(
      (c) => c[0].toUpperCase() + c.slice(1),
    );
    const isSurname = playerNames.some((n) => n.replace(/\s+(?:Jr|Sr|I{2,3}|IV|V)\.?$/, "").endsWith(` ${city}`));
    if (!shared && !isSurname) cities.push(city);
    // "Arizona State" and "University of Houston" are colleges.
    const isCollege = (u: { before: string; after: string }) =>
      /\bUniversity of\s+$/i.test(u.before) || /^\s+(?:State|Tech|University)\b/i.test(u.after);
    if (cities.some((c) => uses(text, c).some((u) => !isCollege(u)))) return true;
  }

  if (matchupTeamWords(text).has(nickname.toLowerCase())) return true;
  return postHandles(text).has(team.name.toLowerCase().replace(/[^a-z0-9]/g, ""));
}
