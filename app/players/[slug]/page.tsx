import type { Metadata } from "next";
import { Suspense } from "react";
import { SectionLoadingCard } from "@/components/section-loading-card";
import { FormatFallbackBanner } from "@/components/format-fallback-banner";
import { serializeJsonLd } from "@/lib/json-ld";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SITE, isDefender, positionNoun } from "@/lib/site";
import {
  loadPlayerAndContext,
  loadTeamRow,
  isInvalidSlugError,
  recentFinishesForScoring,
  depthChipForPlayer,
  SCORING_KEYS,
} from "@/lib/player-profile";
import { loadPositionalFinishesCached } from "@/lib/player-profile-cache";
import { settleRead } from "@/lib/player-profile/settle-read";
import { PageBody } from "@/components/app-shell/page-body";
import { SetBreadcrumbLabel } from "@/components/app-shell/breadcrumb-label";
import { PlayerHero } from "@/components/player-profile/player-hero";
import { PlayerRailSections } from "@/components/player-profile/player-rail-sections";
import {
  PLAYER_NAV_ITEMS,
  type PlayerTabId,
} from "@/components/player-profile/nav-items";
import { OverviewTab } from "@/components/player-profile/overview-tab";
import { StatsTab } from "@/components/player-profile/stats-tab";
import { TradesTab } from "@/components/player-profile/trades-tab";
import { BeaconBriefTab } from "@/components/player-profile/beacon-brief-tab";
import { TabLoading } from "@/components/player-profile/tab-loading";
import {
  DefenderOverviewTab,
  DefenderStatsTab,
  DEFENDER_FINISH_SCORING,
} from "@/components/player-profile/defender-tabs";

export const dynamic = "force-dynamic";

/** Read from the section list itself, so a new section cannot be reachable in
 *  the rail and rejected here. */
const VALID_TABS: PlayerTabId[] = PLAYER_NAV_ITEMS.map((item) => item.id);

type PlayerPageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ format?: string; source?: string; tab?: string }>;
};

/**
 * Per-tab title suffix and description (SEO-T972 -- see plan section 4.5,
 * "The tab-canonical problem on player pages"). Statistics and trades carry
 * data unique to that tab (the game log, the trade ledger); Beacon Brief
 * carries the player's own news coverage, which is unique in the same way.
 * Overview is the default and keeps the original title/description below,
 * unmodified by this table. The canonical is the bare profile on every tab
 * (see generateMetadata); these are for the browser tab and a shared link.
 *
 * `description` is a suffix that STARTS with the name, so the shared cap
 * below can shorten only the name for an unusually long one, not the fixed
 * sentence that explains the tab.
 */
const TAB_METADATA: Record<
  Exclude<PlayerTabId, "overview">,
  { titleSuffix: string; description: (name: string) => string }
> = {
  statistics: {
    titleSuffix: "Game Log",
    description: (name) =>
      `${name} weekly fantasy football stat line: points, targets, carries, and box score totals for every game this season.`,
  },
  trades: {
    titleSuffix: "Trade History",
    description: (name) =>
      `${name} trade history: every fantasy football trade this player has been part of, graded with market value and a verdict.`,
  },
  "beacon-brief": {
    titleSuffix: "News",
    description: (name) =>
      `${name} fantasy football news: every Beacon Brief article that mentions this player.`,
  },
};

/**
 * The defender variants (plan IDP-203). A defender page has no trade value,
 * no value trend and no PPR line, so its title and descriptions name what it
 * does have: tackles, sacks, snap share, and points under IDP scoring.
 */
const DEFENDER_TAB_METADATA: typeof TAB_METADATA = {
  statistics: {
    titleSuffix: "IDP Game Log",
    description: (name) =>
      `${name} weekly defensive stat line: tackles, sacks, snap share and IDP points for every game this season.`,
  },
  trades: {
    titleSuffix: "Trade History",
    description: (name) =>
      `${name} trade history: every fantasy football trade this defensive player has been part of.`,
  },
  "beacon-brief": TAB_METADATA["beacon-brief"],
};

/** Title case for a position noun at the start of a label ("Linebacker"). */
function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** Shorten only the name at the front of a description so the fixed sentence
 *  after it never gets cut mid-word for an unusually long player name. */
function capDescription(name: string, buildDescription: (name: string) => string, max = 150): string {
  const full = buildDescription(name);
  if (full.length <= max) return full;
  const suffixLength = buildDescription("").length;
  const budget = Math.max(0, max - suffixLength);
  const cappedName = name.slice(0, budget).trimEnd();
  return buildDescription(cappedName);
}

export async function generateMetadata({
  params,
  searchParams,
}: PlayerPageProps): Promise<Metadata> {
  const { slug } = await params;
  const { tab } = await searchParams;
  const supabase = await createClient();
  const { data: player, error } = await supabase
    .from("players")
    .select("id, first_name, last_name, full_name, position, team")
    .eq("slug", slug)
    .maybeSingle();
  if (error && !isInvalidSlugError(error)) {
    throw new Error(`player could not be read: ${error.message}`);
  }
  if (!player) {
    return { title: "Player not found" };
  }
  const name = player.full_name ?? `${player.first_name} ${player.last_name}`;
  const posTeam = `${player.position}${player.team ? `, ${player.team}` : ""}`;
  const bareCanonical = `${SITE.url}/players/${slug}`;
  // An unknown or invalid ?tab= value falls back to the overview metadata and
  // the bare canonical, so an arbitrary query string can never mint a new
  // canonical URL for this page.
  const activeTab: PlayerTabId = VALID_TABS.includes((tab ?? "") as PlayerTabId)
    ? (tab as PlayerTabId)
    : "overview";

  // The title leads with the words a reader actually types. "Is He Worth It?"
  // was a better headline than it was a search result: it matched nothing
  // anyone looks for, and it pushed stats and trade value past where a SERP
  // truncates. Everything named here is a section the profile really has.
  const defender = isDefender(player.position);
  let title = defender
    ? `${name} IDP Stats, Snap Share and News`
    : `${name} Fantasy Football Stats, Trade Value, News`;
  let description = defender
    ? capDescription(
        name,
        (n) =>
          `${n} (${positionNoun(player.position)}${player.team ? `, ${player.team}` : ""}) IDP profile: tackles, sacks, snap share, a weekly game log in four IDP scoring systems, and news.`,
      )
    : capDescription(
        name,
        (n) =>
          `${n} (${posTeam}) fantasy football profile: trade value and trend, weekly projections, game-log stats, and news.`,
      );
  // One canonical per player, whatever the tab (2026-11-13). The tabs used to
  // be self-canonical so each could be indexed on its own URL, which made one
  // player up to four index entries sharing a layout and a hero. That is the
  // templated-page pattern Google's AdSense review rejected the site for, so
  // every tab now points at the profile itself. The tab keeps its own title
  // and description, because a reader who shares or bookmarks it sees those.
  const canonical = bareCanonical;

  if (activeTab !== "overview") {
    const tabMeta = (defender ? DEFENDER_TAB_METADATA : TAB_METADATA)[activeTab];
    title = `${name} ${tabMeta.titleSuffix}`;
    description = capDescription(name, tabMeta.description);
  }

  // No defender profile is offered to a search index (2026-11-13). No value
  // source prices a defender, so the page is a stat table under the words "No
  // market value", and 1,500 of them were two thirds of everything the sitemap
  // advertised. The pages stay reachable from search, the IDP rankings and
  // League Pulse; lib/sitemap/sections.ts leaves them out to match. Reverse
  // both together if defender profiles ever carry writing of their own.
  const indexable = !defender;

  const ogImage = `${SITE.url}/api/og/player/${slug}`;
  return {
    title,
    description,
    ...(indexable ? {} : { robots: { index: false, follow: true } }),
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
      siteName: SITE.name,
      type: "profile",
      images: [
        {
          url: ogImage,
          width: 1200,
          height: 630,
          alt: `${name} fantasy profile card`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogImage],
    },
  };
}

export default async function PlayerPage({
  params,
  searchParams,
}: PlayerPageProps) {
  const { slug } = await params;
  const { format, source, tab } = await searchParams;
  const supabase = await createClient();

  const loaded = await loadPlayerAndContext(supabase, slug, {
    formatParam: format,
    sourceParam: source,
  });
  // Found or not found is decided HERE, before anything streams, so a
  // renamed or mistyped slug still answers a real 404. Everything slower
  // than that one lookup streams behind the loading card below (PERF-T034):
  // a route-level loading.tsx would flush a 200 before this line ran and
  // turn every missing player into a soft 404 on indexed URLs.
  if (!loaded) {
    notFound();
  }

  const activeTab: PlayerTabId = VALID_TABS.includes((tab ?? "") as PlayerTabId)
    ? (tab as PlayerTabId)
    : "overview";

  return (
    <main id="main">
      <Suspense
        fallback={<SectionLoadingCard section="Players" message="Loading this player page." />}
      >
        <PlayerPageBody
          loaded={loaded}
          slug={slug}
          activeTab={activeTab}
          format={format}
          source={source}
        />
      </Suspense>
    </main>
  );
}

async function PlayerPageBody({
  loaded,
  slug,
  activeTab,
  format,
  source,
}: {
  loaded: NonNullable<Awaited<ReturnType<typeof loadPlayerAndContext>>>;
  slug: string;
  activeTab: PlayerTabId;
  format: string | undefined;
  source: string | undefined;
}) {
  const supabase = await createClient();
  const { player, sleeperId, context } = loaded;

  // Team colors/chant + positional finishes load once here; the last-3 slice is
  // shared by the hero and the overview sidebar so the RPC runs a single time.
  const [team, finishesRead] = await Promise.all([
    loadTeamRow(supabase, player.team),
    settleRead("positional finishes", loadPositionalFinishesCached(player.id)),
  ]);
  const allFinishes = finishesRead.ok ? finishesRead.value : [];
  const defender = isDefender(player.position);
  // A defender's finishes are ranked on Sleeper default IDP scoring, never on
  // the header format's PPR key (plan IDP-106, IDP-204).
  const last3Read = defender
    ? allFinishes
        .filter((f) => (f.scoring as string) === "idp123")
        .sort((a, b) => b.season - a.season)
        .slice(0, 3)
    : recentFinishesForScoring(allFinishes, context.scoringKey, 3);
  // Null is a failed read, which each panel says. It is not "no finishes".
  const last3 = finishesRead.ok ? last3Read : null;
  const scoringLabel = defender
    ? DEFENDER_FINISH_SCORING
    : (SCORING_KEYS.find((s) => s.key === context.scoringKey)?.label ?? "PPR");
  const depthChip = depthChipForPlayer(player);

  const fullName =
    player.full_name ??
    `${player.first_name ?? ""} ${player.last_name ?? ""}`.trim();
  const canonical = `${SITE.url}/players/${slug}`;
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "Person",
      name: fullName,
      url: canonical,
      jobTitle: `${defender ? capitalize(positionNoun(player.position)) : player.position}${
        player.team ? `, ${player.team}` : ""
      } (NFL)`,
      ...(player.team
        ? { memberOf: { "@type": "SportsTeam", name: player.team } }
        : {}),
      ...(player.college
        ? { alumniOf: { "@type": "CollegeOrUniversity", name: player.college } }
        : {}),
      ...(player.birth_date ? { birthDate: player.birth_date } : {}),
      ...(player.height_inches
        ? {
            height: {
              "@type": "QuantitativeValue",
              value: player.height_inches,
              unitCode: "INH",
            },
          }
        : {}),
      ...(player.weight_lbs
        ? {
            weight: {
              "@type": "QuantitativeValue",
              value: player.weight_lbs,
              unitCode: "LBR",
            },
          }
        : {}),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      // No rankings board lists defenders (R-18) and /players is not a route,
      // so a defender's trail has no middle crumb at all. Google requires an
      // item URL on every ListItem but the last, so a middle crumb named
      // without one fails the Breadcrumbs report ("Missing field item").
      itemListElement: defender
        ? [
            { "@type": "ListItem", position: 1, name: "Home", item: SITE.url },
            { "@type": "ListItem", position: 2, name: fullName, item: canonical },
          ]
        : [
            { "@type": "ListItem", position: 1, name: "Home", item: SITE.url },
            {
              // The rankings hub, canonically. This used to point at
              // /rankings?position=QB, which is not a page: the hub either
              // redirects a reader with a saved format or renders the format
              // directory, and /rankings is what its own canonical tag names.
              // A breadcrumb item naming a URL that redirects is a breadcrumb
              // item naming the wrong page.
              "@type": "ListItem",
              position: 2,
              name: "Rankings",
              item: `${SITE.url}/rankings`,
            },
            { "@type": "ListItem", position: 3, name: fullName, item: canonical },
          ],
    },
  ];

  return (
    <>
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      {/* An apostrophe cannot survive a slug, so name the page for the bar. */}
      <SetBreadcrumbLabel value={fullName} />
      {/* The profile's four sections go into the site rail, opened, rather than
          into a bar of their own above the content. */}
      <PlayerRailSections
        slug={player.slug}
        playerName={fullName}
        activeTab={activeTab}
        source={source}
        format={format}
      />
      <article>
        {/* The masthead sits in the shared page column; each section body brings
            its own. Both run the full width the rail leaves, the way every other
            dashboard surface does. */}
        <PageBody flush>
          <PlayerHero
            player={player}
            sleeperId={sleeperId}
            scoringLabel={scoringLabel}
            finishes={last3}
            team={team}
            role={depthChip.role}
            roleStatus={depthChip.status}
            {...(defender ? { variant: "defender" as const } : {})}
          />

          {/* The value-source fallback says nothing about a defender, who has
              no value from any source. The format swap below is the same
              case seen from the other side (the reader's source kept, the
              format moved), so it is held back for a defender too. */}
          {!defender && (
            <FormatFallbackBanner fallback={context.formatFallback} className="mt-4" />
          )}
          {!defender && context.fallbackBanner && (
            <p
              role="status"
              className="mt-4 text-sm leading-relaxed text-ink-muted"
            >
              <span className="font-medium text-ink">Heads up:</span> No{" "}
              {context.fallbackBanner.requested} data available for{" "}
              {context.fallbackBanner.formatDisplay}. Showing{" "}
              {context.fallbackBanner.actual} values instead.
            </p>
          )}
        </PageBody>

        {/* The profile's sections are the section sub menu at every width
            (components/app-shell/section-subnav.tsx), so there is no strip of
            their own here. */}

        {/* Stream each section behind a skeleton so the masthead paints
            immediately instead of blocking on that section's data. */}
        <Suspense key={activeTab} fallback={<TabLoading />}>
          {defender && activeTab === "overview" && (
            <DefenderOverviewTab player={player} finishesLast3={last3} />
          )}
          {defender && activeTab === "statistics" && <DefenderStatsTab player={player} />}
          {!defender && activeTab === "overview" && (
            <OverviewTab
              player={player}
              sleeperId={sleeperId}
              context={context}
              finishesLast3={last3}
            />
          )}
          {!defender && activeTab === "statistics" && (
            <StatsTab
              player={player}
              scoringKey={context.scoringKey}
              scoringLabel={scoringLabel}
              tePremiumBonus={
                player.position === "TE" ? context.tePremiumBonus : 0
              }
            />
          )}
          {activeTab === "trades" && (
            <TradesTab
              source={source}
              player={player}
              sleeperId={sleeperId}
              context={context}
            />
          )}
          {activeTab === "beacon-brief" && (
            <BeaconBriefTab player={player} playerName={fullName} />
          )}
        </Suspense>
      </article>
    </>
  );
}
