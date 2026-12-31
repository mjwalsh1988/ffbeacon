import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Database, Layers } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import {
  resolveSourceForFormat,
  getAvailableSourcesStrict,
  getActiveFormatsStrict,
  describeSource,
  reconcileFormatWithSource,
} from "@/lib/source";
import { RankingsTable, type RankingsRow } from "@/components/rankings-table";
import { ScrollToRankings } from "@/app/rankings/scroll-to-rankings";
import { POSITIONS, SITE } from "@/lib/site";
import { MemberHeroCtaSlot } from "@/components/member-hero-cta-slot";
import { DiscordCtaSlot } from "@/components/discord-cta-slot";
import { PageBody } from "@/components/app-shell/page-body";
import {
  PageMasthead,
  type MastheadChip,
  type MastheadStat,
} from "@/components/app-shell/page-masthead";
import { formatEasternShortDate } from "@/lib/datetime";
import {
  loadFreshestRankingsGeneratedAt,
  loadRankingsBoardCached,
  RANKINGS_OVERALL_ROW_CAP,
} from "@/lib/rankings-board";
import { isBestBall } from "@/lib/rankings-formats";
import { ALL_TERMS } from "@/lib/guides/fantasy-football-terms";
import {
  boardPulse,
  enrichBoardRows,
  topMovers,
} from "@/lib/rankings/insights";
import { BoardPulsePanel } from "@/components/rankings/board-pulse-panel";
import { MarketMovers } from "@/components/rankings/market-movers";
import { buildRankingsFaq } from "@/lib/rankings/faq";
import { RegularValuesNote } from "@/components/rankings/regular-values-note";
import { FaqAccordion } from "@/components/faq-accordion";
import { itemListJsonLd, serializeJsonLd } from "@/lib/json-ld";

/** How many ranked players the ItemList block carries. */
const ITEM_LIST_CAP = 100;

/**
 * The rankings board, rendered by every /rankings/[format] page. Until 2026-09-11 the
 * /rankings hub rendered it too; the hub is now a format directory (plan finding D04),
 * so the notes below about "the hub" describe how it used to call this.
 *
 * Extracted so the two routes can differ in exactly the way that matters for search
 * (headline, title, meta description, canonical) while rendering byte-identical data,
 * filters, and banners. Previously the single /rankings page deliberately held one
 * stable h1 across every `?format=` combination, which meant the twelve formats were
 * twelve URLs Google could only read as near-duplicates of each other. Format now
 * lives in the path with its own copy; source stays a query param that canonicalizes
 * away, because a data source is a reader preference rather than something anyone
 * searches for.
 *
 * The caller decides the format. The hub resolves it through the usual preference
 * chain (URL, then DB, then cookie, then default); a format page takes it from the
 * path. Source is resolved by the caller too, so the header's source dropdown keeps
 * working identically on both.
 */

export interface RankingsViewProps {
  /** The format to render. Already decided by the caller. */
  formatSlug: string;
  /**
   * The reader's requested source, from the resolver chain. Null when no preference
   * resolves, in which case the source helpers fall back to the registry default.
   */
  requestedSourceSlug: string | null;
  /** Active position filter, or null for all positions. */
  position: string | null;
  /** Path the position filter links hang off ("/rankings" or "/rankings/{slug}"). */
  basePath: string;
  /** True when any filter param is present, so the page scrolls to the board. */
  hasActiveFilter: boolean;
  /** Area label above the title. Defaults to "Rankings". */
  eyebrow?: string;
  /** The board's name. Rendered as the page's h1 by PageMasthead. */
  title: string;
  intro: string;
  /** Optional "browse every format" grid, rendered by the hub only. */
  footerSlot?: ReactNode;
}

export async function RankingsView({
  formatSlug: requestedFormatSlug,
  requestedSourceSlug,
  position,
  basePath,
  hasActiveFilter,
  eyebrow = "Rankings",
  title,
  intro,
  footerSlot,
}: RankingsViewProps) {
  const supabase = await createClient();

  const [registry, allFormats] = await Promise.all([
    // Strict: an empty list here would tell the reader a real board does not
    // exist, or has no ranking data.
    getAvailableSourcesStrict(supabase),
    getActiveFormatsStrict(supabase),
  ]);

  // Reconcile (source, format): if the active source doesn't support this format,
  // fall through to a sensible substitute and surface a banner. Not persisted; it is
  // a read-time correction so the reader gets coherent data without losing saved
  // preferences elsewhere.
  const reconciled = reconcileFormatWithSource(
    registry,
    allFormats,
    requestedSourceSlug,
    requestedFormatSlug,
  );
  const formatSlug = reconciled.formatSlug;

  const format = allFormats.find((f) => f.slug === formatSlug);

  if (!format) {
    return (
      <main id="main">
        <PageBody>
          <PageMasthead
            eyebrow="Rankings"
            title="Rankings"
            description="Format not found."
          />
        </PageBody>
      </main>
    );
  }

  const rankingsResolution = resolveSourceForFormat(
    registry,
    "rankings",
    format.slug,
    requestedSourceSlug,
  );
  const valueHistoryResolution = resolveSourceForFormat(
    registry,
    "player_value_history",
    format.slug,
    requestedSourceSlug,
  );

  // THE BOARD READ, CACHED (SEO-T978).
  //
  // /rankings/[format] is force-dynamic (the page reads cookies for source
  // preference and Discord membership), so every request used to re-run
  // the full rankings + trends + value-history waterfall below. The freshest
  // rankings.generated_at is read first, cheaply (one row, the index migration
  // 0273 added), and folded into the cache key along with the resolved format
  // and sources: lib/rankings-board.ts has the full reasoning. Nothing
  // user-scoped crosses into the cached function; it reads through the
  // cookie-less anon client and takes only these already-resolved values.
  const freshestGeneratedAt = await loadFreshestRankingsGeneratedAt(supabase);
  const board = await loadRankingsBoardCached({
    formatConfigId: format.id,
    rankingsSource: rankingsResolution.source,
    valueHistorySource: valueHistoryResolution.source,
    generatedAt: freshestGeneratedAt,
  });

  const tableCadence = registry.find(
    (s) => s.slug === valueHistoryResolution.source,
  )?.update_cadence as "daily" | "weekly" | undefined;

  // TIERS ARE COMPUTED ON THE WHOLE BOARD, BEFORE THE POSITION FILTER.
  //
  // A tier is a group inside one position, so filtering first would produce
  // the same answer for a position the reader filtered to and a wrong one for
  // nobody. The reason to do it up here anyway is that it keeps the tier a
  // player carries IDENTICAL between the overall board and a filtered one: a
  // reader who clicks RB must not watch every tier number change under them.
  // enrichBoardRows also replaces the useless `rankings.tier` column (a
  // percentile sixth of the board, tier 1 running from rank 1 to rank 102)
  // with the real thing. See lib/rankings/tiers.ts.
  const enriched = enrichBoardRows(board.rows);

  // Position filtering happens here, in memory, against the cached full board,
  // rather than as a query param on the cached read: the cache is keyed by
  // format and source only, so one cache entry serves every position filter.
  const filtered = position
    ? enriched.filter((r) => r.position === position)
    : enriched.slice(0, RANKINGS_OVERALL_ROW_CAP);
  // True when the all-positions view leaves ranked players out, which the
  // page then has to say. A position view is never cut.
  const capped = !position && enriched.length > RANKINGS_OVERALL_ROW_CAP;

  // FIELD BY FIELD, NOT A SPREAD. RankingsTable is a client component, so
  // every property on every one of up to 500 rows is serialized into the
  // flight payload. A spread would ship the three 7-day fields the Market
  // movers panel needs on the SERVER to the browser as well, for every row,
  // where nothing reads them.
  const rows: RankingsRow[] = filtered.map((r) => ({
    overall_rank: r.overall_rank,
    position_rank: r.position_rank,
    tier: r.tier,
    tierSize: r.tierSize,
    startsTier: r.startsTier,
    gapToNext: r.gapToNext,
    gapToNextPct: r.gapToNextPct,
    opensNextTier: r.opensNextTier,
    slug: r.slug,
    sleeper_id: r.sleeper_id,
    name: r.name,
    position: r.position,
    team: r.team,
    status: r.status,
    value: r.value,
    change_30d_pct: r.change_30d_pct,
    trend_30d: r.trend_30d,
    rank_change_30d: r.rank_change_30d,
    show_trend_30d: r.show_trend_30d,
    high_30d: r.high_30d,
    low_30d: r.low_30d,
    cadence: tableCadence,
  }));

  // The panels read the FILTERED rows, so a reader looking at running backs
  // gets the running backs who moved rather than the board's. Derived from
  // the rows already in hand; no query of their own.
  const pulse = boardPulse(filtered);
  const weekMovers = topMovers(filtered, { window: "7d" });
  const monthMovers = topMovers(filtered, { window: "30d" });

  // Which glossary entries this format's own settings touch (SEO-T974).
  const glossaryLinks = glossaryLinksForFormat(format);

  const positionHref = (pos?: string) =>
    pos ? `${basePath}?position=${pos}` : basePath;

  // The source label always comes from source_registry.display_name via
  // describeSource, never the raw slug.
  //
  // It names the VALUE source, not the rankings source. resolveSourceForFormat
  // runs once per table, so `rankings` and `player_value_history` can fall
  // through to different sources for the same format. The chip reads "Values
  // via X" and the "Updated" stat beside it is the freshest value snapshot, so
  // both have to describe the same table or the pair contradicts itself.
  const sourceLabel = valueHistoryResolution.source
    ? describeSource(registry, valueHistoryResolution.source)
    : "Not available";

  // Freshest snapshot for this (format, source). Read inside the cached board
  // loader: one row, ordered by captured_at descending.
  const lastCapturedAt = board.lastCapturedAt;

  const chips: MastheadChip[] = [
    // The source chip says what it is ("Values via ..."); the format chip is
    // just a name, so it says which kind of name it is.
    { label: `Format: ${format.display_name}`, icon: Layers, tone: "cyan" },
    { label: `Values via ${sourceLabel}`, icon: Database, tone: "purple" },
  ];

  // A failed read has no count: zero would say the board is empty.
  const stats: MastheadStat[] = board.failed
    ? []
    : [
        {
          label: "Players ranked",
          value: (position ? rows.length : enriched.length).toLocaleString("en-US"),
          accent: "cyan",
        },
      ];
  if (lastCapturedAt) {
    stats.push({
      label: "Updated",
      value: formatEasternShortDate(lastCapturedAt),
      accent: "purple",
    });
  }

  // THE QUESTIONS UNDER THE BOARD, AND THE STRUCTURED DATA, FROM ONE ARRAY.
  //
  // buildRankingsFaq answers out of the rows on this screen, so the prose and
  // the table cannot disagree, and the FAQPage block below is built from the
  // same array rather than a parallel copy: the structured data can never
  // claim an answer the page does not show. Same rule the tool pages follow
  // (app/tools/trade-calculator/page.tsx).
  const faqItems = board.failed ? [] : buildRankingsFaq({
    format,
    rows: filtered,
    pulse,
    position,
    sourceSlug: valueHistoryResolution.source,
    sourceLabel,
    cadence: tableCadence,
    topValue: enriched[0]?.value ?? null,
    cappedTotal: capped ? enriched.length : null,
  });
  const faqJsonLd =
    faqItems.length > 0
      ? {
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: faqItems.map((item) => ({
            "@type": "Question",
            name: item.question,
            acceptedAnswer: { "@type": "Answer", text: item.answer },
          })),
        }
      : null;

  // ItemList for the ranked order itself. A ranked list is the one thing
  // schema.org has a type for that this page is literally made of, and the
  // board had no page-level structured data at all. Capped at ITEM_LIST_CAP:
  // the whole 500 would add a large block of markup to every response for
  // rows nobody's search result is going to surface.
  const rankingsJsonLd =
    rows.length > 0
      ? itemListJsonLd(
          rows.slice(0, ITEM_LIST_CAP).map((row, i) => ({
            position: i + 1,
            url: `${SITE.url}/players/${row.slug}`,
            name: row.name,
          })),
        )
      : null;

  return (
    <main id="main">
      {rankingsJsonLd && (
        <script
          type="application/ld+json"
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(rankingsJsonLd) }}
        />
      )}
      {faqJsonLd && (
        <script
          type="application/ld+json"
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd) }}
        />
      )}
      <PageBody>
        {reconciled.fallback && (
          <p
            role="status"
            aria-live="polite"
            className="mb-4 border-l-2 border-line py-1 pl-3 text-base leading-relaxed text-ink-muted"
          >
            <span className="font-bold text-ink">
              Switched to {reconciled.fallback.toName}
            </span>{" "}
            because {reconciled.fallback.sourceName} doesn{"'"}t provide values
            for {reconciled.fallback.fromName}.
          </p>
        )}
        {rankingsResolution.fellBack && rankingsResolution.source && (
          <p
            role="status"
            className="mb-4 border-l-2 border-line py-1 pl-3 text-base leading-relaxed text-ink-muted"
          >
            <span className="font-bold text-ink">Heads up:</span> No{" "}
            {describeSource(registry, rankingsResolution.requested)} data
            available for {format.display_name}. Showing{" "}
            {describeSource(registry, rankingsResolution.source)} data instead.
          </p>
        )}

        {/* The title, its tags and the two summary figures, then the board at
            once. The intro, the how-to-read notes and the format hint sit
            below the table. */}
        <PageMasthead
          eyebrow={eyebrow}
          title={title}
          chips={chips}
          stats={stats}
          actions={
            <>
              {/* Short labels on purpose: the pair stays on one row at phone
                  width. */}
              {/* Confirmed Discord members skip the invite: this button scrolls
                  to the board and the bottom section points at the tools. */}
              <MemberHeroCtaSlot
                size="lg"
                memberMode="scroll"
                memberScrollTargetId="rankings-board"
                memberLabel="View rankings"
                memberIcon="arrow-down"
                joinLabel="Join Discord"
              />
              <Link href="/tools" className="ss-btn ss-btn-outline">
                Free tools
                <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
              </Link>
            </>
          }
        />

        <section
          id="rankings-board"
          aria-labelledby="rankings-board-heading"
          className="mt-8 scroll-mt-4"
        >
          {hasActiveFilter && (
            <ScrollToRankings
              key={`${formatSlug}-${position ?? "all"}-${rankingsResolution.source ?? "none"}`}
              targetId="rankings-board"
              headingId="rankings-board-heading"
            />
          )}
          <div className="mb-6">
            <p className="ss-kicker mb-2">The board</p>
            <h2
              id="rankings-board-heading"
              className="ss-display text-[28px] sm:text-[32px]"
            >
              {capped
                ? `The top ${RANKINGS_OVERALL_ROW_CAP.toLocaleString("en-US")} players, in one sortable view.`
                : "Every ranked player, in one sortable view."}
            </h2>
            <RegularValuesNote
              sourceSlug={valueHistoryResolution.source}
              sourceLabel={sourceLabel}
              formatSlug={format.slug}
              leagueType={format.league_type}
            />
          </div>

          {/* Position filter: one joined row of 44 px buttons. It scrolls
              sideways inside its own box rather than wrapping on a phone. */}
          <div className="mb-6">
            <p
              id="position-filter-label"
              className="ss-label mb-2 font-semibold text-ink-muted"
            >
              Filter by position
            </p>
            <nav
              aria-labelledby="position-filter-label"
              className="ss-scroll flex overflow-x-auto pl-0.5"
            >
              <FilterLink
                href={positionHref()}
                active={!position}
                label="All positions"
                first
              />
              {POSITIONS.map((pos) => (
                <FilterLink
                  key={pos}
                  href={positionHref(pos)}
                  active={position === pos}
                  label={pos}
                />
              ))}
            </nav>
          </div>

          {/* The board's own state in four figures, before the 500 rows. A
              reader arriving cold cannot see which way the market moved this
              week or where the one real cliff is, and both are in the rows. */}
          <BoardPulsePanel pulse={pulse} />

          <div>
            {board.failed ? (
              <p className="py-6 text-base text-ink-muted">
                The rankings could not be loaded just now. Try again in a moment.
              </p>
            ) : rows.length === 0 ? (
              <p className="py-6 text-base text-ink-muted">
                No ranking data for this format yet. Try a different format.
              </p>
            ) : (
              <RankingsTable
                key={position ?? "all"}
                rows={rows}
                positionFilter={position}
                valueIsBeacon={valueHistoryResolution.source === "ffbeacon"}
              />
            )}
          </div>
        </section>

        {/* Below the board rather than above it: the table is what the page
            is for and the reader came to see it, but "who did the market buy
            this month" is the question they ask next. */}
        <div className="mt-12 md:mt-16">
          <MarketMovers
            week={weekMovers}
            month={monthMovers}
            cadence={tableCadence}
          />
        </div>

        {/* How to read the board: the page intro, the count and tier notes,
            the glossary pointers and the format hint, under the table. */}
        <div className="ss-section mt-12 md:mt-16">
          <div className="max-w-[70ch] text-[17px] leading-relaxed text-ink">
            {intro}
          </div>
          {!board.failed && (
            <p className="mt-4 max-w-[70ch] text-base leading-relaxed text-ink-muted">
              {capped
                ? `Top ${rows.length.toLocaleString("en-US")} of ${enriched.length.toLocaleString("en-US")}`
                : rows.length.toLocaleString("en-US")}{" "}
              players in {format.display_name}, sorted by current market value.
              {capped ? " Pick a position to see everyone." : ""} Click any
              column header to re-sort, or open a player&apos;s row for the full
              breakdown.
            </p>
          )}
          <p className="mt-4 max-w-[70ch] text-base leading-relaxed text-ink-muted">
            <span className="font-bold text-ink">Tier</span> groups players
            of similar value at the same position, and the top player in each
            tier has a filled tag.{" "}
            <span className="font-bold text-ink">Gap</span> is how far the
            value falls to the next player at that position.{" "}
            <span className="font-bold text-ink">Rank 30d</span> and{" "}
            <span className="font-bold text-ink">Value 30d</span> show how a
            player&apos;s rank and value changed over the last 30 days.
          </p>
          <GlossaryTermsNote
            links={glossaryLinks}
            superflex={format.is_superflex}
            dynasty={format.league_type === "dynasty"}
          />
          <div className="mt-6">
            <SwitchFormatHint />
          </div>
        </div>

        {faqItems.length > 0 && (
          <section
            aria-labelledby="rankings-faq-heading"
            className="ss-section mt-12 md:mt-16"
          >
            <p className="ss-kicker mb-2">Questions</p>
            <h2
              id="rankings-faq-heading"
              className="ss-display text-[28px] sm:text-[32px]"
            >
              What this board is telling you.
            </h2>
            <p className="mb-6 mt-4 max-w-[70ch] text-base leading-relaxed text-ink-muted">
              Answered from the rows above, so these move when the board moves.
            </p>
            <FaqAccordion items={faqItems} />
          </section>
        )}

        {/* Plan R-18: the board stays offense-only, and says where defenders
            are covered instead of leaving an IDP reader to wonder. */}
        <p className="mt-12 max-w-[70ch] text-base leading-relaxed text-ink-muted">
          Individual defensive players are not on this board: no value source prices them. The{" "}
          <Link href="/guides/idp-fantasy-football" className="ss-link font-bold">
            IDP guide
          </Link>{" "}
          covers how linebackers, defensive linemen and defensive backs score.
        </p>

        {footerSlot}
      </PageBody>

      <DiscordCtaSlot
        eyebrow="Need help reading the board?"
        heading="Stuck on a ranking? Real people are a message away."
        body="Drop into our Discord for a free gut check on any player or tier from real fantasy managers, and the board updates automatically as new data comes in. Want to know what powers the FF Beacon number? Read about FF Beacon."
        memberHeading="Board in view. Put it to work in the tools."
        memberBody="Take these rankings into the free FF Beacon tools for your next trade or waiver claim."
      />
    </main>
  );
}

/** Every glossary anchor id this module is allowed to link to. Built once
 *  from lib/guides/fantasy-football-terms.ts so a link never points at an id
 *  that file has renamed or dropped. */
const GLOSSARY_TERM_IDS = new Set(ALL_TERMS.map((t) => t.id));

type FormatGlossaryLink = { id: string; anchorText: string };

/**
 * Which glossary terms this format's own settings involve (SEO-T974).
 *
 * Every /rankings/[format] page shows a different subset, in a different
 * order, because it is read straight off the format's own columns: a
 * standard-scoring redraft page links only "standard scoring" and "redraft",
 * while a TE Premium superflex dynasty page links four terms. That is what
 * keeps the sentence GlossaryTermsNote builds from reading identically on
 * every one of the twelve pages.
 */
function glossaryLinksForFormat(format: {
  slug: string;
  league_type: string;
  scoring_type: string;
  is_superflex: boolean;
  te_premium_bonus: number | string | null;
}): FormatGlossaryLink[] {
  const candidates: FormatGlossaryLink[] = [];

  if (format.scoring_type === "ppr") {
    candidates.push({ id: "ppr", anchorText: "PPR scoring" });
  } else if (format.scoring_type === "half_ppr") {
    candidates.push({ id: "half-ppr", anchorText: "half PPR scoring" });
  } else if (format.scoring_type === "standard") {
    candidates.push({ id: "standard-scoring", anchorText: "standard scoring" });
  }

  if (Number(format.te_premium_bonus ?? 0) > 0) {
    candidates.push({ id: "te-premium", anchorText: "TE Premium" });
  }

  if (format.is_superflex) {
    candidates.push({ id: "superflex", anchorText: "superflex" });
  }

  if (isBestBall(format.slug)) {
    candidates.push({ id: "best-ball", anchorText: "best ball" });
  }

  if (format.league_type === "dynasty") {
    candidates.push({ id: "dynasty", anchorText: "dynasty leagues" });
  } else if (format.league_type === "redraft") {
    candidates.push({ id: "redraft", anchorText: "redraft leagues" });
  }

  return candidates.filter((c) => GLOSSARY_TERM_IDS.has(c.id));
}

/**
 * Inline links to the terms this format touches, each pointed at its own
 * anchor id on /guides/fantasy-football-terms rather than at the page as a
 * whole, since that is what lets a reader land straight on the definition
 * they need. Renders nothing when a format's settings match no known term.
 */
function GlossaryTermsNote({
  links,
  superflex = false,
  dynasty = false,
}: {
  links: FormatGlossaryLink[];
  /** A superflex board also points at the guide on how to play the format,
   *  since the definition alone does not tell a reader when to take a
   *  quarterback. */
  superflex?: boolean;
  /** A dynasty board points at the dynasty strategy guide for the same
   *  reason: a value says what a player costs, not which lane should buy him.
   *  These boards are where most of the site's dynasty searches land. */
  dynasty?: boolean;
}) {
  if (links.length === 0) return null;

  return (
    <p className="mt-4 max-w-[70ch] text-base leading-relaxed text-ink-muted">
      New to this format? Brush up on{" "}
      {links.map((link, i) => (
        <span key={link.id}>
          <Link
            href={`/guides/fantasy-football-terms#${link.id}`}
            className="ss-link font-bold"
          >
            {link.anchorText}
          </Link>
          {i === links.length - 1
            ? ""
            : i === links.length - 2
              ? links.length > 2
                ? ", and "
                : " and "
              : ", "}
        </span>
      ))}{" "}
      in the fantasy football glossary.
      {superflex ? (
        <>
          {" "}
          Then read{" "}
          <Link
            href="/guides/superflex-strategy"
            className="ss-link font-bold"
          >
            the superflex strategy guide
          </Link>{" "}
          for how many quarterbacks to roster and when to draft them.
        </>
      ) : null}
      {dynasty ? (
        <>
          {" "}
          The{" "}
          <Link
            href="/guides/dynasty-strategy"
            className="ss-link font-bold"
          >
            dynasty strategy guide
          </Link>{" "}
          covers when to contend, when to rebuild, and what age does to these
          values.
        </>
      ) : null}
    </p>
  );
}

function FilterLink({
  href,
  active,
  label,
  first = false,
}: {
  href: string;
  active: boolean;
  label: string;
  first?: boolean;
}) {
  return (
    <Link
      href={href}
      // Suppress the App Router's snap-to-top on navigation; ScrollToRankings owns
      // the scroll so a position click glides down to the board instead.
      scroll={false}
      aria-current={active ? "page" : undefined}
      className={`ss-seg shrink-0 ${first ? "" : "-ml-0.5"}`}
    >
      {label}
    </Link>
  );
}

/**
 * Sits in the notes under the table and answers the question readers keep
 * asking: how do I see another format, and do you even publish them? Both are
 * already true and already shipped, they just live in a header control people
 * miss, especially on a phone where it hides behind the hamburger.
 *
 * The instructions differ by device because the control does. The breakpoint
 * matches the bottom bar: below lg the Menu tab opens the navigation drawer
 * (components/app-shell/app-mobile-nav.tsx), which holds the format control;
 * at lg and up it lives in the PreferencesMenu popover labeled "Values".
 * Only one sentence is in the DOM's accessibility tree at a time (Tailwind's
 * `hidden` sets display:none, which removes it from the tree as well as the
 * screen), so a screen reader hears the directions for the device in hand and
 * never both. No information is lost at either breakpoint; the same instruction
 * is simply worded for the control that is actually on screen.
 */
function SwitchFormatHint() {
  return (
    <div className="max-w-[70ch]">
      <p className="text-base leading-relaxed text-ink-muted">
        <span className="font-bold text-ink">Play a different format?</span>{" "}
        Redraft, dynasty, superflex, and TE premium are all ranked already,
        updated daily.{" "}
        <span className="lg:hidden">
          Open Menu in the bottom bar and choose a Format.
        </span>
        <span className="hidden lg:inline">
          Open Values in the header and choose a League format.
        </span>
      </p>
    </div>
  );
}
