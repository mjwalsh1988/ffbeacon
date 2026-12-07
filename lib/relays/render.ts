/**
 * The Discord card for a Relay, composed by code and never by a model.
 *
 * Takes the stored rows' fields and returns exactly what the Discord embed and
 * the retraction notice say. Pure and tested. There is no sentence generation
 * here and, by the owner's decision, there will not be: no "what it means"
 * line on a Relay. Rewriting is for Briefs only.
 *
 * The card, top to bottom:
 *
 *   kind      "Injury", "Transaction", "Coaching": the small line above the
 *             headline (the embed's author line), so a reader scanning the
 *             channel knows what sort of news it is before reading it.
 *   headline  The embed title.
 *   facts     ONLY the facts that add something the headline does not already
 *             say (lib/relays/facts.ts), one per line with the label in bold.
 *             A card whose headline says it all is the headline alone.
 *   trade     When the story is a trade and nothing has been folded into the
 *             card yet, each team's side is an inline field, so the two sides
 *             sit next to each other on a desktop and stack on a phone.
 *   updates   Each update folded into the card: "Update:" in bold, its
 *             headline, then its own useful facts.
 *   footer    Who reported it and when, in Eastern time.
 *
 * The purple bar down the left is the embed color, set by the worker.
 *
 * The card carries NO LINK of any kind: no permalink, no source URL, no
 * markdown link syntax. A Relay is our structured record of the report, so
 * there is never a URL in it to carry; the "via" line is the whole credit.
 */

import { formatEastern } from "@/lib/datetime";
import { isTradeSideLabel, usefulRelayFacts } from "./facts";
import { RELAY_KIND_LABELS, isRelayKind, type RelayFact } from "./types";

/** Discord's hard cap on message content. */
export const DISCORD_CONTENT_LIMIT = 2000;
/** Discord's cap on an embed description, with headroom. */
export const DISCORD_EMBED_DESCRIPTION_LIMIT = 4000;
/** Discord's cap on an embed title. */
const DISCORD_EMBED_TITLE_LIMIT = 256;
/** Discord's caps on one embed field. */
const DISCORD_FIELD_NAME_LIMIT = 256;
const DISCORD_FIELD_VALUE_LIMIT = 1024;

/** Normalize a handle to exactly one leading at sign. */
export function handleWithAt(handle: string): string {
  const trimmed = handle.trim().replace(/^@+/, "");
  return `@${trimmed || "source"}`;
}

/** Strip anything that would read as a link or a mention in Discord. */
function discordSafe(text: string): string {
  return (
    text
      // Markdown link syntax left behind by a model: keep the visible text.
      // Runs FIRST, or the URL rule below eats the closing paren.
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      // A URL of any scheme, and bare www hosts.
      .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, "")
      .replace(/\bwww\.\S+/gi, "")
      // Role, user and channel mentions, and the two broadcast tokens.
      .replace(/<[@#][!&]?\d+>/g, "")
      .replace(/@(everyone|here)\b/gi, "$1")
      .replace(/[ \t]{2,}/g, " ")
      .trim()
  );
}

/**
 * Safe text with Discord's markdown characters escaped, for a line this file
 * adds its own bold to. An asterisk in a post ("Jake Browning*") would
 * otherwise pair with ours and italicize half the card.
 */
function discordPlain(text: string): string {
  return discordSafe(text).replace(/([\\*_~`|])/g, "\\$1");
}

/** One Relay on a card. */
export interface CardRelayInput {
  headline: string;
  facts: RelayFact[];
  sourceHandle: string;
  /** The Relay's kind; names the card when this Relay leads it. */
  kind?: string | null;
  /** The post's own timestamp, ISO; dates the card when this Relay leads it. */
  sourcePostedAt?: string | null;
}

export interface CardEmbedField {
  name: string;
  value: string;
  inline: boolean;
}

export interface CombinedCardEmbed {
  /** "Injury", "Transaction": the line above the headline. Null when unknown. */
  kindLabel: string | null;
  title: string;
  /** Empty when the headline says everything there is to say. */
  description: string;
  /** The two sides of a trade, side by side. Empty for everything else. */
  fields: CardEmbedField[];
  footer: string;
  /**
   * How much had to be left off to fit: "full" is everything, "update-facts"
   * dropped the facts under each update (every headline kept), "lead-facts"
   * dropped the lead's facts as well. "overflow" means even the headlines did
   * not fit and the description was cut at a line; the caller logs it.
   */
  fit: "full" | "update-facts" | "lead-facts" | "overflow";
}

/** The useful facts of one Relay, cleaned for Discord. */
function cardFacts(relay: CardRelayInput): RelayFact[] {
  return usefulRelayFacts(relay.headline, relay.facts)
    .map((f) => ({ label: discordPlain(f.label), value: discordPlain(f.value) }))
    .filter((f) => f.label && f.value);
}

function factLine(fact: RelayFact): string {
  return `**${fact.label}:** ${fact.value}`;
}

/** "via @A", "via @A and @B", "via @A, @B and @C": each source once, in order. */
export function combinedViaLine(handles: string[]): string {
  const seen: string[] = [];
  for (const h of handles) {
    const at = handleWithAt(h);
    if (!seen.includes(at)) seen.push(at);
  }
  if (seen.length <= 1) return `via ${seen[0] ?? handleWithAt("")}`;
  if (seen.length === 2) return `via ${seen[0]} and ${seen[1]}`;
  return `via ${seen.slice(0, -1).join(", ")} and ${seen[seen.length - 1]}`;
}

/** The credit under the card: who, and when the story was first reported. */
function cardFooter(lead: CardRelayInput, updates: CardRelayInput[]): string {
  const via = combinedViaLine([lead.sourceHandle, ...updates.map((u) => u.sourceHandle)]);
  const posted = lead.sourcePostedAt ? new Date(lead.sourcePostedAt) : null;
  if (!posted || Number.isNaN(posted.getTime())) return via;
  const when = formatEastern(posted.toISOString());
  return updates.length > 0 ? `${via}. First reported ${when}` : `${via}, ${when}`;
}

/**
 * The embed for a Relay's Discord card: the story, and the updates folded into
 * it, oldest first. With no updates it is the single-story card.
 *
 * Nothing is dropped silently. When it does not fit, the facts under the
 * updates go first, then the lead's facts; every headline stays, so each
 * update is still named on the card, and the full text of every Relay is on
 * the site. The level reached is returned for the log. Updates are capped
 * upstream (MAX_CARD_UPDATES in lib/relays/threads.ts) so the headlines alone
 * always fit in practice.
 */
export function renderCombinedRelayEmbed(lead: CardRelayInput, updates: CardRelayInput[]): CombinedCardEmbed {
  // Escaped like every other line, so a headline reads the same as the title
  // of its own card and as an update on another. A cut that lands on an escape
  // drops the stray backslash.
  const title = discordPlain(lead.headline.trim()).slice(0, DISCORD_EMBED_TITLE_LIMIT).replace(/\\$/, "");
  const footer = cardFooter(lead, updates);
  const kindLabel = isRelayKind(lead.kind) ? RELAY_KIND_LABELS[lead.kind] : null;

  const leadFacts = cardFacts(lead);
  // Fields render BELOW the description, so a trade laid out as fields would
  // land under the updates and read as part of the last one. The side by side
  // layout is therefore for a card that is still the story alone.
  const tradeSides = updates.length === 0 ? leadFacts.filter((f) => isTradeSideLabel(f.label)) : [];
  const asFields = tradeSides.length >= 2;
  const fields: CardEmbedField[] = asFields
    ? tradeSides.map((f) => ({
        name: f.label.slice(0, DISCORD_FIELD_NAME_LIMIT),
        value: f.value.slice(0, DISCORD_FIELD_VALUE_LIMIT),
        inline: true,
      }))
    : [];
  const leadLines = (asFields ? leadFacts.filter((f) => !isTradeSideLabel(f.label)) : leadFacts).map(factLine);
  const updateBlocks = updates.map((u) => ({
    head: `**Update:** ${discordPlain(u.headline.trim())}`,
    lines: cardFacts(u).map(factLine),
  }));

  const build = (withLeadFacts: boolean, withUpdateFacts: boolean) => {
    const blocks: string[] = [];
    if (withLeadFacts && leadLines.length > 0) blocks.push(leadLines.join("\n"));
    for (const u of updateBlocks) {
      blocks.push((withUpdateFacts ? [u.head, ...u.lines] : [u.head]).join("\n"));
    }
    return blocks.join("\n\n");
  };

  const base = { kindLabel, title, footer };
  const full = build(true, true);
  if (full.length <= DISCORD_EMBED_DESCRIPTION_LIMIT) return { ...base, description: full, fields, fit: "full" };
  const noUpdateFacts = build(true, false);
  if (noUpdateFacts.length <= DISCORD_EMBED_DESCRIPTION_LIMIT) {
    return { ...base, description: noUpdateFacts, fields, fit: "update-facts" };
  }
  const headlinesOnly = build(false, false);
  if (headlinesOnly.length <= DISCORD_EMBED_DESCRIPTION_LIMIT) {
    return { ...base, description: headlinesOnly, fields: [], fit: "lead-facts" };
  }
  // Cut at a line boundary rather than mid-word.
  const cut = headlinesOnly.slice(0, DISCORD_EMBED_DESCRIPTION_LIMIT);
  const lastBreak = cut.lastIndexOf("\n");
  return {
    ...base,
    description: lastBreak > 0 ? cut.slice(0, lastBreak) : cut,
    fields: [],
    fit: "overflow",
  };
}

/** The text a retracted Relay's Discord card is edited to. */
export function renderRetractedDiscordText(input: {
  headline: string;
  sourceHandle: string;
}): string {
  return discordSafe(
    [
      "Retracted: the original report was removed by its author.",
      input.headline.trim(),
      `via ${handleWithAt(input.sourceHandle)}`,
    ].join("\n\n"),
  ).slice(0, DISCORD_CONTENT_LIMIT);
}
