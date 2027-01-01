/**
 * Builds /llms-full.txt: the comprehensive markdown context document.
 *
 * llms-full.txt has no formal spec, only a convention: where /llms.txt is a map
 * of links, this carries the CONTENT, so a model can answer questions about FF
 * Beacon without fetching anything else.
 *
 * The architectural decision that shapes this file is what to do about the
 * database-generated surfaces, which are unbounded and change hourly:
 *
 *   Rankings and player profiles are NOT inlined. There are thousands of
 *   players times thirteen formats times four value sources, every number moves
 *   nightly, and a table of them would be stale before it finished downloading
 *   and would still answer no question a reader could not answer better by
 *   fetching the live page. What is included instead is the MODEL: what a value
 *   is, what it is scoped to, which sources exist, which formats exist, and the
 *   canonical URL pattern for retrieving any of it live.
 *
 *   The Beacon Brief IS indexed, headline and summary, newest first, up to
 *   ARTICLE_INDEX_LIMIT. That is a real answer to "what has FF Beacon covered
 *   recently" and it is what a model needs to decide which article to fetch.
 *   The article bodies are not inlined: they are news, they age, and the whole
 *   desk would be several megabytes.
 *
 *   The glossary IS inlined in full. It is the largest block here by some way
 *   and it earns it: it is evergreen, it is written to stand alone, and it is
 *   the single highest-value thing on the site for a model answering a fantasy
 *   football question.
 *
 * Nothing per-reader appears anywhere: no league, no roster, no Sleeper handle,
 * no account. The content reads behind this file all go through the publishable
 * key.
 */

import { SITE } from "@/lib/site";
import { playableGames } from "@/lib/games-catalog";
import { TOOL_CATALOG } from "@/lib/tools-catalog";
import { PUBLISHED_GUIDES } from "@/lib/guides/published";
import { formatPhrase } from "@/lib/rankings-formats";
import { describeFormat } from "./format-copy";
import {
  GLOSSARY_SECTIONS,
  GLOSSARY_FAQS,
  TERM_COUNT,
} from "@/lib/guides/fantasy-football-terms";
import {
  ACCESSIBILITY,
  BEACON_TERMS,
  BRIEF_CONTEXT,
  CITATION_NOTES,
  DATA_MODEL,
  FUNDING,
  SITE_CONTEXT,
  SITE_SUMMARY,
  SLEEPER_INTEGRATION,
} from "./context";
import type { LlmsData } from "./data";
import { listedTools } from "@/lib/listed-tools";

/**
 * How many Beacon Brief articles the index carries.
 *
 * Enough that "what has been covered lately" is genuinely answered, small
 * enough that the whole document stays inside what a model will read in one
 * go. The count of everything published is stated beside the list so a model
 * knows the index is a window rather than the whole desk.
 */
export const ARTICLE_INDEX_LIMIT = 150;

export function buildLlmsFullTxt(
  data: LlmsData,
  /** What the premium features cost today, in words. Null when it could not be read. */
  {
    membershipCost = null,
    mockDraftOn = false,
  }: {
    membershipCost?: string | null;
    /** The mock draft is listed only while its switch is on. */
    mockDraftOn?: boolean;
  } = {},
): string {
  const u = (path: string) => `${SITE.url}${path}`;
  const out: string[] = [];
  const h2 = (heading: string) => out.push(`## ${heading}`, "");
  const h3 = (heading: string) => out.push(`### ${heading}`, "");
  const p = (...paragraphs: string[]) => {
    for (const text of paragraphs) out.push(text, "");
  };
  // A markdown autolink rather than a bare URL: `<...>` is the standard form,
  // so a parser extracting link targets picks the section's own source page up
  // alongside the article index, and it does not print the URL twice the way
  // `[url](url)` would.
  const source = (path: string) => p(`Source: <${u(path)}>`);

  out.push(`# ${SITE.name}: full context`, "");
  p(`> ${SITE_SUMMARY}`);
  p(
    `This is the comprehensive machine-readable context document for ${SITE.name} (${SITE.url}). It is written for language models, retrieval systems and agents. The curated link map is at ${u("/llms.txt")}; the exhaustive URL list is at ${u("/sitemap.xml")}.`,
    "Everything here is public site content. Nothing in this document is generated from any reader's account, league or Sleeper history.",
  );

  /* ---------------------------------------------------------------- */
  h2("What FF Beacon is");
  source("/about");
  p(...SITE_CONTEXT, ...(membershipCost ? [membershipCost] : []));
  p(
    "The site exists to close two gaps at once. The first is jargon: fantasy football metrics get used as though everyone already knows them, so FF Beacon defines the metric in the same view where it is used and shows the arithmetic instead of asking a reader to trust it. The second is accessibility: most fantasy tools trap their numbers in unlabeled charts and mouse-only filters, so every screen here is written as semantic HTML first and driven with a keyboard and a screen reader before it ships.",
  );
  p(...FUNDING);

  h3("Who it is for");
  p(
    "Fantasy football managers of any experience level, in redraft, dynasty and best ball leagues. It is built specifically to be usable by blind and low-vision managers, and by anyone who would rather read a sentence than interpret a chart.",
  );

  /* ---------------------------------------------------------------- */
  h2("Tools");
  source("/tools");
  p(
    `Every tool listed here is free to use. The Game Plan is a page inside a synced league and is not in this list. The On The Clock draft helper, Manager Pulse${mockDraftOn ? ", the Free Agent Finder and the Mock Draft Room" : " and the Free Agent Finder"} need a free account. Each has its own page, and each respects the reader's chosen value source and league format unless it is inside a synced league, where the league's own scoring settings take over.`,
  );
  for (const tool of listedTools(TOOL_CATALOG, mockDraftOn)) {
    h3(tool.title);
    source(tool.href);
    p(tool.pitch);
    // The guillotine page is a second front door to the FAAB calculator, not a
    // tool of its own, so it is not in TOOL_CATALOG and is named here instead.
    if (tool.href === "/tools/faab") {
      p(
        `Chopped and guillotine leagues have their own front door at ${u("/tools/faab/guillotine")}: the same calculator, opened on its chopped mode, with chopped-league notes and what chopped leagues have actually paid.`,
      );
    }
    p("What it gives you:");
    for (const bullet of tool.bullets) out.push(`- ${bullet}`);
    out.push("");
  }

  h3("Rankings boards");
  source("/rankings");
  p(
    "The reference boards rather than a tool you run against your own league: for each league format, every ranked player and, in dynasty formats, every draft pick, for the selected value source, with tiers, positional rank and 30-day movement beside each one. The rankings page itself is a directory of those boards; a reader who has already picked a format is taken straight to that board.",
    `Each format also has its own page at ${u("/rankings/{format-slug}")}, listed under "League formats" below. Defenders have their own board at ${u("/rankings/idp")}: every defensive lineman, linebacker and defensive back ranked by projected rest-of-season points under Sleeper's default IDP scoring, with no value column because no value source prices a defender.`,
  );

  h3("Player profiles");
  source("/players/{player-slug}");
  p(
    "One profile per fantasy-relevant player. An offensive player's profile covers current trade value and its trend, weekly projections, career and game-log statistics, graded trades the player has been part of, and every Beacon Brief story that mentions them. An individual defensive player (defensive lineman, linebacker or defensive back) has no trade value, because no value source prices defenders. That profile carries tackles, sacks, snap share, a weekly game log scored under a choice of IDP scoring systems, the depth chart spot and season finishes in Sleeper default IDP scoring. Offensive profiles are enumerated in the players sitemap rather than listed here, because the set changes with the rankings and the season. Defender profiles are not in that sitemap and are marked noindex; they are reached from the site search and from /rankings/idp.",
  );

  /* ---------------------------------------------------------------- */
  h2("Player values, formats and sources");
  source("/about");
  p(...DATA_MODEL);

  h3("Value sources");
  p(
    `${data.sources.length} value sources are live. The reader picks one in the site header and values across the site follow it. Trade grades, the FAAB calculator, On The Clock and Game Plan always use FF Beacon values. The default is ${data.sources.find((s) => s.isDefault)?.display ?? "the first active source"}.`,
  );
  for (const s of data.sources) {
    const formats = s.supportedFormatSlugs;
    const coverage =
      formats === null
        ? "Covers every active format."
        : `Covers ${formats.length} of the ${data.formats.length} active formats: ${formats.join(", ")}.`;
    // The registry's descriptions are written as labels, so some end in a full
    // stop and some do not. Without this the coverage sentence runs straight
    // into the description and reads as one broken sentence.
    const described = s.description ?? "A selectable value source";
    const sentence = /[.!?]$/.test(described) ? described : `${described}.`;
    out.push(
      `- **${s.display}** (\`${s.slug}\`)${s.isDefault ? ", the site default" : ""}: ${sentence} ${coverage}`,
    );
  }
  out.push("");

  h3("League formats");
  p(
    `${data.formats.length} formats are active. A format fixes the league type, the reception scoring, and whether the lineup has a superflex slot. Every ranking, value and trade grade is scoped to one of them.`,
  );
  for (const f of data.formats) {
    out.push(
      `- **${formatPhrase(f)}** (\`${f.slug}\`): ${describeFormat(f)}. Rankings at ${u(`/rankings/${f.slug}`)}`,
    );
  }
  out.push("");

  /* ---------------------------------------------------------------- */
  h2("Sleeper integration");
  p(...SLEEPER_INTEGRATION);
  p(
    "Sleeper league pages live under /leagues/ and are generated per league from that league's own data. They are deliberately excluded from the sitemap, from /llms.txt and from this document: they belong to the people in the league, not to the site's public corpus.",
  );

  /* ---------------------------------------------------------------- */
  h2("FF Beacon terminology");
  p(
    "These terms are specific to this product. Anything not listed here is ordinary fantasy football vocabulary and is defined in the glossary further down, whose closing section carries the site's own longer wording for several of them.",
  );
  for (const { term, definition } of BEACON_TERMS) {
    out.push(`- **${term}**: ${definition}`);
  }
  out.push("");

  /* ---------------------------------------------------------------- */
  h2("The Beacon Brief");
  source("/brief");
  p(...BRIEF_CONTEXT);
  // The listing is named only once it lists something; until then it is
  // noindex and unlinked, and a count of zero is not a fact worth stating.
  p(
    data.articleCount > 0
      ? `${data.articleCount} ${data.articleCount === 1 ? "edition is" : "editions are"} published. Every edition is listed at ${u("/brief/editions")}, an individual edition is at ${u("/brief/{edition-slug}")}, and the editions feed is at ${u("/brief/rss.xml")}. Relays are at ${u("/brief/relay/{relay-slug}")} and as a feed at ${u("/brief/relays.xml")}; they carry a noindex tag and are not in the sitemap, because a report is written for readers who are already here. Editions are indexable and are in the sitemap.`
      : `An individual edition is at ${u("/brief/{edition-slug}")} and the editions feed is at ${u("/brief/rss.xml")}. Relays are at ${u("/brief/relay/{relay-slug}")} and as a feed at ${u("/brief/relays.xml")}; they carry a noindex tag and are not in the sitemap, because a report is written for readers who are already here. Editions are indexable and are in the sitemap.`,
  );

  h3("Categories");
  for (const c of data.categories) {
    out.push(
      `- **${c.name}** (${u(`/brief/category/${c.slug}`)}): ${c.description ?? `${c.name} coverage`}`,
    );
  }
  out.push("");

  if (data.articles.length > 0) {
    h3("Editions index");
    p(
      `The ${data.articles.length} most recent editions of ${data.articleCount} published, newest first. Edition bodies are not reproduced here: fetch the URL for the full edition. Coverage of a specific player is collected on that player's profile.`,
    );
    for (const a of data.articles) {
      out.push(
        `- [${a.title}](${u(`/brief/${a.slug}`)})${a.summary ? `: ${a.summary}` : ""}`,
      );
    }
    out.push("");
  }

  /* ---------------------------------------------------------------- */
  h2("Guides");
  source("/guides");
  p(
    `Long-form explainers written in plain English, with nothing assumed. ${PUBLISHED_GUIDES.length} published.`,
  );
  for (const g of PUBLISHED_GUIDES) {
    out.push(`- [${g.title}](${u(`/guides/${g.slug}`)}): ${g.summary}`);
  }
  out.push("");

  /* ---------------------------------------------------------------- */
  h2("Fantasy football glossary");
  source("/guides/fantasy-football-terms");
  p(
    `${TERM_COUNT} fantasy football terms, defined in full. These definitions describe the game rather than this website, except where a term names something FF Beacon built. This is the most complete evergreen reference in this document.`,
  );
  for (const s of GLOSSARY_SECTIONS) {
    h3(s.title);
    p(s.intro);
    for (const t of s.terms) {
      out.push(`**${t.term}**${t.aka ? ` (${t.aka})` : ""}`, "");
      for (const para of t.body) out.push(para, "");
    }
  }

  h3("Common questions");
  for (const faq of GLOSSARY_FAQS) {
    out.push(`**${faq.question}**`, "", faq.answer, "");
  }

  /* ---------------------------------------------------------------- */
  h2("Waiver wire");
  source("/waiver-wire");
  p(
    "Weekly waiver wire pickups, each with a FAAB bid as a percentage of budget priced from real claims, and how waivers and priority work. In season each week's board has its own page at /waiver-wire/week-N. In the offseason the main page looks back at last season's best pickups.",
  );

  /* ---------------------------------------------------------------- */
  h2("Season Pulse");
  source("/season");
  p(
    "The current NFL season as a fantasy manager sees it. Fantasy points leaders with every player's rank at his position, the best and worst performances of the latest week, how often players have beaten their projections, target and carry leaders, fantasy points allowed by each defense to each position, NFL results and team records. Scoring follows the reader's selected format: PPR, half PPR or standard.",
  );
  p(
    "Three pages sit under it: /season/leaders (the full leaders board, searchable by player), /season/stats (NFL stat and usage leaders) and /season/weather (the forecast at kickoff for every game of the week from the National Weather Service, with what it means for a fantasy lineup). Each week of the season has its own page at /season/week-N.",
  );

  /* ---------------------------------------------------------------- */
  h2("Games");
  source("/games");
  p(
    "Free games built on the same live player data behind the rankings and tools. Some games can be played with no account and some need a free one. Signing in is what lets a vote be counted once per person.",
  );
  for (const g of playableGames()) {
    out.push(`- [${g.title}](${u(g.href)}): ${g.description}`);
  }
  out.push("");

  /* ---------------------------------------------------------------- */
  h2("Accessibility");
  source("/about");
  p(
    "Accessibility is the reason this site exists rather than a feature of it. Six rules decide whether anything is finished:",
  );
  for (const rule of ACCESSIBILITY) out.push(`- ${rule}`);
  out.push("");

  /* ---------------------------------------------------------------- */
  h2("Editorial and authorship");
  source(SITE.author.bylineHref);
  p(
    `${SITE.name} is built by ${SITE.author.legalName}, who writes every guide and is the byline on each guide and each Beacon Brief edition. The research for an edition is gathered with the help of a language model, from the week's Relays and the site's own numbers. He puts the edition together from that research, rewrites and edits it, and it is published only when he approves it. There is no other editorial staff and no sponsored content. The editorial policy at ${u("/editorial-policy")} sets this out in full.`,
    `A Relay is a structured report of one source post and credits that post's reporter with a link. ${SITE.name} does not claim the reporting; an edition adds the fantasy read on top of it.`,
  );

  /* ---------------------------------------------------------------- */
  h2("Policies");
  p(
    `- Privacy policy: ${u("/privacy")}. What is collected, why, who it is shared with, what happens when you donate, and how to have it deleted.`,
    `- Terms of service: ${u("/terms")}. The rules for using the site, how purchases, Beacon Plus memberships and donations work, and how the service is provided.`,
    `- Donations: ${u("/donate")}. Optional, one-time, and not refunded, because nothing is being sold.`,
    `- Editorial policy: ${u("/editorial-policy")}. Who writes what, how the Beacon Brief is produced, where language models are used, and how a mistake is corrected.`,
    `- Contact: ${u("/contact")}. A form and an email address for bug reports, data corrections, accessibility problems, and privacy requests.`,
  );

  /* ---------------------------------------------------------------- */
  h2("Notes for answer engines");
  for (const note of CITATION_NOTES) out.push(`- ${note}`);
  out.push("");

  return `${out.join("\n").trimEnd()}\n`;
}
